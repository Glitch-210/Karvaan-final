import { toPng } from 'html-to-image';
import type { Options } from 'html-to-image/es/types';

let cachedFontEmbedCSS: string | null = null;

async function fetchUrlAsDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        resolve(typeof reader.result === 'string' ? reader.result : null);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

async function getSafeFontEmbedCSS(): Promise<string> {
  if (cachedFontEmbedCSS !== null) {
    return cachedFontEmbedCSS;
  }

  const fontFaceRules: string[] = [];

  try {
    const sheets = Array.from(document.styleSheets);
    for (const sheet of sheets) {
      let rules: CSSRuleList | undefined;
      try {
        rules = sheet.cssRules;
      } catch {
        // Silently skip cross-origin stylesheets without CORS access (e.g. Maps/extensions)
        continue;
      }
      if (!rules) continue;

      for (const rule of Array.from(rules)) {
        if (rule.type === CSSRule.FONT_FACE_RULE) {
          const cssText = rule.cssText;
          // Only embed app text fonts actually used in cards
          if (
            cssText.includes('Plus Jakarta Sans') ||
            cssText.includes('DM Sans')
          ) {
            fontFaceRules.push(cssText);
          }
        }
      }
    }
  } catch {
    return '';
  }

  if (fontFaceRules.length === 0) {
    return '';
  }

  const inlinedRules: string[] = [];
  const urlPattern = /url\(["']?([^"')]+)["']?\)/g;

  await Promise.all(
    fontFaceRules.map(async (ruleText) => {
      const matches = Array.from(ruleText.matchAll(urlPattern));
      if (matches.length === 0) return;

      let updated = ruleText;
      let embeddedAny = false;

      for (const match of matches) {
        const rawUrl = match[1];
        if (!rawUrl || rawUrl.startsWith('data:')) {
          embeddedAny = true;
          continue;
        }
        const dataUrl = await fetchUrlAsDataUrl(rawUrl);
        if (dataUrl) {
          updated = updated.replace(match[0], `url("${dataUrl}")`);
          embeddedAny = true;
        }
      }

      if (embeddedAny) {
        inlinedRules.push(updated);
      }
    })
  );

  cachedFontEmbedCSS = inlinedRules.join('\n');
  return cachedFontEmbedCSS;
}

/**
 * Safely converts a DOM element to PNG without letting html-to-image crash or
 * log SecurityErrors when reading cross-origin stylesheets (Google Maps, etc.).
 */
export async function exportElementToPng(
  node: HTMLElement,
  options: Options = {}
): Promise<string> {
  const fontEmbedCSS = await getSafeFontEmbedCSS();
  try {
    return await toPng(node, {
      ...options,
      fontEmbedCSS,
    });
  } catch {
    return await toPng(node, {
      ...options,
      skipFonts: true,
    });
  }
}
