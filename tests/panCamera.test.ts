import { deepEqual, ok } from 'node:assert/strict';
import { test } from 'node:test';
import type { Camera } from '../src/camera/types';
import { panCameraForClient, panStartMode } from '../src/interaction/panCamera';

test('panStartMode captures the pointer origin and starting camera', () => {
  const camera: Camera = { x: 12, y: -8, k: 1.5 };
  const mode = panStartMode({ clientX: 200, clientY: 140 }, camera);

  deepEqual(mode, {
    kind: 'pan',
    startSx: 200,
    startSy: 140,
    camStart: camera,
  });
});

test('panCameraForClient translates camera x/y by the pointer delta without changing zoom', () => {
  const camera: Camera = { x: 30, y: 40, k: 2 };
  const mode = panStartMode({ clientX: 100, clientY: 200 }, camera);

  deepEqual(panCameraForClient(mode, { clientX: 145, clientY: 170 }), { x: 75, y: 10, k: 2 });
});

test('panCameraForClient returns a new camera object', () => {
  const camera: Camera = { x: 0, y: 0, k: 1 };
  const mode = panStartMode({ clientX: 0, clientY: 0 }, camera);

  ok(panCameraForClient(mode, { clientX: 0, clientY: 0 }) !== camera);
});
