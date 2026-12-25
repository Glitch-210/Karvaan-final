/// <reference types="node" />
import { createSign } from 'node:crypto';
import http2 from 'node:http2';

/**
 * Karvaan APNs Live Activity Push-to-Start & Push-Update Sender
 * Enforces Apple ActivityKit's 4,096-byte JSON payload budget.
 */

export interface ApnsAuthConfig {
  teamId: string;
  keyId: string;
  bundleId: string; // e.g., "com.karvaan.app"
  privateKeyP8: string; // PEM contents from .p8 key
  useSandbox?: boolean;
}

export interface KarvaanLiveActivityServerPayload {
  dayNumber: number;
  totalDays: number;
  mode: 'active' | 'arrival' | 'alert' | 'end_of_day' | 'free_day';
  theme: 'morning' | 'day' | 'night';
  topTag: 'Foodie' | 'Nature' | 'Culture' | 'Adventure' | 'Nightlife';
  nextStop: {
    id: string;
    name: string;
    time: string;
    openingHours: string;
    distanceMeters: number | null;
    etaMinutes: number | null;
    simultaneousMoreCount: number;
    lat?: number;
    lng?: number;
  } | null;
  dots: Array<'d' | 'n' | 'u' | 's'>;
  completedCount: number;
  totalStopsCount: number;
  weatherLabel: string;
  tribeTip: string;
  runningLate: boolean;
  alert: {
    type: 'closed' | 'weather' | 'delay';
    stopId: string;
    message: string;
  } | null;
  isOffline: boolean;
  lowPowerMode: boolean;
  locationEnabled: boolean;
  endOfDayAutoEndDate?: number; // Unix seconds for Swift Date decoding
}

const APNS_MAX_BYTES = 4096;

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function signApnsJwt(config: ApnsAuthConfig): string {
  const header = base64UrlEncode(
    JSON.stringify({ alg: 'ES256', kid: config.keyId })
  );
  const claims = base64UrlEncode(
    JSON.stringify({
      iss: config.teamId,
      iat: Math.floor(Date.now() / 1000),
    })
  );
  const signingInput = `${header}.${claims}`;
  const signer = createSign('SHA256');
  signer.update(signingInput);
  signer.end();
  const derSignature = signer.sign({
    key: config.privateKeyP8,
    dsaEncoding: 'ieee-p1363',
  });
  return `${signingInput}.${base64UrlEncode(derSignature)}`;
}

function buildCompactApnsEnvelope(params: {
  event: 'start' | 'update' | 'end';
  contentState: KarvaanLiveActivityServerPayload;
  attributes?: {
    tripId: string;
    tripTitle: string;
    destinationId: string;
    destinationName: string;
    destinationTimeZoneId: string;
    startDateISO: string;
    endDateISO: string;
  };
  alertNotification?: { title: string; body: string };
  relevanceScore?: number;
  staleDateEpochSec?: number;
  dismissalDateEpochSec?: number;
}): string {
  const timestamp = Math.floor(Date.now() / 1000);
  const aps: Record<string, unknown> = {
    timestamp,
    event: params.event,
    'content-state': {
      ...params.contentState,
      tribeTip: params.contentState.tribeTip.slice(0, 120),
    },
  };

  if (params.event === 'start' && params.attributes) {
    aps['attributes-type'] = 'KarvaanTripAttributes';
    aps.attributes = params.attributes;
  }
  if (params.relevanceScore !== undefined) {
    aps['relevance-score'] = params.relevanceScore;
  }
  if (params.staleDateEpochSec !== undefined) {
    aps['stale-date'] = params.staleDateEpochSec;
  }
  if (params.dismissalDateEpochSec !== undefined) {
    aps['dismissal-date'] = params.dismissalDateEpochSec;
  }
  if (params.alertNotification) {
    aps.alert = {
      title: params.alertNotification.title,
      body: params.alertNotification.body,
      sound: 'default',
    };
  }

  const serialized = JSON.stringify({ aps });
  const byteLength = Buffer.byteLength(serialized, 'utf8');
  if (byteLength >= APNS_MAX_BYTES) {
    throw new Error(
      `APNs Live Activity payload exceeded 4KB budget (${byteLength} bytes).`
    );
  }
  return serialized;
}

export async function sendApnsLiveActivityPush(params: {
  config: ApnsAuthConfig;
  deviceTokenHex: string; // pushToStartToken for "start", activity.pushToken for "update"/"end"
  event: 'start' | 'update' | 'end';
  priority?: 5 | 10;
  contentState: KarvaanLiveActivityServerPayload;
  attributes?: {
    tripId: string;
    tripTitle: string;
    destinationId: string;
    destinationName: string;
    destinationTimeZoneId: string;
    startDateISO: string;
    endDateISO: string;
  };
  alertNotification?: { title: string; body: string };
  dismissalDateEpochSec?: number;
}): Promise<{ status: number; apnsId?: string; payloadBytes: number }> {
  const { config, deviceTokenHex, event } = params;
  const host = config.useSandbox
    ? 'https://api.sandbox.push.apple.com'
    : 'https://api.push.apple.com';

  const body = buildCompactApnsEnvelope({
    event,
    contentState: params.contentState,
    attributes: params.attributes,
    alertNotification: params.alertNotification,
    relevanceScore: event === 'end' ? 0 : 100,
    staleDateEpochSec: Math.floor(Date.now() / 1000) + 3600,
    dismissalDateEpochSec: params.dismissalDateEpochSec,
  });

  const jwt = signApnsJwt(config);

  return new Promise((resolve, reject) => {
    const client = http2.connect(host);
    client.on('error', reject);

    const req = client.request({
      ':method': 'POST',
      ':path': `/3/device/${deviceTokenHex}`,
      authorization: `bearer ${jwt}`,
      'apns-topic': `${config.bundleId}.push-type.liveactivity`,
      'apns-push-type': 'liveactivity',
      'apns-priority': String(params.priority ?? 10),
      'content-type': 'application/json',
    });

    let status = 500;
    let apnsId: string | undefined;
    let rawResponse = '';

    req.on('response', (headers) => {
      status = Number(headers[':status'] ?? 500);
      const idHeader = headers['apns-id'];
      apnsId = typeof idHeader === 'string' ? idHeader : undefined;
    });
    req.on('data', (chunk) => {
      rawResponse += String(chunk);
    });
    req.on('end', () => {
      client.close();
      if (status >= 200 && status < 300) {
        resolve({
          status,
          apnsId,
          payloadBytes: Buffer.byteLength(body, 'utf8'),
        });
      } else {
        reject(new Error(`APNs error ${status}: ${rawResponse}`));
      }
    });
    req.on('error', (err) => {
      client.close();
      reject(err);
    });

    req.write(body);
    req.end();
  });
}
