import type { Command } from '../commands/types';
import type { Id, Obj } from '../model/types';
import { textDocFromString } from '../model/textContent';
import { cloneObjectsForPasteAt, parseObjectClipboard } from './objectClipboard';
import type { WorldAnchor } from './pasteAnchor';

export type PasteClipboardIntent =
  | { kind: 'objects'; objects: Obj[] }
  | { kind: 'text'; text: string };

export type PasteCommand = Extract<Command, { kind: 'addObject' | 'addObjects' }>;

export interface PasteCommandPlan {
  command: PasteCommand;
  selectIds: Id[];
}

export function pasteClipboardIntent(objectPayload: string, plainText: string): PasteClipboardIntent | null {
  const objects = parseObjectClipboard(objectPayload);
  if (objects && objects.length > 0) {
    return { kind: 'objects', objects };
  }

  if (plainText.trim() === '') return null;
  return { kind: 'text', text: plainText };
}

export function pasteCommandPlan(
  intent: PasteClipboardIntent,
  anchor: WorldAnchor,
  textId: Id,
  textWidth: number,
): PasteCommandPlan | null {
  if (intent.kind === 'objects') {
    const objs = cloneObjectsForPasteAt(intent.objects, anchor);
    if (objs.length === 0) return null;
    return {
      command: { kind: 'addObjects', objs },
      selectIds: objs.map((obj) => obj.id),
    };
  }

  const obj = {
    id: textId,
    type: 'text',
    x: anchor.wx,
    y: anchor.wy,
    w: textWidth,
    content: textDocFromString(intent.text),
  } satisfies Obj;

  return {
    command: { kind: 'addObject', obj },
    selectIds: [textId],
  };
}
