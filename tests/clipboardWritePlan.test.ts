import { test } from 'node:test';
import { deepEqual, equal, ok } from 'node:assert/strict';
import type { Obj, Snapshot } from '../src/model/types';
import { textDocFromString } from '../src/model/textContent';
import {
  clipboardWritePlan,
  cutCommandFromClipboardWritePlan,
} from '../src/interaction/clipboardWritePlan';
import { parseObjectClipboard } from '../src/interaction/objectClipboard';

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

const snapshot: Snapshot = {
  objects: new Map<string, Obj>([
    [rectObj.id, rectObj],
    [textObj.id, textObj],
    [arrowObj.id, arrowObj],
  ]),
  z: ['rect', 'text', 'arrow'],
};

test('clipboardWritePlan serializes selected objects in z-order', () => {
  const plan = clipboardWritePlan(snapshot, new Set(['arrow', 'rect']));

  ok(plan);
  deepEqual(plan.objectIds, ['rect', 'arrow']);
  deepEqual(
    plan.objects.map((obj) => obj.id),
    ['rect', 'arrow'],
  );
  const parsed = parseObjectClipboard(plan.payload);
  ok(parsed);
  deepEqual(
    parsed.map((obj) => obj.id),
    ['rect', 'arrow'],
  );
});

test('clipboardWritePlan includes plain text and Topos object payloads', () => {
  const plan = clipboardWritePlan(snapshot, new Set(['text', 'rect']));

  ok(plan);
  equal(plan.plainText, '[Topos rect]\nhello $a^2$');
  ok(plan.payload.includes('"version":1'));
});

test('clipboardWritePlan ignores empty or stale selections', () => {
  equal(clipboardWritePlan(snapshot, new Set()), null);
  equal(clipboardWritePlan(snapshot, new Set(['missing'])), null);
});

test('cutCommandFromClipboardWritePlan removes the planned object ids', () => {
  const plan = clipboardWritePlan(snapshot, new Set(['text', 'arrow']));

  ok(plan);
  deepEqual(cutCommandFromClipboardWritePlan(plan), {
    kind: 'removeObjects',
    ids: ['text', 'arrow'],
  });
});
