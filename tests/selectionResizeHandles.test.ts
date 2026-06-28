import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';

test('selection resize handles use the shared adornment drag contract', () => {
  const source = readFileSync('src/render/SelectionResizeHandles.tsx', 'utf8');

  assert.ok(source.includes('data-adornment-for={obj.id}'));
  assert.ok(source.includes('data-resize-handle={handle}'));
  assert.ok(source.includes('data-drag-transform={HANDLE_TRANSFORMS[handle]}'));
  assert.ok(source.includes("nw: 'translate(-50%, -50%)'"));
  assert.ok(source.includes("ne: 'translate(50%, -50%)'"));
  assert.ok(source.includes("sw: 'translate(-50%, 50%)'"));
  assert.ok(source.includes("se: 'translate(50%, 50%)'"));
});
