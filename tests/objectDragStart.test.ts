import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { hasDragAdornments, objectDragStartIntent } from '../src/interaction/objectDragStart';
import type { Obj } from '../src/model/types';

const rect: Obj = { id: 'rect-1', type: 'rect', x: 10, y: 20, w: 100, h: 80, stroke: '#111', fill: '#fff' };
const line: Obj = { id: 'line-1', type: 'line', x1: 10, y1: 20, x2: 110, y2: 80, stroke: '#111' };
const text: Obj = { id: 'text-1', type: 'text', x: 10, y: 20, w: 200, content: { type: 'doc', content: [] } };

test('objectDragStartIntent keeps shift-click as a selection toggle', () => {
  const intent = objectDragStartIntent(new Set(['rect-1']), 'line-1', true, line);

  assert.equal(intent.kind, 'toggleSelection');
  if (intent.kind !== 'toggleSelection') return;
  assert.deepEqual([...intent.nextSelection].sort(), ['line-1', 'rect-1']);
});

test('objectDragStartIntent starts a selected-object group drag without hiding handles', () => {
  const intent = objectDragStartIntent(new Set(['rect-1', 'line-1']), 'line-1', false, line);

  assert.deepEqual(intent, {
    kind: 'startDrag',
    ids: ['rect-1', 'line-1'],
    nextSelection: null,
    hideAdornmentId: null,
  });
});

test('objectDragStartIntent selects a fresh adornment object and hides its handles during drag', () => {
  const intent = objectDragStartIntent(new Set(['text-1']), 'rect-1', false, rect);

  assert.equal(intent.kind, 'startDrag');
  if (intent.kind !== 'startDrag') return;
  assert.deepEqual(intent.ids, ['rect-1']);
  assert.deepEqual([...(intent.nextSelection ?? new Set())], ['rect-1']);
  assert.equal(intent.hideAdornmentId, 'rect-1');
});

test('objectDragStartIntent does not hide handles for fresh objects without adornments', () => {
  const intent = objectDragStartIntent(new Set(['rect-1']), 'text-1', false, text);

  assert.equal(intent.kind, 'startDrag');
  if (intent.kind !== 'startDrag') return;
  assert.deepEqual(intent.ids, ['text-1']);
  assert.deepEqual([...(intent.nextSelection ?? new Set())], ['text-1']);
  assert.equal(intent.hideAdornmentId, null);
});

test('objectDragStartIntent tolerates a missing model object while still starting drag', () => {
  const intent = objectDragStartIntent(new Set(['rect-1']), 'missing', false, undefined);

  assert.equal(intent.kind, 'startDrag');
  if (intent.kind !== 'startDrag') return;
  assert.deepEqual(intent.ids, ['missing']);
  assert.deepEqual([...(intent.nextSelection ?? new Set())], ['missing']);
  assert.equal(intent.hideAdornmentId, null);
});

test('hasDragAdornments tracks current selectable adornment-bearing object types', () => {
  assert.equal(hasDragAdornments(rect), true);
  assert.equal(hasDragAdornments(line), true);
  assert.equal(hasDragAdornments(text), false);
});
