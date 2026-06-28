export type KeyboardIntent =
  | { kind: 'none' }
  | { kind: 'spaceDown'; activate: boolean }
  | { kind: 'spaceUp'; release: boolean }
  | { kind: 'undo' }
  | { kind: 'redo' }
  | { kind: 'deleteSelection' }
  | { kind: 'editSelection' };

export interface KeyboardIntentState {
  targetEditable: boolean;
  selectionSize: number;
  selectedObjectEditable: boolean;
  spaceHeld: boolean;
}

type KeyboardLike = Pick<KeyboardEvent, 'code' | 'key' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'repeat'>;
type KeyboardUpLike = Pick<KeyboardEvent, 'code'>;

export function keyboardIntentFromKeyDown(event: KeyboardLike, state: KeyboardIntentState): KeyboardIntent {
  if (event.code === 'Space') {
    if (state.targetEditable) return { kind: 'none' };
    return { kind: 'spaceDown', activate: !state.spaceHeld && !event.repeat };
  }

  const mod = event.metaKey || event.ctrlKey;
  if (state.targetEditable) return { kind: 'none' };

  if (mod && (event.key === 'z' || event.key === 'Z')) {
    return event.shiftKey ? { kind: 'redo' } : { kind: 'undo' };
  }

  if (mod && event.key === 'y') return { kind: 'redo' };

  if (event.key === 'Delete' || event.key === 'Backspace') {
    return state.selectionSize > 0 ? { kind: 'deleteSelection' } : { kind: 'none' };
  }

  if ((event.key === 'Enter' && !event.shiftKey && !mod) || event.key === 'F2') {
    return state.selectionSize === 1 && state.selectedObjectEditable
      ? { kind: 'editSelection' }
      : { kind: 'none' };
  }

  return { kind: 'none' };
}

export function keyboardIntentFromKeyUp(event: KeyboardUpLike, spaceHeld: boolean): KeyboardIntent {
  if (event.code !== 'Space') return { kind: 'none' };
  return { kind: 'spaceUp', release: spaceHeld };
}
