import { test } from 'node:test';
import { deepEqual, equal, ok } from 'node:assert/strict';
import type { Obj } from '../src/model/types';
import { textContentFromDoc } from '../src/model/textContent';
import { serializeObjectClipboard } from '../src/interaction/objectClipboard';
import { pasteClipboardIntent, pasteCommandPlan } from '../src/interaction/clipboardPastePlan';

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

test('pasteClipboardIntent prefers object payloads over plain text', () => {
  const intent = pasteClipboardIntent(serializeObjectClipboard([rectObj]), 'plain fallback');

  ok(intent);
  equal(intent.kind, 'objects');
  if (intent.kind === 'objects') {
    deepEqual(
      intent.objects.map((obj) => obj.id),
      ['rect'],
    );
  }
});

test('pasteClipboardIntent falls back to plain text when object payload is invalid', () => {
  const intent = pasteClipboardIntent('{', 'pasted text');

  ok(intent);
  deepEqual(intent, { kind: 'text', text: 'pasted text' });
});

test('pasteClipboardIntent ignores empty clipboard data', () => {
  equal(pasteClipboardIntent('', ''), null);
  equal(pasteClipboardIntent('', '   \n\t'), null);
  equal(pasteClipboardIntent(serializeObjectClipboard([]), ''), null);
});

test('pasteCommandPlan creates an addObjects command and selection ids for object paste', () => {
  const intent = pasteClipboardIntent(serializeObjectClipboard([rectObj, arrowObj]), '');
  ok(intent);
  equal(intent.kind, 'objects');

  const plan = pasteCommandPlan(intent, { wx: 100, wy: 200 }, 'text-id-unused', 300);

  ok(plan);
  equal(plan.command.kind, 'addObjects');
  if (plan.command.kind === 'addObjects') {
    equal(plan.command.objs.length, 2);
    deepEqual(plan.selectIds, plan.command.objs.map((obj) => obj.id));
    const pastedRect = plan.command.objs[0];
    const pastedArrow = plan.command.objs[1];
    ok(pastedRect?.type === 'rect');
    ok(pastedArrow?.type === 'arrow');
    equal(pastedRect.x, 120);
    equal(pastedRect.y, 225);
    equal(pastedArrow.x1, 100);
    equal(pastedArrow.y1, 200);
  }
});

test('pasteCommandPlan creates an anchored text addObject command', () => {
  const intent = pasteClipboardIntent('', 'hello $x$');
  ok(intent);
  equal(intent.kind, 'text');

  const plan = pasteCommandPlan(intent, { wx: 12, wy: 34 }, 'text-id', 280);

  ok(plan);
  equal(plan.command.kind, 'addObject');
  if (plan.command.kind === 'addObject') {
    const obj = plan.command.obj;
    ok(obj.type === 'text');
    equal(obj.id, 'text-id');
    equal(obj.x, 12);
    equal(obj.y, 34);
    equal(obj.w, 280);
    equal(textContentFromDoc(obj.content), 'hello $x$');
    deepEqual(plan.selectIds, ['text-id']);
  }
});
