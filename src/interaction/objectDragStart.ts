import type { Id, Obj } from '../model/types';
import { objectPointerIntent } from './objectPointerIntent';

export type ObjectDragStartIntent =
  | { kind: 'toggleSelection'; nextSelection: Set<Id> }
  | {
      kind: 'startDrag';
      ids: Id[];
      nextSelection: Set<Id> | null;
      hideAdornmentId: Id | null;
    };

export function objectDragStartIntent(
  selection: ReadonlySet<Id>,
  id: Id,
  shiftKey: boolean,
  obj: Obj | undefined,
): ObjectDragStartIntent {
  const intent = objectPointerIntent(selection, id, shiftKey);
  if (intent.kind === 'toggleSelection') return intent;

  return {
    kind: 'startDrag',
    ids: intent.ids,
    nextSelection: intent.nextSelection,
    hideAdornmentId: intent.freshSelectionId && obj && hasDragAdornments(obj)
      ? intent.freshSelectionId
      : null,
  };
}

export function hasDragAdornments(obj: Obj): boolean {
  return obj.type === 'line' || obj.type === 'arrow' || obj.type === 'rect' || obj.type === 'ellipse';
}
