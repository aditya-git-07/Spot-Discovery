import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractCoordsFromMapsHtml,
  extractCoordsFromMapsInput,
  extractPreviewPlacePathFromHtml,
  isAllowedGoogleMapsUrl,
  isShortGoogleMapsUrl,
  sanitizeGoogleMapsUrl,
} from './mapsLink.ts';

test('sanitizeGoogleMapsUrl strips g_st mobile app params while keeping other params', () => {
  assert.equal(
    sanitizeGoogleMapsUrl('https://maps.app.goo.gl/VEh4futqrL8peH499?g_st=ac'),
    'https://maps.app.goo.gl/VEh4futqrL8peH499',
  );
  assert.equal(
    sanitizeGoogleMapsUrl('https://maps.google.com/?q=12.80,80.11&g_st=wa'),
    'https://maps.google.com/?q=12.80%2C80.11',
  );
  assert.equal(sanitizeGoogleMapsUrl('geo:12.668363,79.962984'), 'geo:12.668363,79.962984');
});

test('extractCoordsFromMapsInput prioritizes exact !3d!4d pin over @lat,lng viewport', () => {
  const url =
    'https://www.google.com/maps/place/Hidden+Lake/@12.975000,80.170000,15z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d12.97188!4d80.17497';
  const result = extractCoordsFromMapsInput(url);
  assert.deepEqual(result, { lat: 12.97188, lng: 80.17497, source: 'place_pin' });
});

test('extractCoordsFromMapsInput handles @lat,lng, ?q=, ?ll=, /search/, and geo: URIs', () => {
  assert.deepEqual(
    extractCoordsFromMapsInput('https://www.google.com/maps/@12.806045,80.116323,17z'),
    { lat: 12.806045, lng: 80.116323, source: 'viewport' },
  );
  assert.deepEqual(
    extractCoordsFromMapsInput('https://maps.google.com/?q=12.752187,80.090141'),
    { lat: 12.752187, lng: 80.090141, source: 'query_param' },
  );
  assert.deepEqual(
    extractCoordsFromMapsInput('https://maps.google.com/maps?ll=12.801563,80.148937&z=16'),
    { lat: 12.801563, lng: 80.148937, source: 'query_param' },
  );
  assert.deepEqual(
    extractCoordsFromMapsInput('https://www.google.com/maps/search/12.802388,+79.983141'),
    { lat: 12.802388, lng: 79.983141, source: 'query_param' },
  );
  assert.deepEqual(
    extractCoordsFromMapsInput('geo:12.668363,79.962984?q=Hill+Temple'),
    { lat: 12.668363, lng: 79.962984, source: 'geo' },
  );
});

test('extractPreviewPlacePathFromHtml unescapes embedded preview/place URL and strips sig', () => {
  const html =
    '<link href="/maps/preview/place?authuser=0&amp;hl=en&amp;pb=%211m15%211s0x3904f75baf6e4bdb%3A0x765252df9c49b6ae&amp;sig=AMAbHIJPazCFclv_8">';
  assert.equal(
    extractPreviewPlacePathFromHtml(html),
    '/maps/preview/place?authuser=0&hl=en&pb=%211m15%211s0x3904f75baf6e4bdb%3A0x765252df9c49b6ae',
  );
  // Prefers unsigned candidate when multiple preview URLs exist
  const htmlMulti =
    '<script>"/maps/preview/place?authuser=0&pb=signed&sig=abc" "/maps/preview/place?authuser=0&pb=plain"</script>';
  assert.equal(
    extractPreviewPlacePathFromHtml(htmlMulti),
    '/maps/preview/place?authuser=0&pb=plain',
  );
  // Handles JSON-escaped \u003d/\u0026 without truncating and skips truncated URLs missing pb=
  const htmlEscaped =
    '<script>"/maps/preview/place?authuser=0" "/maps/preview/place?authuser\\u003d0\\u0026hl\\u003den\\u0026pb\\u003d%211m15\\u0026sig\\u003dxyz"</script>';
  assert.equal(
    extractPreviewPlacePathFromHtml(htmlEscaped),
    '/maps/preview/place?authuser=0&hl=en&pb=%211m15',
  );
  assert.equal(extractPreviewPlacePathFromHtml('<html>no preview here</html>'), null);
});

