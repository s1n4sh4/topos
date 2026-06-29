import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { pasteAnchorWorldPoint } from '../src/interaction/pasteAnchor';
import type { Camera, ScreenPoint, ScreenRect } from '../src/camera/types';

const camera: Camera = { x: 100, y: 50, k: 2 };
const viewportRect: ScreenRect = { left: 80, top: 160, width: 800, height: 600 };

test('pasteAnchorWorldPoint uses the last pointer when it is inside the viewport', () => {
  const pointer: ScreenPoint = { sx: 480, sy: 460 };

  assert.deepEqual(pasteAnchorWorldPoint(pointer, viewportRect, camera), { wx: 150, wy: 125 });
});

test('pasteAnchorWorldPoint includes viewport edge points', () => {
  const pointer: ScreenPoint = { sx: 80, sy: 160 };

  assert.deepEqual(pasteAnchorWorldPoint(pointer, viewportRect, camera), { wx: -50, wy: -25 });
});

test('pasteAnchorWorldPoint falls back to viewport center when pointer is missing', () => {
  assert.deepEqual(pasteAnchorWorldPoint(null, viewportRect, camera), { wx: 150, wy: 125 });
});

test('pasteAnchorWorldPoint falls back to viewport center when pointer is outside the viewport', () => {
  const pointer: ScreenPoint = { sx: 79, sy: 460 };

  assert.deepEqual(pasteAnchorWorldPoint(pointer, viewportRect, camera), { wx: 150, wy: 125 });
});
