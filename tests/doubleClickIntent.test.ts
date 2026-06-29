import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { doubleClickIntent, isDoubleClickEditableObject } from '../src/interaction/doubleClickIntent';
import type { Obj, Snapshot } from '../src/model/types';

const text: Obj = { id: 'text-1', type: 'text', x: 10, y: 20, w: 240, content: { type: 'doc', content: [] } };
const formula: Obj = { id: 'formula-1', type: 'formula', x: 10, y: 20, w: 240, latex: 'x^2' };
const rect: Obj = { id: 'rect-1', type: 'rect', x: 10, y: 20, w: 100, h: 80, stroke: '#111', fill: '#fff' };
const arrow: Obj = { id: 'arrow-1', type: 'arrow', x1: 10, y1: 20, x2: 100, y2: 80, stroke: '#111' };

function snapshot(objects: Obj[]): Snapshot {
  return {
    objects: new Map(objects.map((obj) => [obj.id, obj])),
    z: objects.map((obj) => obj.id),
  };
}

test('doubleClickIntent edits text and formula objects', () => {
  const scene = snapshot([text, formula, rect]);

  assert.deepEqual(doubleClickIntent(scene, 'text-1'), { kind: 'editObject', id: 'text-1' });
  assert.deepEqual(doubleClickIntent(scene, 'formula-1'), { kind: 'editObject', id: 'formula-1' });
});

test('doubleClickIntent ignores non-editable objects instead of creating text', () => {
  const scene = snapshot([text, rect, arrow]);

  assert.deepEqual(doubleClickIntent(scene, 'rect-1'), { kind: 'ignoreObject', id: 'rect-1' });
  assert.deepEqual(doubleClickIntent(scene, 'arrow-1'), { kind: 'ignoreObject', id: 'arrow-1' });
});

test('doubleClickIntent creates text for empty or stale object hits', () => {
  const scene = snapshot([text]);

  assert.deepEqual(doubleClickIntent(scene, null), { kind: 'createText' });
  assert.deepEqual(doubleClickIntent(scene, 'missing'), { kind: 'createText' });
});

test('isDoubleClickEditableObject tracks editable object types only', () => {
  assert.equal(isDoubleClickEditableObject(text), true);
  assert.equal(isDoubleClickEditableObject(formula), true);
  assert.equal(isDoubleClickEditableObject(rect), false);
  assert.equal(isDoubleClickEditableObject(arrow), false);
});
