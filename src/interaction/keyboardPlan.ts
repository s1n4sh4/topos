import type { Command } from '../commands/types';
import type { Id, ObjType } from '../model/types';
import {
  keyboardIntentFromKeyDown,
  keyboardIntentFromKeyUp,
} from './keyboardIntent';

type KeyDownLike = Parameters<typeof keyboardIntentFromKeyDown>[0];
type KeyUpLike = Parameters<typeof keyboardIntentFromKeyUp>[0];

export type KeyboardKeyDownPlan =
  | { kind: 'none' }
  | { kind: 'spaceDown'; activate: boolean }
  | { kind: 'undo' }
  | { kind: 'redo' }
  | { kind: 'deleteSelection'; command: Extract<Command, { kind: 'removeObjects' }> }
  | { kind: 'editSelection'; id: Id };

export type KeyboardKeyUpPlan =
  | { kind: 'none' }
  | { kind: 'spaceUp'; release: boolean };

export interface KeyboardPlanState {
  targetEditable: boolean;
  selection: ReadonlySet<Id>;
  selectedObjectType: ObjType | null;
  spaceHeld: boolean;
}

export function keyboardKeyDownPlan(event: KeyDownLike, state: KeyboardPlanState): KeyboardKeyDownPlan {
  const selectedIds = [...state.selection];
  const selectedId = selectedIds[0] ?? null;
  const intent = keyboardIntentFromKeyDown(event, {
    targetEditable: state.targetEditable,
    selectionSize: state.selection.size,
    selectedObjectEditable: state.selectedObjectType === 'text' || state.selectedObjectType === 'formula',
    spaceHeld: state.spaceHeld,
  });

  if (intent.kind === 'deleteSelection') {
    return { kind: 'deleteSelection', command: { kind: 'removeObjects', ids: selectedIds } };
  }

  if (intent.kind === 'editSelection' && selectedId) {
    return { kind: 'editSelection', id: selectedId };
  }

  if (intent.kind === 'spaceDown') return intent;
  if (intent.kind === 'undo') return intent;
  if (intent.kind === 'redo') return intent;
  return { kind: 'none' };
}

export function keyboardKeyUpPlan(event: KeyUpLike, spaceHeld: boolean): KeyboardKeyUpPlan {
  const intent = keyboardIntentFromKeyUp(event, spaceHeld);
  return intent.kind === 'spaceUp' ? intent : { kind: 'none' };
}
