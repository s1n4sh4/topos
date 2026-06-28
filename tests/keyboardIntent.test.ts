import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  keyboardIntentFromKeyDown,
  keyboardIntentFromKeyUp,
  type KeyboardIntentState,
} from '../src/interaction/keyboardIntent';

type KeyDownFixture = Pick<KeyboardEvent, 'code' | 'key' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'repeat'>;

const idleState: KeyboardIntentState = {
  targetEditable: false,
  selectionSize: 0,
  selectedObjectEditable: false,
  spaceHeld: false,
};

function keyDown(overrides: Partial<KeyDownFixture>): KeyDownFixture {
  return {
    code: '',
    key: '',
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    repeat: false,
    ...overrides,
  };
}

test('space key intent prevents browser scroll but only activates pan once', () => {
  assert.deepEqual(
    keyboardIntentFromKeyDown(keyDown({ code: 'Space', key: ' ' }), idleState),
    { kind: 'spaceDown', activate: true },
  );
  assert.deepEqual(
    keyboardIntentFromKeyDown(keyDown({ code: 'Space', key: ' ', repeat: true }), idleState),
    { kind: 'spaceDown', activate: false },
  );
  assert.deepEqual(
    keyboardIntentFromKeyDown(keyDown({ code: 'Space', key: ' ' }), { ...idleState, spaceHeld: true }),
    { kind: 'spaceDown', activate: false },
  );
  assert.deepEqual(
    keyboardIntentFromKeyDown(keyDown({ code: 'Space', key: ' ' }), { ...idleState, targetEditable: true }),
    { kind: 'none' },
  );
});

test('space keyup releases pan only when it is held', () => {
  assert.deepEqual(keyboardIntentFromKeyUp({ code: 'Space' }, true), { kind: 'spaceUp', release: true });
  assert.deepEqual(keyboardIntentFromKeyUp({ code: 'Space' }, false), { kind: 'spaceUp', release: false });
  assert.deepEqual(keyboardIntentFromKeyUp({ code: 'Enter' }, true), { kind: 'none' });
});

test('undo and redo shortcuts ignore editable targets', () => {
  assert.deepEqual(
    keyboardIntentFromKeyDown(keyDown({ key: 'z', metaKey: true }), idleState),
    { kind: 'undo' },
  );
  assert.deepEqual(
    keyboardIntentFromKeyDown(keyDown({ key: 'Z', ctrlKey: true, shiftKey: true }), idleState),
    { kind: 'redo' },
  );
  assert.deepEqual(
    keyboardIntentFromKeyDown(keyDown({ key: 'y', ctrlKey: true }), idleState),
    { kind: 'redo' },
  );
  assert.deepEqual(
    keyboardIntentFromKeyDown(keyDown({ key: 'z', metaKey: true }), { ...idleState, targetEditable: true }),
    { kind: 'none' },
  );
});

test('delete intent requires a non-empty object selection', () => {
  assert.deepEqual(
    keyboardIntentFromKeyDown(keyDown({ key: 'Delete' }), { ...idleState, selectionSize: 2 }),
    { kind: 'deleteSelection' },
  );
  assert.deepEqual(
    keyboardIntentFromKeyDown(keyDown({ key: 'Backspace' }), { ...idleState, selectionSize: 1 }),
    { kind: 'deleteSelection' },
  );
  assert.deepEqual(
    keyboardIntentFromKeyDown(keyDown({ key: 'Delete' }), idleState),
    { kind: 'none' },
  );
});

test('edit intent requires one editable selected object', () => {
  assert.deepEqual(
    keyboardIntentFromKeyDown(keyDown({ key: 'Enter' }), {
      ...idleState,
      selectionSize: 1,
      selectedObjectEditable: true,
    }),
    { kind: 'editSelection' },
  );
  assert.deepEqual(
    keyboardIntentFromKeyDown(keyDown({ key: 'F2' }), {
      ...idleState,
      selectionSize: 1,
      selectedObjectEditable: true,
    }),
    { kind: 'editSelection' },
  );
  assert.deepEqual(
    keyboardIntentFromKeyDown(keyDown({ key: 'Enter', shiftKey: true }), {
      ...idleState,
      selectionSize: 1,
      selectedObjectEditable: true,
    }),
    { kind: 'none' },
  );
  assert.deepEqual(
    keyboardIntentFromKeyDown(keyDown({ key: 'Enter' }), {
      ...idleState,
      selectionSize: 2,
      selectedObjectEditable: true,
    }),
    { kind: 'none' },
  );
  assert.deepEqual(
    keyboardIntentFromKeyDown(keyDown({ key: 'Enter' }), {
      ...idleState,
      selectionSize: 1,
      selectedObjectEditable: false,
    }),
    { kind: 'none' },
  );
});
