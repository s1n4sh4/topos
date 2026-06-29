import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { objectPointerIntent } from '../src/interaction/objectPointerIntent';

test('shift-click toggles object membership without starting a drag', () => {
  const add = objectPointerIntent(new Set(['a']), 'b', true);
  if (add.kind !== 'toggleSelection') throw new Error(`unexpected intent: ${add.kind}`);
  assert.deepEqual([...add.nextSelection].sort(), ['a', 'b']);

  const remove = objectPointerIntent(new Set(['a', 'b']), 'a', true);
  if (remove.kind !== 'toggleSelection') throw new Error(`unexpected intent: ${remove.kind}`);
  assert.deepEqual([...remove.nextSelection], ['b']);
});

test('plain pointerdown on a selected object drags the whole current selection', () => {
  const intent = objectPointerIntent(new Set(['a', 'b', 'c']), 'b', false);

  if (intent.kind !== 'startDrag') throw new Error(`unexpected intent: ${intent.kind}`);
  assert.deepEqual(intent.ids, ['a', 'b', 'c']);
  assert.equal(intent.nextSelection, null);
  assert.equal(intent.freshSelectionId, null);
});

test('plain pointerdown on an unselected object selects it and starts a solo drag', () => {
  const intent = objectPointerIntent(new Set(['a', 'b']), 'c', false);

  if (intent.kind !== 'startDrag') throw new Error(`unexpected intent: ${intent.kind}`);
  assert.deepEqual(intent.ids, ['c']);
  assert.deepEqual([...(intent.nextSelection ?? new Set())], ['c']);
  assert.equal(intent.freshSelectionId, 'c');
});
