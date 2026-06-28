import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';

test('static text separates drag root from content hit target', () => {
  const renderSource = readFileSync(resolve(process.cwd(), 'src/render/render.tsx'), 'utf8');
  const interactionSource = readFileSync(resolve(process.cwd(), 'src/interaction/useInteraction.ts'), 'utf8');
  const cssSource = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');

  assert.ok(renderSource.includes('data-id={obj.id}'));
  assert.ok(renderSource.includes('data-hit-id={obj.id}'));
  assert.ok(renderSource.includes("pointerEvents: 'none'"));
  assert.ok(renderSource.includes("pointerEvents: 'auto'"));
  assert.ok(interactionSource.indexOf("target.closest('[data-hit-id]')") < interactionSource.indexOf("target.closest('[data-id]')"));
  assert.ok(cssSource.includes('.rich-text-hit'));
});
