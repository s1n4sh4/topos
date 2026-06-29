import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clearMeasuredSize, getMeasuredSize, setMeasuredSize } from '../src/geometry/measure';
import { objBBox } from '../src/interaction/objectBounds';
import { textDocFromString } from '../src/model/textContent';

test('measured size cache skips unchanged writes and stores changed sizes', () => {
  const id = 'measure-cache-idempotent';
  clearMeasuredSize(id);

  assert.equal(setMeasuredSize(id, { w: 120, h: 48 }), true);
  assert.deepEqual(getMeasuredSize(id), { w: 120, h: 48 });
  assert.equal(setMeasuredSize(id, { w: 120, h: 48 }), false);
  assert.deepEqual(getMeasuredSize(id), { w: 120, h: 48 });
  assert.equal(setMeasuredSize(id, { w: 121, h: 48 }), true);
  assert.deepEqual(getMeasuredSize(id), { w: 121, h: 48 });

  clearMeasuredSize(id);
  assert.equal(getMeasuredSize(id), undefined);
});

test('clearing measured size returns content objects to deterministic fallback bounds', () => {
  const text = {
    id: 'measure-cache-text-bounds',
    type: 'text',
    x: 10,
    y: 20,
    w: 300,
    content: textDocFromString('alpha\nbeta'),
  } as const;

  clearMeasuredSize(text.id);
  assert.deepEqual(objBBox(text), { x: 10, y: 20, w: 300, h: 56 });

  setMeasuredSize(text.id, { w: 72, h: 44 });
  assert.deepEqual(objBBox(text), { x: 10, y: 20, w: 72, h: 44 });

  clearMeasuredSize(text.id);
  assert.deepEqual(objBBox(text), { x: 10, y: 20, w: 300, h: 56 });
});

test('static render size measurement stays behind the shared observer hook', () => {
  const renderSource = readFileSync('src/render/render.tsx', 'utf8');
  const hookSource = readFileSync('src/render/useMeasuredSize.ts', 'utf8');

  assert.ok(renderSource.includes("import { useMeasuredSize } from './useMeasuredSize';"));
  assert.equal(renderSource.match(/useMeasuredSize\(obj\.id, ref\);/g)?.length, 2);
  assert.equal(renderSource.includes('new ResizeObserver'), false);
  assert.ok(hookSource.includes("typeof ResizeObserver === 'undefined'"));
  assert.ok(hookSource.includes('clearMeasuredSize(id)'));
});
