import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';

test('text editor does not render a per-object floating format toolbar', () => {
  const editorSource = readFileSync(resolve(process.cwd(), 'src/render/TextObjectEditor.tsx'), 'utf8');
  const cssSource = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');

  assert.equal(editorSource.includes('FormatToolbar'), false);
  assert.equal(editorSource.includes('fmt-toolbar'), false);
  assert.equal(cssSource.includes('.fmt-toolbar'), false);
  assert.equal(cssSource.includes('.fmt-btn'), false);
});

test('text editor container does not force an opaque editing background', () => {
  const editorSource = readFileSync(resolve(process.cwd(), 'src/render/TextObjectEditor.tsx'), 'utf8');

  assert.equal(editorSource.includes("background: '#fff'"), false);
  assert.equal(editorSource.includes('background: "#fff"'), false);
});
