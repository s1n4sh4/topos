import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import type { Camera } from '../src/camera/types';
import {
  marqueeClickSelection,
  marqueeHitSelection,
  marqueeStartIntent,
  marqueeViewportBox,
  marqueeWorldRect,
} from '../src/interaction/marqueeSelection';

test('marqueeStartIntent clears selection for a replacing marquee', () => {
  const intent = marqueeStartIntent(new Set(['a', 'b']), false);

  assert.equal(intent.additive, false);
  assert.deepEqual([...intent.base], []);
  assert.deepEqual([...(intent.selectionOnStart ?? new Set())], []);
});

test('marqueeStartIntent preserves base selection for shift-add marquee', () => {
  const intent = marqueeStartIntent(new Set(['a', 'b']), true);

  assert.equal(intent.additive, true);
  assert.deepEqual([...intent.base], ['a', 'b']);
  assert.equal(intent.selectionOnStart, null);
});

test('marqueeViewportBox normalizes drag direction in viewport coordinates', () => {
  assert.deepEqual(marqueeViewportBox(100, 50, 20, 120), {
    left: 20,
    top: 50,
    w: 80,
    h: 70,
  });
});

test('marqueeWorldRect converts normalized screen bounds through camera space', () => {
  const camera: Camera = { x: 10, y: -20, k: 2 };

  assert.deepEqual(marqueeWorldRect(110, 80, 30, 180, camera), {
    x: 10,
    y: 50,
    w: 40,
    h: 50,
  });
});

test('marqueeClickSelection restores additive base or empty selection', () => {
  assert.deepEqual([...marqueeClickSelection({ additive: true, base: new Set(['a', 'b']) })], ['a', 'b']);
  assert.deepEqual([...marqueeClickSelection({ additive: false, base: new Set(['a', 'b']) })], []);
});

test('marqueeHitSelection replaces or adds hits to the base selection', () => {
  assert.deepEqual(
    [...marqueeHitSelection({ additive: false, base: new Set(['a']) }, new Set(['b', 'c']))],
    ['b', 'c'],
  );
  assert.deepEqual(
    [...marqueeHitSelection({ additive: true, base: new Set(['a', 'b']) }, new Set(['b', 'c']))],
    ['a', 'b', 'c'],
  );
});
