type DocumentShortcutKeyDown = Pick<
  KeyboardEvent,
  'key' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'repeat'
>;

export type DocumentShortcutPlan =
  | { kind: 'none' }
  | { kind: 'open'; allowed: boolean }
  | { kind: 'save' }
  | { kind: 'saveAs' };

export interface DocumentShortcutState {
  canOpenDocument: boolean;
  dirty: boolean;
  editing: boolean;
}

export function documentShortcutFromKeyDown(
  event: DocumentShortcutKeyDown,
  state: DocumentShortcutState,
): DocumentShortcutPlan {
  if (event.repeat || event.altKey) return { kind: 'none' };
  if (!event.metaKey && !event.ctrlKey) return { kind: 'none' };

  const key = event.key.toLowerCase();
  if (key === 's') return event.shiftKey ? { kind: 'saveAs' } : { kind: 'save' };
  if (key === 'o' && !event.shiftKey) {
    return {
      kind: 'open',
      allowed: state.canOpenDocument && !state.dirty && !state.editing,
    };
  }

  return { kind: 'none' };
}
