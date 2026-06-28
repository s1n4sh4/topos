import { test } from 'node:test';
import { deepEqual, equal, ok } from 'node:assert/strict';
import type { Obj, Snapshot } from '../src/model/types';
import { textDocFromString } from '../src/model/textContent';
import {
  LEGACY_OBJECT_CLIPBOARD_MIME,
  OBJECT_CLIPBOARD_MIME,
  cloneObjectsForPasteAt,
  objectClipboardPlainText,
  parseObjectClipboard,
  readObjectClipboardPayload,
  selectedObjectsForClipboard,
  serializeObjectClipboard,
} from '../src/interaction/objectClipboard';

class FakeDataTransfer {
  private readonly data = new Map<string, string>();

  setData(type: string, value: string): void {
    this.data.set(type, value);
  }

  getData(type: string): string {
    return this.data.get(type) ?? '';
  }
}

const textObj = {
  id: 'text',
  type: 'text',
  x: 10,
  y: 20,
  w: 120,
  content: textDocFromString('hello $a^2$'),
} satisfies Obj;

const rectObj = {
  id: 'rect',
  type: 'rect',
  x: 40,
  y: 50,
  w: 30,
  h: 20,
  stroke: '#111',
  fill: '#fff',
} satisfies Obj;

const arrowObj = {
  id: 'arrow',
  type: 'arrow',
  x1: 20,
  y1: 25,
  x2: 60,
  y2: 40,
  stroke: '#f00',
} satisfies Obj;

const formulaObj = {
  id: 'formula',
  type: 'formula',
  x: 5,
  y: 8,
  w: 180,
  latex: '\\int_0^1 x^2 dx',
} satisfies Obj;

test('selectedObjectsForClipboard keeps z-order and clones text content', () => {
  const snapshot: Snapshot = {
    objects: new Map<string, Obj>([
      [rectObj.id, rectObj],
      [textObj.id, textObj],
      [arrowObj.id, arrowObj],
    ]),
    z: ['rect', 'text', 'arrow'],
  };

  const selected = selectedObjectsForClipboard(snapshot, new Set(['text', 'rect']));

  deepEqual(
    selected.map((obj) => obj.id),
    ['rect', 'text'],
  );
  const selectedText = selected[1];
  ok(selectedText?.type === 'text');
  ok(selectedText.content !== textObj.content);
});

test('object clipboard serializes, parses, and rejects malformed payloads', () => {
  const serialized = serializeObjectClipboard([textObj, rectObj, formulaObj]);
  const parsed = parseObjectClipboard(serialized);

  ok(parsed);
  deepEqual(
    parsed.map((obj) => obj.id),
    ['text', 'rect', 'formula'],
  );
  ok(parsed[0]?.type === 'text');
  ok(parsed[0].content !== textObj.content);
  equal(parseObjectClipboard(''), null);
  equal(parseObjectClipboard('{'), null);
  equal(parseObjectClipboard(JSON.stringify({ version: 2, objects: [rectObj] })), null);
  equal(parseObjectClipboard(JSON.stringify({ version: 1, objects: [{ ...rectObj, x: Number.NaN }] })), null);
});

test('readObjectClipboardPayload prefers Topos MIME and falls back to legacy MIME', () => {
  const preferred = new FakeDataTransfer();
  preferred.setData(OBJECT_CLIPBOARD_MIME, 'topos');
  preferred.setData(LEGACY_OBJECT_CLIPBOARD_MIME, 'legacy');
  equal(readObjectClipboardPayload(preferred as unknown as DataTransfer), 'topos');

  const fallback = new FakeDataTransfer();
  fallback.setData(LEGACY_OBJECT_CLIPBOARD_MIME, 'legacy');
  equal(readObjectClipboardPayload(fallback as unknown as DataTransfer), 'legacy');
  equal(readObjectClipboardPayload(null), '');
});

test('cloneObjectsForPasteAt preserves relative geometry with new ids', () => {
  const pasted = cloneObjectsForPasteAt([rectObj, arrowObj], { wx: 100, wy: 200 });

  equal(pasted.length, 2);
  const pastedRect = pasted[0];
  const pastedArrow = pasted[1];
  ok(pastedRect?.type === 'rect');
  ok(pastedArrow?.type === 'arrow');
  ok(pastedRect.id !== rectObj.id);
  ok(pastedArrow.id !== arrowObj.id);
  ok(pastedRect.id !== pastedArrow.id);
  equal(pastedRect.x, 120);
  equal(pastedRect.y, 225);
  equal(pastedArrow.x1, 100);
  equal(pastedArrow.y1, 200);
  equal(pastedArrow.x2, 140);
  equal(pastedArrow.y2, 215);
});

test('objectClipboardPlainText preserves text formulas and shape fallbacks', () => {
  equal(objectClipboardPlainText([textObj]), 'hello $a^2$');
  equal(objectClipboardPlainText([formulaObj]), '$$\\int_0^1 x^2 dx$$');
  equal(objectClipboardPlainText([rectObj, arrowObj]), '[Topos rect]\n[Topos arrow]');
});
