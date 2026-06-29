import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  keyboardKeyDownPlan,
  keyboardKeyUpPlan,
  type KeyboardPlanState,
} from '../src/interaction/keyboardPlan';

type KeyDownFixture = Parameters<typeof keyboardKeyDownPlan>[0];

const idleState: KeyboardPlanState = {
  targetEditable: false,
  selection: new Set(),
  selectedObjectType: null,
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

test('keyboardKeyDownPlan keeps space as a UI-state action', () => {
  assert.deepEqual(
    keyboardKeyDownPlan(keyDown({ code: 'Space', key: ' ' }), idleState),
    { kind: 'spaceDown', activate: true },
  );
  assert.deepEqual(
    keyboardKeyDownPlan(keyDown({ code: 'Space', key: ' ', repeat: true }), idleState),
    { kind: 'spaceDown', activate: false },
  );
  assert.deepEqual(
    keyboardKeyDownPlan(keyDown({ code: 'Space', key: ' ' }), { ...idleState, targetEditable: true }),
    { kind: 'none' },
  );
});

test('keyboardKeyDownPlan maps undo and redo without command payloads', () => {
  assert.deepEqual(
    keyboardKeyDownPlan(keyDown({ key: 'z', metaKey: true }), idleState),
    { kind: 'undo' },
  );
  assert.deepEqual(
    keyboardKeyDownPlan(keyDown({ key: 'Z', ctrlKey: true, shiftKey: true }), idleState),
    { kind: 'redo' },
  );
  assert.deepEqual(
    keyboardKeyDownPlan(keyDown({ key: 'y', ctrlKey: true }), { ...idleState, targetEditable: true }),
    { kind: 'none' },
  );
});

test('keyboardKeyDownPlan builds delete commands from current selection order', () => {
  const selection = new Set(['rect-1', 'line-1']);

  assert.deepEqual(
    keyboardKeyDownPlan(keyDown({ key: 'Delete' }), {
      ...idleState,
      selection,
      selectedObjectType: 'rect',
    }),
    { kind: 'deleteSelection', command: { kind: 'removeObjects', ids: ['rect-1', 'line-1'] } },
  );
  assert.deepEqual(
    keyboardKeyDownPlan(keyDown({ key: 'Backspace' }), idleState),
    { kind: 'none' },
  );
});

test('keyboardKeyDownPlan edits only one selected editable object', () => {
  assert.deepEqual(
    keyboardKeyDownPlan(keyDown({ key: 'Enter' }), {
      ...idleState,
      selection: new Set(['text-1']),
      selectedObjectType: 'text',
    }),
    { kind: 'editSelection', id: 'text-1' },
  );
  assert.deepEqual(
    keyboardKeyDownPlan(keyDown({ key: 'F2' }), {
      ...idleState,
      selection: new Set(['formula-1']),
      selectedObjectType: 'formula',
    }),
    { kind: 'editSelection', id: 'formula-1' },
  );
  assert.deepEqual(
    keyboardKeyDownPlan(keyDown({ key: 'Enter' }), {
      ...idleState,
      selection: new Set(['rect-1']),
      selectedObjectType: 'rect',
    }),
    { kind: 'none' },
  );
  assert.deepEqual(
    keyboardKeyDownPlan(keyDown({ key: 'Enter' }), {
      ...idleState,
      selection: new Set(['text-1', 'text-2']),
      selectedObjectType: 'text',
    }),
    { kind: 'none' },
  );
});

test('keyboardKeyUpPlan releases space only when it is held', () => {
  assert.deepEqual(keyboardKeyUpPlan({ code: 'Space' }, true), { kind: 'spaceUp', release: true });
  assert.deepEqual(keyboardKeyUpPlan({ code: 'Space' }, false), { kind: 'spaceUp', release: false });
  assert.deepEqual(keyboardKeyUpPlan({ code: 'Enter' }, true), { kind: 'none' });
});
