import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  documentShortcutFromKeyDown,
  type DocumentShortcutState,
} from '../src/ui/documentShortcuts';

type KeyDownFixture = Parameters<typeof documentShortcutFromKeyDown>[0];

const cleanNativeState: DocumentShortcutState = {
  canOpenDocument: true,
  dirty: false,
  editing: false,
};

function keyDown(overrides: Partial<KeyDownFixture>): KeyDownFixture {
  return {
    key: '',
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    repeat: false,
    ...overrides,
  };
}

test('document shortcuts map native file keys to document actions', () => {
  assert.deepEqual(
    documentShortcutFromKeyDown(keyDown({ key: 's', metaKey: true }), cleanNativeState),
    { kind: 'save' },
  );
  assert.deepEqual(
    documentShortcutFromKeyDown(keyDown({ key: 'S', ctrlKey: true, shiftKey: true }), cleanNativeState),
    { kind: 'saveAs' },
  );
  assert.deepEqual(
    documentShortcutFromKeyDown(keyDown({ key: 'o', metaKey: true }), cleanNativeState),
    { kind: 'open', allowed: true },
  );
});

test('open shortcut is captured but blocked when the document is unsafe to replace', () => {
  assert.deepEqual(
    documentShortcutFromKeyDown(keyDown({ key: 'o', metaKey: true }), {
      ...cleanNativeState,
      dirty: true,
    }),
    { kind: 'open', allowed: false },
  );
  assert.deepEqual(
    documentShortcutFromKeyDown(keyDown({ key: 'o', ctrlKey: true }), {
      ...cleanNativeState,
      editing: true,
    }),
    { kind: 'open', allowed: false },
  );
  assert.deepEqual(
    documentShortcutFromKeyDown(keyDown({ key: 'o', metaKey: true }), {
      ...cleanNativeState,
      canOpenDocument: false,
    }),
    { kind: 'open', allowed: false },
  );
});

test('document shortcuts ignore unrelated modified keys', () => {
  assert.deepEqual(
    documentShortcutFromKeyDown(keyDown({ key: 's' }), cleanNativeState),
    { kind: 'none' },
  );
  assert.deepEqual(
    documentShortcutFromKeyDown(keyDown({ key: 's', metaKey: true, altKey: true }), cleanNativeState),
    { kind: 'none' },
  );
  assert.deepEqual(
    documentShortcutFromKeyDown(keyDown({ key: 'o', metaKey: true, repeat: true }), cleanNativeState),
    { kind: 'none' },
  );
  assert.deepEqual(
    documentShortcutFromKeyDown(keyDown({ key: 'o', metaKey: true, shiftKey: true }), cleanNativeState),
    { kind: 'none' },
  );
});
