import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DESTINATION_COORDS } from '../src/utils/passportUtils';

dns.setDefaultResultOrder('ipv4first');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const OUTPUT_DIR = path.resolve(__dirname, '../data/places');
const USER_AGENT = 'KarvaanPlacesImporter/1.0 (https://karvaan.app)';
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';
const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';

const DESTINATION_DELAY_MS = 5000;
const REQUEST_TIMEOUT_MS = 45000;

const RADIUS_OVERRIDES_METERS: Record<string, number> = {
  spiti: 60_000,
  kerala: 30_000,
};
const DEFAULT_RADIUS_METERS = 15_000;

type PlaceCategory = 'Food' | 'Nature' | 'Culture' | 'Adventure' | 'Nightlife';

interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

export interface PlaceRecord {
  id: string;
  destinationId: string;
  name: string;
  lat: number;
  lng: number;
  category: PlaceCategory;
  indoor?: boolean;
  openingHours?: string;
  wikidataId?: string;
  description?: string;
  image?: string;
  imageCredit?: string;
  imageLicense?: string;
  imagePage?: string;
  source: 'osm';
  sourceId: string;
  cost?: number;
  durationMin?: number;
}

interface CommonsImageMeta {
  image: string;
  imageCredit: string;
  imageLicense: string;
  imagePage: string;
}

