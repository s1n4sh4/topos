import type { Id, Obj, Snapshot } from '../model/types';

export type LineHandleObject = Extract<Obj, { type: 'line' | 'arrow' }>;
export type ResizeHandleObject = Extract<Obj, { type: 'rect' | 'ellipse' }>;

export interface SelectionPresentation {
  selectedObject: Obj | undefined;
  lineEndpointObject: LineHandleObject | undefined;
  resizeObject: ResizeHandleObject | undefined;
  editingObject: Obj | undefined;
}

export function selectionPresentation(
  snapshot: Snapshot,
  selection: ReadonlySet<Id>,
  hiddenAdornmentId: Id | null,
  editingId: Id | null,
): SelectionPresentation {
  const selectedObject = singleSelectedObject(snapshot.objects, selection);
  const visibleSelectedObject =
    selectedObject && selectedObject.id !== hiddenAdornmentId ? selectedObject : undefined;

  return {
    selectedObject,
    lineEndpointObject: lineHandleObject(visibleSelectedObject),
    resizeObject: resizeHandleObject(visibleSelectedObject),
    editingObject: editingId ? snapshot.objects.get(editingId) : undefined,
  };
}

function singleSelectedObject(
  objects: ReadonlyMap<Id, Obj>,
  selection: ReadonlySet<Id>,
): Obj | undefined {
  if (selection.size !== 1) return undefined;
  const selectedId = selection.values().next().value;
  return selectedId ? objects.get(selectedId) : undefined;
}

function lineHandleObject(obj: Obj | undefined): LineHandleObject | undefined {
  return obj && (obj.type === 'line' || obj.type === 'arrow') ? obj : undefined;
}

function resizeHandleObject(obj: Obj | undefined): ResizeHandleObject | undefined {
  return obj && (obj.type === 'rect' || obj.type === 'ellipse') ? obj : undefined;
}
