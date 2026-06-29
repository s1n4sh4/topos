import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  didLineEndpointMove,
  didResizeBoxChange,
  isDragDeltaSignificant,
  isMarqueeDragSignificant,
} from '../src/interaction/pointerThresholds';

test('drag threshold treats sub-threshold pointer motion as a click', () => {
  assert.equal(isDragDeltaSignificant(2.99, 0), false);
  assert.equal(isDragDeltaSignificant(0, -2.99), false);
  assert.equal(isDragDeltaSignificant(3, 0), true);
  assert.equal(isDragDeltaSignificant(0, -3), true);
});

test('marquee threshold keeps tiny empty-space drags as empty clicks', () => {
  assert.equal(isMarqueeDragSignificant(10, 20, 12.9, 20), false);
  assert.equal(isMarqueeDragSignificant(10, 20, 10, 17.1), false);
  assert.equal(isMarqueeDragSignificant(10, 20, 13, 20), true);
  assert.equal(isMarqueeDragSignificant(10, 20, 10, 17), true);
});

test('line endpoint threshold only checks the active endpoint', () => {
  const start = { x1: 10, y1: 20, x2: 60, y2: 80 };

  assert.equal(didLineEndpointMove('start', start, { x1: 12.9, y1: 20, x2: 120, y2: 140 }), false);
  assert.equal(didLineEndpointMove('start', start, { x1: 13, y1: 20, x2: 60, y2: 80 }), true);
  assert.equal(didLineEndpointMove('end', start, { x1: 40, y1: 60, x2: 60, y2: 77.1 }), false);
  assert.equal(didLineEndpointMove('end', start, { x1: 10, y1: 20, x2: 57, y2: 80 }), true);
});

test('resize threshold uses the shared box epsilon', () => {
  const start = { x: 10, y: 20, w: 100, h: 80 };

  assert.equal(didResizeBoxChange(start, { x: 10.49, y: 20, w: 100, h: 80 }), false);
  assert.equal(didResizeBoxChange(start, { x: 10.5, y: 20, w: 100, h: 80 }), true);
  assert.equal(didResizeBoxChange(start, { x: 10, y: 20, w: 99.51, h: 80 }), false);
  assert.equal(didResizeBoxChange(start, { x: 10, y: 20, w: 99.5, h: 80 }), true);
});
