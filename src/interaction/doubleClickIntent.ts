import type { Id, Obj, Snapshot } from '../model/types';

export type DoubleClickIntent =
  | { kind: 'editObject'; id: Id }
  | { kind: 'ignoreObject'; id: Id }
  | { kind: 'createText' };

export function doubleClickIntent(snapshot: Snapshot, id: Id | null): DoubleClickIntent {
  if (id === null) return { kind: 'createText' };
  const obj = snapshot.objects.get(id);
  if (!obj) return { kind: 'createText' };
  return isDoubleClickEditableObject(obj)
    ? { kind: 'editObject', id }
    : { kind: 'ignoreObject', id };
}

export function isDoubleClickEditableObject(obj: Obj): boolean {
  return obj.type === 'text' || obj.type === 'formula';
}
