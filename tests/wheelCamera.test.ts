import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import type { Camera } from '../src/camera/types';
import { screenToWorld, worldToScreen } from '../src/camera/transform';
import { canHandleWheelCamera, panCameraByWheel, zoomCameraByWheel } from '../src/interaction/wheelCamera';

test('panCameraByWheel translates the camera without changing zoom', () => {
  const cam: Camera = { x: 120, y: -40, k: 1.5 };

  assert.deepEqual(panCameraByWheel(cam, 24, -12), { x: 96, y: -28, k: 1.5 });
});

test('zoomCameraByWheel keeps the cursor world point pinned', () => {
  const cam: Camera = { x: 120, y: -80, k: 1.25 };
  const cursor = { sx: 340, sy: 220 };
  const before = screenToWorld(cursor.sx, cursor.sy, cam);

  const next = zoomCameraByWheel(cam, cursor, -220);
  const after = screenToWorld(cursor.sx, cursor.sy, next);
  const pinned = worldToScreen(before.wx, before.wy, next);

  assert.ok(Math.abs(after.wx - before.wx) < 1e-10);
  assert.ok(Math.abs(after.wy - before.wy) < 1e-10);
  assert.ok(Math.abs(pinned.sx - cursor.sx) < 1e-10);
  assert.ok(Math.abs(pinned.sy - cursor.sy) < 1e-10);
});

test('zoomCameraByWheel clamps wheel zoom to the camera limits', () => {
  const cam: Camera = { x: 0, y: 0, k: 1 };
  const cursor = { sx: 100, sy: 100 };

  assert.equal(zoomCameraByWheel(cam, cursor, -10000).k, 8);
  assert.equal(zoomCameraByWheel(cam, cursor, 10000).k, 0.1);
});

test('canHandleWheelCamera keeps trackpad pan and zoom available while editing text', () => {
  assert.equal(canHandleWheelCamera({ kind: 'idle' }), true);
  assert.equal(canHandleWheelCamera({ kind: 'editing', id: 'text-1' }), true);
  assert.equal(canHandleWheelCamera({ kind: 'pan', startSx: 0, startSy: 0, camStart: { x: 0, y: 0, k: 1 } }), false);
});
