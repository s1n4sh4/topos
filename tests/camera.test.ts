import { test } from 'node:test';
import { deepEqual, equal } from 'node:assert/strict';
import type { Camera } from '../src/camera/types';
import {
  screenRectCenter,
  screenToWorld,
  viewportCenterWorld,
  worldToScreen,
  zoomAtCursor,
} from '../src/camera/transform';

test('zoomAtCursor keeps the world point under the cursor fixed', () => {
  const cam: Camera = { x: 120, y: -80, k: 1.25 };
  const cursor = { sx: 340, sy: 220 };
  const before = screenToWorld(cursor.sx, cursor.sy, cam);

  const next = zoomAtCursor(cursor, 2.5, cam);
  const after = screenToWorld(cursor.sx, cursor.sy, next);
  const pinned = worldToScreen(before.wx, before.wy, next);

  deepEqual(after, before);
  equal(pinned.sx, cursor.sx);
  equal(pinned.sy, cursor.sy);
});

test('viewportCenterWorld uses the actual viewport rect center', () => {
  const cam: Camera = { x: 100, y: 50, k: 2 };
  const rect = { left: 80, top: 160, width: 800, height: 600 };

  deepEqual(screenRectCenter(rect), { sx: 480, sy: 460 });
  deepEqual(viewportCenterWorld(rect, cam), { wx: 190, wy: 205 });
});
