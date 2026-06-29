import type { Command } from '../commands/types';
import type { Id, Obj, Snapshot } from '../model/types';
import {
  objectClipboardPlainText,
  selectedObjectsForClipboard,
  serializeObjectClipboard,
} from './objectClipboard';

export type CutCommand = Extract<Command, { kind: 'removeObjects' }>;

export interface ClipboardWritePlan {
  objects: Obj[];
  payload: string;
  plainText: string;
  objectIds: Id[];
}

export function clipboardWritePlan(snapshot: Snapshot, selection: ReadonlySet<Id>): ClipboardWritePlan | null {
  if (selection.size === 0) return null;
  const objects = selectedObjectsForClipboard(snapshot, selection);
  if (objects.length === 0) return null;
  return {
    objects,
    payload: serializeObjectClipboard(objects),
    plainText: objectClipboardPlainText(objects),
    objectIds: objects.map((obj) => obj.id),
  };
}

export function cutCommandFromClipboardWritePlan(plan: ClipboardWritePlan): CutCommand {
  return { kind: 'removeObjects', ids: plan.objectIds };
}
