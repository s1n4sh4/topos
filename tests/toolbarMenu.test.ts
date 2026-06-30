import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';

function read(path: string): string {
  return readFileSync(path, 'utf8');
}

test('toolbar exposes grouped command menus while keeping document status visible', () => {
  const toolbarSource = read('src/ui/Toolbar.tsx');
  const cssSource = read('src/index.css');

  assert.ok(toolbarSource.includes('role="menubar"'));
  assert.ok(toolbarSource.includes('role="menu"'));
  assert.ok(toolbarSource.includes('role="menuitem"'));

  for (const group of ['File', 'Edit', 'Insert', 'View']) {
    assert.ok(toolbarSource.includes(`label="${group}"`), `${group} menu should be present`);
  }

  for (const command of ['New Doc', 'New Canvas', 'Open', 'Save', 'Save As', 'Undo', 'Redo', 'Delete', 'Split Text Block', 'Arrange Nearby Text Blocks', 'Text', 'Formula', 'Rectangle', 'Line', 'Arrow', 'Reset Zoom']) {
    assert.ok(toolbarSource.includes(`label="${command}"`), `${command} command should be present`);
  }

  assert.ok(toolbarSource.includes('className="toolbar-status"'));
  assert.ok(toolbarSource.includes('className={`doc-title${documentState.dirty ?'));
  assert.ok(toolbarSource.includes('className="zoom"'));
  assert.ok(toolbarSource.includes('Open a Topos document'));
  assert.ok(toolbarSource.includes('Choose a new Topos document path through the current document repository'));

  assert.ok(toolbarSource.includes('onMouseEnter={() => setOpenMenu(label)}'));
  assert.ok(toolbarSource.includes('onFocusCapture={() => setOpenMenu(label)}'));
  assert.ok(toolbarSource.includes('aria-expanded={open}'));
  assert.ok(cssSource.includes('.menu-group.open .menu-panel'));
  assert.ok(cssSource.includes('.toolbar-status'));
});