interface ImportStats {
  destinationId: string;
  status: 'ok' | 'dry-run' | 'failed';
  fetched: number;
  saved: number;
  withDescription: number;
  withImage: number;
  preservedManualFields: number;
  outputFile?: string;
  error?: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stripHtml(value: string | undefined): string {
  if (!value) return '';
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanString(value: string | undefined, maxLen: number): string | undefined {
  if (!value) return undefined;
  const trimmed = value.replace(/\s+/g, ' ').trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

function isSafeHttpsUrl(value: string | undefined): value is string {
  if (!value) return false;
  try {
    const u = new URL(value);
    return u.protocol === 'https:';
  } catch {
    return false;
  }
}

function buildOverpassQuery(lat: number, lng: number, radiusMeters: number): string {
  return `[out:json][timeout:35];
(
  nwr(around:${radiusMeters},${lat},${lng})["tourism"="attraction"]["name"];
  nwr(around:${radiusMeters},${lat},${lng})["tourism"="viewpoint"]["name"];
  nwr(around:${radiusMeters},${lat},${lng})["tourism"="museum"]["name"];
  nwr(around:${radiusMeters},${lat},${lng})["tourism"="gallery"]["name"];
  nwr(around:${radiusMeters},${lat},${lng})["historic"]["name"];
  nwr(around:${radiusMeters},${lat},${lng})["natural"="beach"]["name"];
  nwr(around:${radiusMeters},${lat},${lng})["natural"="peak"]["name"];
  nwr(around:${radiusMeters},${lat},${lng})["natural"="waterfall"]["name"];
  nwr(around:${radiusMeters},${lat},${lng})["amenity"="cafe"]["name"];
  nwr(around:${radiusMeters},${lat},${lng})["amenity"="restaurant"]["name"];
  nwr(around:${radiusMeters},${lat},${lng})["amenity"="place_of_worship"]["name"];
);
out center tags;`;
}

function mapCategory(tags: Record<string, string>): PlaceCategory {
  if (tags.amenity === 'cafe' || tags.amenity === 'restaurant') {
    return 'Food';
  }
  if (
    tags.natural === 'beach' ||
    tags.natural === 'peak' ||
    tags.natural === 'waterfall' ||
    tags.tourism === 'viewpoint'
  ) {
    return 'Nature';
  }
  if (
    tags.historic ||
    tags.tourism === 'museum' ||
    tags.tourism === 'gallery' ||
    tags.amenity === 'place_of_worship'
  ) {
    return 'Culture';
  }
  return 'Culture';
}

function inferIndoor(tags: Record<string, string>): boolean | undefined {
  if (tags.indoor === 'yes') return true;
  if (tags.indoor === 'no') return false;
  if (tags.tourism === 'museum' || tags.tourism === 'gallery') return true;
  if (tags.amenity === 'cafe' || tags.amenity === 'restaurant') {
    if (tags.outdoor_seating === 'only') return false;
    return true;
  }
  if (
    tags.natural === 'beach' ||
    tags.natural === 'peak' ||
    tags.natural === 'waterfall' ||
    tags.tourism === 'viewpoint'
  ) {
    return false;
  }
  return undefined;
}

function extractWikidataId(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const candidate = raw.trim().split(';')[0].trim();
  return /^Q\d+$/.test(candidate) ? candidate : undefined;
}

function extractCommonsFileTitle(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const first = raw.trim().split(';')[0].trim();
  if (/^File:/i.test(first)) {
    return `File:${first.slice(5).trim()}`;
  }
  return undefined;
}

async function fetchOverpassElements(
  lat: number,
  lng: number,
  radiusMeters: number
): Promise<OverpassElement[]> {
  const query = buildOverpassQuery(lat, lng, radiusMeters);
  let lastError: unknown;

  for (let attempt = 0; attempt < 2; attempt++) {
    for (const endpoint of OVERPASS_ENDPOINTS) {
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
            Accept: 'application/json',
            'User-Agent': USER_AGENT,
          },
          body: new URLSearchParams({ data: query }).toString(),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        if (!response.ok) {
          throw new Error(`Overpass HTTP ${response.status} from ${endpoint}`);
        }
        const data = (await response.json()) as { elements?: OverpassElement[] };
        if (!Array.isArray(data.elements)) {
          throw new Error(`Unexpected Overpass response shape from ${endpoint}`);
        }
        return data.elements;
      } catch (err) {
        lastError = err;
        console.warn(
          `  Overpass attempt ${attempt + 1} failed (${endpoint}): ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
    if (attempt === 0) {
      await sleep(3000);
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('All Overpass endpoints failed.');
}

async function fetchWikidataMeta(
  ids: string[]
): Promise<Map<string, { description?: string; commonsFile?: string }>> {
  const out = new Map<string, { description?: string; commonsFile?: string }>();
  const uniqueIds = Array.from(new Set(ids));

  for (let i = 0; i < uniqueIds.length; i += 50) {
    const chunk = uniqueIds.slice(i, i + 50);
    const url = new URL(WIKIDATA_API);
    url.searchParams.set('action', 'wbgetentities');
    url.searchParams.set('format', 'json');
    url.searchParams.set('ids', chunk.join('|'));
    url.searchParams.set('props', 'descriptions|claims');
    url.searchParams.set('languages', 'en');

    try {
      const response = await fetch(url.toString(), {
        headers: {
          Accept: 'application/json',
          'User-Agent': USER_AGENT,
        },
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) {
        console.warn(`  Wikidata HTTP ${response.status} for batch ${i / 50 + 1}`);
        continue;
      }
      const json = (await response.json()) as {
        entities?: Record<
          string,
          {
            descriptions?: { en?: { value?: string } };
            claims?: {
              P18?: Array<{
                mainsnak?: { datavalue?: { value?: string } };
              }>;
            };
          }
        >;
      };
      const entities = json.entities || {};
      for (const [id, entity] of Object.entries(entities)) {
        const description = cleanString(entity?.descriptions?.en?.value, 500);
        const p18 = entity?.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
        const commonsFile =
          typeof p18 === 'string' && p18.trim()
            ? `File:${p18.trim().replace(/^File:/i, '')}`
            : undefined;
        if (description || commonsFile) {
          out.set(id, { description, commonsFile });
        }
      }
    } catch (err) {
      console.warn(
        `  Wikidata fetch failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
    if (i + 50 < uniqueIds.length) {
      await sleep(300);
    }
  }

  return out;
}

async function fetchCommonsImages(
  titles: string[]
): Promise<Map<string, CommonsImageMeta>> {
  const out = new Map<string, CommonsImageMeta>();
  const uniqueTitles = Array.from(new Set(titles));

  for (let i = 0; i < uniqueTitles.length; i += 40) {
    const chunk = uniqueTitles.slice(i, i + 40);
    const url = new URL(COMMONS_API);
    url.searchParams.set('action', 'query');
    url.searchParams.set('format', 'json');
    url.searchParams.set('prop', 'imageinfo');
    url.searchParams.set('iiprop', 'url|extmetadata');
    url.searchParams.set('iiurlwidth', '1024');
    url.searchParams.set('titles', chunk.join('|'));

    try {
      const response = await fetch(url.toString(), {
        headers: {
          Accept: 'application/json',
          'User-Agent': USER_AGENT,
        },
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) {
        console.warn(`  Commons HTTP ${response.status} for batch ${i / 40 + 1}`);
        continue;
      }
      const json = (await response.json()) as {
        query?: {
          normalized?: Array<{ from: string; to: string }>;
          pages?: Record<
            string,
            {
              title?: string;
              missing?: string;
              imageinfo?: Array<{
                url?: string;
                thumburl?: string;
                descriptionurl?: string;
                extmetadata?: {
                  LicenseShortName?: { value?: string };
                  License?: { value?: string };
                  Artist?: { value?: string };
                  Credit?: { value?: string };
                };
              }>;
            }
          >;
        };
      };

      const normalizedBack = new Map<string, string[]>();
      for (const norm of json.query?.normalized || []) {
        const list = normalizedBack.get(norm.to) || [];
        list.push(norm.from);
        normalizedBack.set(norm.to, list);
      }

      for (const page of Object.values(json.query?.pages || {})) {
        if (!page.title || page.missing !== undefined) continue;
        const info = page.imageinfo?.[0];
        if (!info) continue;

        const imageUrl = info.thumburl || info.url;
        const imagePage = info.descriptionurl;
        const imageLicense = cleanString(
          stripHtml(
            info.extmetadata?.LicenseShortName?.value ||
              info.extmetadata?.License?.value
          ),
          120
        );
        const imageCredit = cleanString(
          stripHtml(
            info.extmetadata?.Artist?.value || info.extmetadata?.Credit?.value
          ),
          300
        );

        // Require license AND credit before using any Wikimedia Commons image
        if (
          !isSafeHttpsUrl(imageUrl) ||
          !isSafeHttpsUrl(imagePage) ||
          !imageLicense ||
          !imageCredit
        ) {
          continue;
        }

        const meta: CommonsImageMeta = {
          image: imageUrl,
          imageCredit,
          imageLicense,
          imagePage,
        };
        out.set(page.title.toLowerCase(), meta);
        for (const orig of normalizedBack.get(page.title) || []) {
          out.set(orig.toLowerCase(), meta);
        }
      }
    } catch (err) {
      console.warn(
        `  Commons fetch failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
    if (i + 40 < uniqueTitles.length) {
      await sleep(300);
    }
  }

  return out;
}

function omitUndefined<T extends Record<string, unknown>>(obj: T): T {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== null && v !== '') {
      clean[k] = v;
    }
  }
  return clean as T;
}

function loadExistingManualFields(
  filePath: string
): Map<string, { cost?: number; durationMin?: number }> {
  const preserved = new Map<string, { cost?: number; durationMin?: number }>();
  if (!fs.existsSync(filePath)) return preserved;

  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return preserved;

    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      if (typeof rec.id !== 'string' || !rec.id) continue;
      const cost =
        typeof rec.cost === 'number' && Number.isFinite(rec.cost)
          ? rec.cost
          : undefined;
      const durationMin =
        typeof rec.durationMin === 'number' && Number.isFinite(rec.durationMin)
          ? rec.durationMin
          : undefined;
      if (cost !== undefined || durationMin !== undefined) {
        preserved.set(rec.id, { cost, durationMin });
      }
    }
  } catch (err) {
    console.warn(
      `  Could not read existing manual fields from ${filePath}: ${err instanceof Error ? err.message : String(err)}`
    );
  }
  return preserved;
}

async function importDestination(
  destinationId: string,
  dryRun: boolean
): Promise<ImportStats> {
  const coords = DESTINATION_COORDS[destinationId];
  const radiusMeters =
    RADIUS_OVERRIDES_METERS[destinationId] ?? DEFAULT_RADIUS_METERS;
  const outputFile = path.join(OUTPUT_DIR, `${destinationId}.json`);

  const stats: ImportStats = {
    destinationId,
    status: dryRun ? 'dry-run' : 'ok',
    fetched: 0,
    saved: 0,
    withDescription: 0,
    withImage: 0,
    preservedManualFields: 0,
    outputFile,
  };

  console.log(
    `\n[${destinationId}] Querying Overpass (radius ${(radiusMeters / 1000).toFixed(0)} km around ${coords.lat}, ${coords.lng})...`
  );

  const elements = await fetchOverpassElements(
    coords.lat,
    coords.lng,
    radiusMeters
  );
  stats.fetched = elements.length;

  const existingManual = loadExistingManualFields(outputFile);

  const candidates = new Map<
    string,
    {
      el: OverpassElement;
      lat: number;
      lng: number;
      name: string;
      tags: Record<string, string>;
      wikidataId?: string;
      directCommonsFile?: string;
    }
  >();

  for (const el of elements) {
    const tags = el.tags || {};
    const name = cleanString(tags['name:en'] || tags.name, 200);
    const lat = typeof el.lat === 'number' ? el.lat : el.center?.lat;
    const lng = typeof el.lon === 'number' ? el.lon : el.center?.lon;
    if (!name || typeof lat !== 'number' || typeof lng !== 'number') continue;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const id = `${destinationId}_${el.type}_${el.id}`;
    if (candidates.has(id)) continue;

    candidates.set(id, {
      el,
      lat,
      lng,
      name,
      tags,
      wikidataId: extractWikidataId(tags.wikidata),
      directCommonsFile: extractCommonsFileTitle(tags.wikimedia_commons),
    });
  }

  const wikidataIds = Array.from(candidates.values())
    .map((c) => c.wikidataId)
    .filter((id): id is string => Boolean(id));
  const wikidataMap =
    wikidataIds.length > 0 ? await fetchWikidataMeta(wikidataIds) : new Map();

  const fileLookupById = new Map<string, string>();
  const allCommonsTitles: string[] = [];
  for (const [id, c] of candidates.entries()) {
    const wdMeta = c.wikidataId ? wikidataMap.get(c.wikidataId) : undefined;
    const title = c.directCommonsFile || wdMeta?.commonsFile;
    if (title) {
      fileLookupById.set(id, title);
      allCommonsTitles.push(title);
    }
  }

  const commonsMap =
    allCommonsTitles.length > 0
      ? await fetchCommonsImages(allCommonsTitles)
      : new Map();

  const records: PlaceRecord[] = [];
  for (const [id, c] of candidates.entries()) {
    const wdMeta = c.wikidataId ? wikidataMap.get(c.wikidataId) : undefined;
    const fileTitle = fileLookupById.get(id);
    const imageMeta = fileTitle
      ? commonsMap.get(fileTitle.toLowerCase())
      : undefined;
    const manual = existingManual.get(id);

    if (manual && (manual.cost !== undefined || manual.durationMin !== undefined)) {
      stats.preservedManualFields += 1;
    }

    const rawRecord: PlaceRecord = {
      id,
      destinationId,
      name: c.name,
      lat: Number(c.lat.toFixed(6)),
      lng: Number(c.lng.toFixed(6)),
      category: mapCategory(c.tags),
      indoor: inferIndoor(c.tags),
      openingHours: cleanString(c.tags.opening_hours, 300),
      wikidataId: c.wikidataId,
      description: wdMeta?.description,
      image: imageMeta?.image,
      imageCredit: imageMeta?.imageCredit,
      imageLicense: imageMeta?.imageLicense,
      imagePage: imageMeta?.imagePage,
      source: 'osm',
      sourceId: `${c.el.type}/${c.el.id}`,
      cost: manual?.cost,
      durationMin: manual?.durationMin,
    };

    const cleanRecord = omitUndefined(
      rawRecord as unknown as Record<string, unknown>
    ) as unknown as PlaceRecord;
    if (cleanRecord.description) stats.withDescription += 1;
    if (cleanRecord.image) stats.withImage += 1;
    records.push(cleanRecord);
  }

  records.sort((a, b) => a.id.localeCompare(b.id));
  stats.saved = records.length;

  console.log(
    `[${destinationId}] Fetched ${stats.fetched} elements -> ${stats.saved} places (${stats.withDescription} descriptions, ${stats.withImage} licensed images, ${stats.preservedManualFields} preserved manual fields).`
  );

  if (dryRun) {
    for (const sample of records.slice(0, 3)) {
      console.log(`  sample ${sample.id}:`, JSON.stringify(sample));
    }
    return stats;
  }

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  fs.writeFileSync(outputFile, `${JSON.stringify(records, null, 2)}\n`, 'utf8');
  console.log(
    `  Saved ${records.length} places to ${path.relative(process.cwd(), outputFile)}`
  );

  return stats;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const requestedIds = args
    .filter((arg) => !arg.startsWith('--'))
    .map((id) => id.trim().toLowerCase())
    .filter(Boolean);

  const allDestIds = Object.keys(DESTINATION_COORDS);
  const targetIds = requestedIds.length > 0 ? requestedIds : allDestIds;

  const invalidIds = targetIds.filter((id) => !(id in DESTINATION_COORDS));
  if (invalidIds.length > 0) {
    console.error(
      `Unknown destination ID(s): ${invalidIds.join(', ')}. Valid IDs: ${allDestIds.join(', ')}`
    );
    process.exitCode = 1;
    return;
  }

  console.log(
    dryRun
      ? 'Running in --dry-run mode (no files written).'
      : `Writing OSM place files to ${path.relative(process.cwd(), OUTPUT_DIR)}/<destinationId>.json (sorted by id, preserving cost & durationMin).`
  );

  const results: ImportStats[] = [];

  for (let i = 0; i < targetIds.length; i++) {
    const destId = targetIds[i];
    try {
      const stat = await importDestination(destId, dryRun);
      results.push(stat);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[${destId}] FAILED: ${message}`);
      results.push({
        destinationId: destId,
        status: 'failed',
        fetched: 0,
        saved: 0,
        withDescription: 0,
        withImage: 0,
        preservedManualFields: 0,
        error: message,
      });
    }

    if (i < targetIds.length - 1) {
      console.log(
        `Waiting ${DESTINATION_DELAY_MS / 1000}s before next destination...`
      );
      await sleep(DESTINATION_DELAY_MS);
    }
  }

  console.log('\n=== Karvaan Places Import Summary ===');
  for (const r of results) {
    const suffix = r.error ? ` | error: ${r.error}` : '';
    console.log(
      `- ${r.destinationId}: ${r.status} | places=${r.saved} descriptions=${r.withDescription} images=${r.withImage} preserved=${r.preservedManualFields}${suffix}`
    );
  }
  console.log(
    'Data attribution: © OpenStreetMap contributors (ODbL), Wikidata, Wikimedia Commons.'
  );

  if (results.some((r) => r.status === 'failed')) {
    process.exitCode = 1;
  }
}

void main();