test('extractCoordsFromMapsHtml parses exact pins, [null,null,lat,lng], JSON, canonical, and og:image', () => {
  // Exact !3d!4d beats staticmap center=
  const withPin =
    '<meta property="og:image" content="https://maps.google.com/maps/api/staticmap?center=35.7060647%2C139.65926205&amp;zoom=11"><script>var x="!8m2!3d32.0143205!4d77.1366639";</script>';
  assert.deepEqual(extractCoordsFromMapsHtml(withPin), {
    lat: 32.01432,
    lng: 77.136664,
    source: 'place_pin',
  });

  // preview/place [null,null,lat,lng]
  const previewBody = ')]}\'\n[null,[null,null,32.0143205,77.1366639],"0x3904f75baf6e4bdb:0x765252df9c49b6ae"]';
  assert.deepEqual(extractCoordsFromMapsHtml(previewBody), {
    lat: 32.01432,
    lng: 77.136664,
    source: 'html_embed',
  });

  // JSON "lat"/"lng"
  assert.deepEqual(
    extractCoordsFromMapsHtml('<script>{"lat":12.97188,"lng":80.17497}</script>'),
    { lat: 12.97188, lng: 80.17497, source: 'html_embed' },
  );

  // Canonical link
  assert.deepEqual(
    extractCoordsFromMapsHtml(
      '<link rel="canonical" href="https://www.google.com/maps/place/Test/@12.806045,80.116323,17z">',
    ),
    { lat: 12.806045, lng: 80.116323, source: 'viewport' },
  );

  // Meta refresh
  assert.deepEqual(
    extractCoordsFromMapsHtml(
      '<meta http-equiv="refresh" content="0;url=https://maps.google.com/?q=12.752187,80.090141">',
    ),
    { lat: 12.752187, lng: 80.090141, source: 'query_param' },
  );

  // Bare staticmap center= skipped when allowStaticMapCenterFallback is false, parsed when true
  const staticMapOnly =
    '<meta content="https://maps.google.com/maps/api/staticmap?center=35.7060647%2C139.65926205&amp;zoom=11" property="og:image">';
  assert.equal(
    extractCoordsFromMapsHtml(staticMapOnly, { allowStaticMapCenterFallback: false }),
    null,
  );
  assert.deepEqual(
    extractCoordsFromMapsHtml(staticMapOnly, { allowStaticMapCenterFallback: true }),
    { lat: 35.706065, lng: 139.659262, source: 'staticmap_meta' },
  );
});

test('extractCoordsFromMapsInput rejects invalid coordinates and unsupported strings', () => {
  assert.equal(extractCoordsFromMapsInput('https://www.google.com/maps/?q=120.5,80.1'), null);
  assert.equal(extractCoordsFromMapsInput('not a link'), null);
  assert.equal(extractCoordsFromMapsInput('javascript:alert(1)'), null);
});

test('allowlist strictly permits Google Maps hosts and blocks arbitrary or private hosts', () => {
  assert.equal(isAllowedGoogleMapsUrl('https://maps.app.goo.gl/abc123XYZ'), true);
  assert.equal(isAllowedGoogleMapsUrl('https://goo.gl/maps/abc123'), true);
  assert.equal(isAllowedGoogleMapsUrl('https://www.google.com/maps/place/Test/@12.8,80.0,15z'), true);
  assert.equal(isAllowedGoogleMapsUrl('https://maps.google.com/?q=12.8,80.0'), true);
  assert.equal(isShortGoogleMapsUrl('https://maps.app.goo.gl/abc123XYZ'), true);
  assert.equal(isShortGoogleMapsUrl('https://goo.gl/maps/abc123'), true);

  // Blocked hosts (SSRF guardrails)
  assert.equal(isAllowedGoogleMapsUrl('http://127.0.0.1:3000/api/health'), false);
  assert.equal(isAllowedGoogleMapsUrl('http://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isAllowedGoogleMapsUrl('https://evil.example.com/maps/place/@12.8,80.0'), false);
  assert.equal(isAllowedGoogleMapsUrl('https://www.google.com/search?q=test'), false);
  assert.equal(isAllowedGoogleMapsUrl('https://goo.gl/other'), false);
});
