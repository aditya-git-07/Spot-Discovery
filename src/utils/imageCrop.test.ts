import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clampCropOffset,
  clampZoom,
  computeSourceCropRect,
  getAspectRatioValue,
  getMaxCropOffset,
} from './imageCrop.ts';

test('getAspectRatioValue returns accurate preset ratios', () => {
  assert.ok(Math.abs(getAspectRatioValue('16:9') - 16 / 9) < 0.0001);
  assert.ok(Math.abs(getAspectRatioValue('4:3') - 4 / 3) < 0.0001);
  assert.equal(getAspectRatioValue('1:1'), 1);
});

test('clampZoom restricts zoom between 1x and 3x', () => {
  assert.equal(clampZoom(0.2), 1);
  assert.equal(clampZoom(1.75), 1.75);
  assert.equal(clampZoom(5), 3);
  assert.equal(clampZoom(Number.NaN), 1);
});

test('clampCropOffset prevents dragging past image edges (zero blank margins)', () => {
  // 1000x1000 image in a 400x225 (16:9) frame at 1x zoom -> fills width exactly, extra height
  const max1x = getMaxCropOffset(1000, 1000, 400, 225, 1);
  assert.equal(max1x.x, 0);
  assert.ok(max1x.y > 0);

  const clamped = clampCropOffset({ x: 999, y: -999 }, 1000, 1000, 400, 225, 1);
  assert.equal(clamped.x, 0);
  assert.equal(clamped.y, -max1x.y);

  // At 2x zoom both axes allow panning
  const max2x = getMaxCropOffset(1000, 1000, 400, 225, 2);
  assert.ok(max2x.x > 0);
  assert.ok(max2x.y > max1x.y);
});

test('computeSourceCropRect maps centered and panned viewports cleanly to natural pixels', () => {
  // Portrait 1000x2000 image in 400x225 (16:9) frame at 1x -> covers width (1000px), crops height (562.5px)
  const centered = computeSourceCropRect({
    imgW: 1000,
    imgH: 2000,
    frameW: 400,
    frameH: 225,
    zoom: 1,
    offset: { x: 0, y: 0 },
  });
  assert.equal(Math.round(centered.sx), 0);
  assert.equal(Math.round(centered.sw), 1000);
  assert.equal(Math.round(centered.sh), 563);
  assert.equal(Math.round(centered.sy), Math.round((2000 - 562.5) / 2));
  assert.equal(centered.outWidth, 1000);
  assert.equal(centered.outHeight, 563);

  // Panning down moves visible window toward the top of the source image
  const max = getMaxCropOffset(1000, 2000, 400, 225, 1);
  const topAnchored = computeSourceCropRect({
    imgW: 1000,
    imgH: 2000,
    frameW: 400,
    frameH: 225,
    zoom: 1,
    offset: { x: 0, y: max.y },
  });
  assert.ok(Math.abs(topAnchored.sy) < 0.5);

  // High-res landscape 3200x1800 caps output to max 1200px wide
  const zoomed = computeSourceCropRect({
    imgW: 3200,
    imgH: 1800,
    frameW: 640,
    frameH: 360,
    zoom: 2,
    offset: { x: 0, y: 0 },
  });
  assert.equal(Math.round(zoomed.sw), 1600);
  assert.equal(Math.round(zoomed.sh), 900);
  assert.equal(zoomed.outWidth, 1200);
  assert.equal(zoomed.outHeight, 675);
});
