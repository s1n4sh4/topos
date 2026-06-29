import { deepEqual } from 'node:assert/strict';
import { test } from 'node:test';
import type { Camera, ScreenRect } from '../src/camera/types';
import {
  viewportLocalPointFromClient,
  viewportRectFromSource,
  viewportWorldPointFromClient,
} from '../src/interaction/viewportFrame';

test('viewportRectFromSource snapshots layout data without retaining the source object', () => {
  const source = { left: 12, top: 34, width: 500, height: 300 };
  const fallback: ScreenRect = { left: 0, top: 0, width: 100, height: 100 };
  const rect = viewportRectFromSource(source, fallback);

  source.left = 99;

  deepEqual(rect, { left: 12, top: 34, width: 500, height: 300 });
});

test('viewportRectFromSource returns the fallback when no source is available', () => {
  const fallback: ScreenRect = { left: 1, top: 2, width: 3, height: 4 };

  deepEqual(viewportRectFromSource(null, fallback), fallback);
  deepEqual(viewportRectFromSource(undefined, fallback), fallback);
});

test('viewportLocalPointFromClient converts browser client coordinates to viewport-local coordinates', () => {
  const rect: ScreenRect = { left: 50, top: 25, width: 400, height: 200 };

  deepEqual(viewportLocalPointFromClient({ clientX: 175, clientY: 90 }, rect), { sx: 125, sy: 65 });
});

test('viewportWorldPointFromClient converts browser client coordinates through the cached camera', () => {
  const rect: ScreenRect = { left: 20, top: 40, width: 640, height: 480 };
  const camera: Camera = { x: 100, y: -50, k: 2 };

  deepEqual(viewportWorldPointFromClient({ clientX: 220, clientY: 190 }, rect, camera), { wx: 50, wy: 100 });
});
