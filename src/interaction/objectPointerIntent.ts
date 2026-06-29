import type { Id } from '../model/types';
import { selectOne, toggleSelection } from './selection';

export type ObjectPointerIntent =
  | { kind: 'toggleSelection'; nextSelection: Set<Id> }
  | {
      kind: 'startDrag';
      ids: Id[];
      nextSelection: Set<Id> | null;
      freshSelectionId: Id | null;
    };

export function objectPointerIntent(
  selection: ReadonlySet<Id>,
  id: Id,
  shiftKey: boolean,
): ObjectPointerIntent {
  if (shiftKey) {
    return {
      kind: 'toggleSelection',
      nextSelection: toggleSelection(selection, id),
    };
  }

  if (selection.has(id)) {
    return {
      kind: 'startDrag',
      ids: [...selection],
      nextSelection: null,
      freshSelectionId: null,
    };
  }

  return {
    kind: 'startDrag',
    ids: [id],
    nextSelection: selectOne(id),
    freshSelectionId: id,
  };
}
