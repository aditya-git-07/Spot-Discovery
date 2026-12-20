import {
  extractCoordsFromMapsHtml,
  extractCoordsFromMapsInput,
  extractPreviewPlacePathFromHtml,
  isAllowedGoogleMapsUrl,
  isShortGoogleMapsUrl,
  sanitizeGoogleMapsUrl,
  type ParsedCoordinates,
} from '../utils/mapsLink.ts';

export interface ResolvedMapsLinkResult extends ParsedCoordinates {
  resolvedUrl: string;
  redirected: boolean;
}

const MAX_REDIRECTS = 6;
const REQUEST_TIMEOUT_MS = 6000;
const MAX_BODY_BYTES = 2_000_000;

const DESKTOP_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
};

async function readResponseTextBounded(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) {
    const text = await response.text();
    return text.slice(0, maxBytes);
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const remaining = maxBytes - total;
      const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
      chunks.push(slice);
      total += slice.byteLength;
      if (value.byteLength >= remaining) break;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(merged);
}

/**
 * Safely resolves a Google Maps URL (including mobile & desktop maps.app.goo.gl / goo.gl/maps links)
 * to exact latitude/longitude. Every redirect hop and embedded preview URL is strictly validated
 * against the Google Maps host allowlist to prevent SSRF.
 */
export async function resolveGoogleMapsLink(rawInput: string): Promise<ResolvedMapsLinkResult> {
  const input = sanitizeGoogleMapsUrl(rawInput);
  if (!input) {
    throw new Error('Paste a Google Maps link or geo: link.');
  }

  // Handle geo: URIs or raw coordinate pairs directly without outbound requests
  if (/^geo:/i.test(input) || /^-?\d{1,3}(?:\.\d+)?\s*,\s*-?\d{1,3}(?:\.\d+)?$/.test(input)) {
    const direct = extractCoordsFromMapsInput(input);
    if (!direct) {
      throw new Error('Could not read valid coordinates from that link.');
    }
    return { ...direct, resolvedUrl: input, redirected: false };
  }

  if (!isAllowedGoogleMapsUrl(input)) {
    throw new Error(
      'Paste a valid Google Maps link (maps.app.goo.gl, goo.gl/maps, maps.google.com, or google.com/maps).',
    );
  }

  // Full Google Maps URLs that already contain coordinates don't need an outbound fetch
  const immediate = extractCoordsFromMapsInput(input);
  if (immediate && !isShortGoogleMapsUrl(input)) {
    return { ...immediate, resolvedUrl: input, redirected: false };
  }

  let currentUrl = input;
  let redirected = false;
  let lastHtmlResponse: Response | null = null;

  for (let hop = 0; hop < MAX_REDIRECTS; hop += 1) {
    let response: Response;
    try {
      response = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: DESKTOP_HEADERS,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new Error('Could not reach Google Maps to expand that short link. Try pasting the full URL.');
    }

    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      let nextUrl: string;
      try {
        nextUrl = sanitizeGoogleMapsUrl(new URL(location, currentUrl).href);
      } catch {
        throw new Error('Short link redirected to an invalid URL.');
      }

      if (!isAllowedGoogleMapsUrl(nextUrl)) {
        throw new Error('Short link did not redirect to a valid Google Maps location.');
      }

      redirected = true;
      currentUrl = nextUrl;

      const parsedHop = extractCoordsFromMapsInput(nextUrl);
      if (parsedHop) {
        await response.body?.cancel().catch(() => {});
        return { ...parsedHop, resolvedUrl: nextUrl, redirected };
      }
      await response.body?.cancel().catch(() => {});
      continue;
    }

    const parsedCurrent = extractCoordsFromMapsInput(currentUrl);
    if (parsedCurrent) {
      await response.body?.cancel().catch(() => {});
      return { ...parsedCurrent, resolvedUrl: currentUrl, redirected };
    }

    lastHtmlResponse = response;
    break;
  }

  const finalCheck = extractCoordsFromMapsInput(currentUrl);
  if (finalCheck) {
    await lastHtmlResponse?.body?.cancel().catch(() => {});
    return { ...finalCheck, resolvedUrl: currentUrl, redirected };
  }

  // Mobile share links often expand to `/maps/place/<name>/data=!4m2!3m1!1s<cid>` with no coords
  // in the URL. Always fetch Google's embedded `/maps/preview/place` endpoint FIRST when present,
  // because the initial HTML shell can embed server-IP viewport coordinates instead of the pin.
  if (lastHtmlResponse && lastHtmlResponse.ok) {
    const html = await readResponseTextBounded(lastHtmlResponse, MAX_BODY_BYTES);

    // 1. Authoritative embedded `/maps/preview/place` payload (exact `[null,null,lat,lng]` for the CID)
    const previewPath = extractPreviewPlacePathFromHtml(html);
    if (previewPath) {
      const previewUrl = `https://www.google.com${previewPath}`;
      if (isAllowedGoogleMapsUrl(previewUrl)) {
        try {
          const previewRes = await fetch(previewUrl, {
            method: 'GET',
            redirect: 'manual',
            headers: {
              ...DESKTOP_HEADERS,
              Accept: 'application/json, text/plain, */*',
            },
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          });
          if (previewRes.ok) {
            const previewBody = await readResponseTextBounded(previewRes, MAX_BODY_BYTES);
            const fromPreview = extractCoordsFromMapsHtml(previewBody, {
              allowStaticMapCenterFallback: false,
            });
            if (fromPreview) {
              return { ...fromPreview, resolvedUrl: currentUrl, redirected };
            }
          } else {
            await previewRes.body?.cancel().catch(() => {});
          }
        } catch {
          // Fall through cleanly to HTML body fallbacks
        }
      }
    }

    // 2. Fallback: exact pin / JSON / canonical / markers inside HTML.
    // Skip shell [null,null,lat,lng] when preview/place was present because mobile place shells
    // embed server-IP viewport coordinates in APP_INITIALIZATION_STATE.
    const exactFromHtml = extractCoordsFromMapsHtml(html, {
      allowStaticMapCenterFallback: false,
      allowNullPairFallback: !previewPath,
    });
    if (exactFromHtml) {
      return { ...exactFromHtml, resolvedUrl: currentUrl, redirected };
    }

    // 3. Final fallback: staticmap meta center= only when no preview/place endpoint was present
    // (mobile place shells embed server-IP viewport coordinates in staticmap center=).
    if (!previewPath) {
      const metaFallback = extractCoordsFromMapsHtml(html, {
        allowStaticMapCenterFallback: true,
      });
      if (metaFallback) {
        return { ...metaFallback, resolvedUrl: currentUrl, redirected };
      }
    }
  } else {
    await lastHtmlResponse?.body?.cancel().catch(() => {});
  }

  throw new Error(
    'No coordinates found in that link. Open the spot in Google Maps, copy the full URL, or enter coordinates manually.',
  );
}
