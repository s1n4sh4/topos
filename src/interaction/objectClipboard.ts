import { nanoid } from 'nanoid';
import type { BBox, Id, Obj, Snapshot } from '../model/types';
import { cloneTextContent, isTextContent, textContentFromDoc } from '../model/textContent';

export const OBJECT_CLIPBOARD_MIME = 'application/x-topos-objects+json';
export const LEGACY_OBJECT_CLIPBOARD_MIME = 'application/x-tessera-objects+json';

interface ObjectClipboardPayload {
  version: 1;
  objects: Obj[];
}

export function selectedObjectsForClipboard(snapshot: Snapshot, selection: ReadonlySet<Id>): Obj[] {
  const out: Obj[] = [];
  for (const id of snapshot.z) {
    if (!selection.has(id)) continue;
    const obj = snapshot.objects.get(id);
    if (obj) out.push(cloneObj(obj));
  }
  return out;
}

export function serializeObjectClipboard(objects: Obj[]): string {
  const payload: ObjectClipboardPayload = { version: 1, objects };
  return JSON.stringify(payload);
}

export function objectClipboardPlainText(objects: Obj[]): string {
  const text = objects.map((obj) => objectPlainText(obj)).filter((s) => s.length > 0);
  if (text.length > 0) return text.join('\n');
  return `${objects.length} Topos object${objects.length === 1 ? '' : 's'}`;
}

export function parseObjectClipboard(data: string): Obj[] | null {
  if (!data.trim()) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(data) as unknown;
  } catch {
    return null;
  }
  if (!isRecord(parsed) || parsed.version !== 1 || !Array.isArray(parsed.objects)) return null;
  const objects: Obj[] = [];
  for (const value of parsed.objects) {
    const obj = readClipboardObj(value);
    if (!obj) return null;
    objects.push(obj);
  }
  return objects;
}

export function readObjectClipboardPayload(clipboardData: DataTransfer | null | undefined): string {
  if (!clipboardData) return '';
  return clipboardData.getData(OBJECT_CLIPBOARD_MIME) || clipboardData.getData(LEGACY_OBJECT_CLIPBOARD_MIME);
}

export function cloneObjectsForPasteAt(objects: Obj[], anchor: { wx: number; wy: number }): Obj[] {
  const box = objectsBBox(objects);
  if (!box) return [];
  const dx = anchor.wx - box.x;
  const dy = anchor.wy - box.y;
  return objects.map((obj) => translateClonedObj(obj, nanoid(), dx, dy));
}

function objectPlainText(obj: Obj): string {
  switch (obj.type) {
    case 'text':
      return textContentFromDoc(obj.content);
    case 'formula':
      return `$$${obj.latex}$$`;
    case 'rect':
      return '[Topos rect]';
    case 'ellipse':
      return '[Topos ellipse]';
    case 'line':
      return '[Topos line]';
    case 'arrow':
      return '[Topos arrow]';
  }
}

function cloneObj(obj: Obj): Obj {
  switch (obj.type) {
    case 'text':
      return { ...obj, content: cloneTextContent(obj.content) };
    case 'rect':
      return { ...obj };
    case 'ellipse':
      return { ...obj };
    case 'line':
      return { ...obj };
    case 'arrow':
      return { ...obj };
    case 'formula':
      return { ...obj };
  }
}

function translateClonedObj(obj: Obj, id: Id, dx: number, dy: number): Obj {
  switch (obj.type) {
    case 'text':
      return { ...obj, id, x: obj.x + dx, y: obj.y + dy, content: cloneTextContent(obj.content) };
    case 'rect':
      return { ...obj, id, x: obj.x + dx, y: obj.y + dy };
    case 'ellipse':
      return { ...obj, id, x: obj.x + dx, y: obj.y + dy };
    case 'line':
      return { ...obj, id, x1: obj.x1 + dx, y1: obj.y1 + dy, x2: obj.x2 + dx, y2: obj.y2 + dy };
    case 'arrow':
      return { ...obj, id, x1: obj.x1 + dx, y1: obj.y1 + dy, x2: obj.x2 + dx, y2: obj.y2 + dy };
    case 'formula':
      return { ...obj, id, x: obj.x + dx, y: obj.y + dy };
  }
}

function objectsBBox(objects: Obj[]): BBox | null {
  let box: BBox | null = null;
  for (const obj of objects) box = unionBBox(box, objClipboardBBox(obj));
  return box;
}

function objClipboardBBox(obj: Obj): BBox {
  switch (obj.type) {
    case 'text': {
      const lines = Math.max(1, textContentFromDoc(obj.content).split('\n').length);
      return { x: obj.x, y: obj.y, w: obj.w, h: lines * 20 + 16 };
    }
    case 'formula':
      return { x: obj.x, y: obj.y, w: obj.w, h: 56 };
    case 'rect':
    case 'ellipse':
      return { x: obj.x, y: obj.y, w: obj.w, h: obj.h };
    case 'line':
    case 'arrow': {
      const x = Math.min(obj.x1, obj.x2);
      const y = Math.min(obj.y1, obj.y2);
      return { x, y, w: Math.max(1, Math.abs(obj.x2 - obj.x1)), h: Math.max(1, Math.abs(obj.y2 - obj.y1)) };
    }
  }
}

function unionBBox(a: BBox | null, b: BBox): BBox {
  if (!a) return b;
  const x1 = Math.min(a.x, b.x);
  const y1 = Math.min(a.y, b.y);
  const x2 = Math.max(a.x + a.w, b.x + b.w);
  const y2 = Math.max(a.y + a.h, b.y + b.h);
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

function readClipboardObj(value: unknown): Obj | null {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.type !== 'string') return null;
  switch (value.type) {
    case 'text':
      if (!hasFiniteNumbers(value, 'x', 'y', 'w') || !isTextContent(value.content)) return null;
      return { id: value.id, type: 'text', x: value.x, y: value.y, w: value.w, content: cloneTextContent(value.content) };
    case 'rect':
      if (!hasFiniteNumbers(value, 'x', 'y', 'w', 'h') || typeof value.stroke !== 'string' || typeof value.fill !== 'string') return null;
      return { id: value.id, type: 'rect', x: value.x, y: value.y, w: value.w, h: value.h, stroke: value.stroke, fill: value.fill };
    case 'ellipse':
      if (!hasFiniteNumbers(value, 'x', 'y', 'w', 'h') || typeof value.stroke !== 'string' || typeof value.fill !== 'string') return null;
      return { id: value.id, type: 'ellipse', x: value.x, y: value.y, w: value.w, h: value.h, stroke: value.stroke, fill: value.fill };
    case 'line':
      if (!hasFiniteNumbers(value, 'x1', 'y1', 'x2', 'y2') || typeof value.stroke !== 'string') return null;
      return { id: value.id, type: 'line', x1: value.x1, y1: value.y1, x2: value.x2, y2: value.y2, stroke: value.stroke };
    case 'arrow':
      if (!hasFiniteNumbers(value, 'x1', 'y1', 'x2', 'y2') || typeof value.stroke !== 'string') return null;
      return { id: value.id, type: 'arrow', x1: value.x1, y1: value.y1, x2: value.x2, y2: value.y2, stroke: value.stroke };
    case 'formula':
      if (!hasFiniteNumbers(value, 'x', 'y', 'w') || typeof value.latex !== 'string') return null;
      return { id: value.id, type: 'formula', x: value.x, y: value.y, w: value.w, latex: value.latex };
    default:
      return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasFiniteNumbers<T extends string>(
  value: Record<string, unknown>,
  ...keys: T[]
): value is Record<T, number> & Record<string, unknown> {
  return keys.every((key) => typeof value[key] === 'number' && Number.isFinite(value[key]));
}
