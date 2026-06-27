import { test } from 'node:test';
import { deepEqual, equal, ok } from 'node:assert/strict';
import { CommandDispatcher } from '../src/commands/dispatch';
import { ModelStore } from '../src/model/store';
import type { Obj } from '../src/model/types';
import { textContentFromDoc, textDocFromString } from '../src/model/textContent';

function createTestStore(): { store: ModelStore; dispatcher: CommandDispatcher } {
  const store = new ModelStore({ persist: false, seed: false });
  return { store, dispatcher: new CommandDispatcher(store) };
}

function rect(id: string): Obj {
  return { id, type: 'rect', x: 0, y: 0, w: 100, h: 80, stroke: '#111', fill: '#fff' };
}

function text(id: string, content: string): Obj {
  return { id, type: 'text', x: 0, y: 0, w: 160, content: textDocFromString(content) };
}

function formula(id: string, latex: string): Obj {
  return { id, type: 'formula', x: 0, y: 0, w: 160, latex };
}

test('back-to-back commands undo one command at a time', () => {
  const { store, dispatcher } = createTestStore();

  dispatcher.dispatch({ kind: 'addObject', obj: rect('a') });
  dispatcher.dispatch({ kind: 'addObject', obj: rect('b') });
  deepEqual(store.getSnapshot().z, ['a', 'b']);

  dispatcher.undo();
  deepEqual(store.getSnapshot().z, ['a']);

  dispatcher.undo();
  deepEqual(store.getSnapshot().z, []);
  store.destroy();
});

test('moveObjects is applied and undone as one command', () => {
  const { store, dispatcher } = createTestStore();
  dispatcher.dispatch({ kind: 'addObject', obj: rect('a') });
  dispatcher.dispatch({ kind: 'moveObjects', ids: ['a'], dx: 15, dy: -5 });

  const moved = store.getSnapshot().objects.get('a');
  ok(moved && moved.type === 'rect');
  equal(moved.x, 15);
  equal(moved.y, -5);

  dispatcher.undo();
  const restored = store.getSnapshot().objects.get('a');
  ok(restored && restored.type === 'rect');
  equal(restored.x, 0);
  equal(restored.y, 0);
  store.destroy();
});

test('extractBlock updates doc content and adds the popped-out object in one step', () => {
  const { store, dispatcher } = createTestStore();
  dispatcher.dispatch({ kind: 'addObject', obj: text('doc', 'one\ntwo') });

  const newContent = textDocFromString('one');
  const popped = text('note', 'two');
  dispatcher.dispatch({ kind: 'extractBlock', docId: 'doc', content: newContent, objs: [popped] });

  const snap = store.getSnapshot();
  const docObj = snap.objects.get('doc');
  ok(docObj && docObj.type === 'text');
  equal(textContentFromDoc(docObj.content), 'one'); // block removed from the doc
  ok(snap.objects.has('note')); // extracted object added
  deepEqual(snap.z, ['doc', 'note']);

  // One undo reverts BOTH the content change and the added object.
  dispatcher.undo();
  const after = store.getSnapshot();
  ok(!after.objects.has('note'));
  const docBack = after.objects.get('doc');
  ok(docBack && docBack.type === 'text');
  equal(textContentFromDoc(docBack.content), 'one\ntwo');
  deepEqual(after.z, ['doc']);
  store.destroy();
});

test('extractBlock adds every popped-out note from a multi-selection in one step', () => {
  const { store, dispatcher } = createTestStore();
  dispatcher.dispatch({ kind: 'addObject', obj: text('doc', 'a\nb\nc') });

  const content = textDocFromString('a'); // both 'b' and 'c' slices removed
  const notes = [text('n1', 'b'), text('n2', 'c')];
  dispatcher.dispatch({ kind: 'extractBlock', docId: 'doc', content, objs: notes });

  const snap = store.getSnapshot();
  ok(snap.objects.has('n1'));
  ok(snap.objects.has('n2'));
  // Both notes appended after the doc in array (paint) order.
  deepEqual(snap.z, ['doc', 'n1', 'n2']);

  // One undo reverts the doc edit AND removes both notes together.
  dispatcher.undo();
  const after = store.getSnapshot();
  ok(!after.objects.has('n1'));
  ok(!after.objects.has('n2'));
  deepEqual(after.z, ['doc']);
  store.destroy();
});

test('moveObjects moves arrows by both endpoints', () => {
  const { store, dispatcher } = createTestStore();
  dispatcher.dispatch({
    kind: 'addObject',
    obj: { id: 'arrow', type: 'arrow', x1: 10, y1: 20, x2: 30, y2: 40, stroke: '#f00' },
  });
  dispatcher.dispatch({ kind: 'moveObjects', ids: ['arrow'], dx: 5, dy: -10 });

  const moved = store.getSnapshot().objects.get('arrow');
  ok(moved && moved.type === 'arrow');
  equal(moved.x1, 15);
  equal(moved.y1, 10);
  equal(moved.x2, 35);
  equal(moved.y2, 30);
  store.destroy();
});

test('addObjects is undone as one command', () => {
  const { store, dispatcher } = createTestStore();

  dispatcher.dispatch({ kind: 'addObjects', objs: [rect('a'), rect('b')] });
  deepEqual(store.getSnapshot().z, ['a', 'b']);

  dispatcher.undo();
  deepEqual(store.getSnapshot().z, []);
  equal(store.getSnapshot().objects.size, 0);

  dispatcher.redo();
  deepEqual(store.getSnapshot().z, ['a', 'b']);
  equal(store.getSnapshot().objects.size, 2);
  store.destroy();
});

test('setLineEndpoint is undone separately from object creation', () => {
  const { store, dispatcher } = createTestStore();
  dispatcher.dispatch({
    kind: 'addObject',
    obj: { id: 'line', type: 'line', x1: 10, y1: 20, x2: 30, y2: 40, stroke: '#111' },
  });
  dispatcher.dispatch({ kind: 'setLineEndpoint', id: 'line', endpoint: 'end', x: 80, y: 90 });

  const edited = store.getSnapshot().objects.get('line');
  ok(edited && edited.type === 'line');
  equal(edited.x1, 10);
  equal(edited.y1, 20);
  equal(edited.x2, 80);
  equal(edited.y2, 90);

  dispatcher.undo();
  const endpointRestored = store.getSnapshot().objects.get('line');
  ok(endpointRestored && endpointRestored.type === 'line');
  equal(endpointRestored.x1, 10);
  equal(endpointRestored.y1, 20);
  equal(endpointRestored.x2, 30);
  equal(endpointRestored.y2, 40);

  dispatcher.undo();
  equal(store.getSnapshot().objects.has('line'), false);
  deepEqual(store.getSnapshot().z, []);
  store.destroy();
});

test('moveObjectsBy applies per-object deltas and is undone as one command', () => {
  const { store, dispatcher } = createTestStore();
  dispatcher.dispatch({ kind: 'addObjects', objs: [rect('a'), rect('b')] });
  dispatcher.dispatch({
    kind: 'moveObjectsBy',
    moves: [
      { id: 'a', dx: 10, dy: 20 },
      { id: 'b', dx: -5, dy: 15 },
    ],
  });

  const a = store.getSnapshot().objects.get('a');
  const b = store.getSnapshot().objects.get('b');
  ok(a && a.type === 'rect');
  ok(b && b.type === 'rect');
  equal(a.x, 10);
  equal(a.y, 20);
  equal(b.x, -5);
  equal(b.y, 15);

  dispatcher.undo();
  const restoredA = store.getSnapshot().objects.get('a');
  const restoredB = store.getSnapshot().objects.get('b');
  ok(restoredA && restoredA.type === 'rect');
  ok(restoredB && restoredB.type === 'rect');
  equal(restoredA.x, 0);
  equal(restoredA.y, 0);
  equal(restoredB.x, 0);
  equal(restoredB.y, 0);
  store.destroy();
});

test('resizeObject and rotateObject undo independently', () => {
  const { store, dispatcher } = createTestStore();
  dispatcher.dispatch({ kind: 'addObject', obj: rect('a') });
  dispatcher.dispatch({ kind: 'resizeObject', id: 'a', x: 5, y: 7, w: 140, h: 90 });
  dispatcher.dispatch({ kind: 'rotateObject', id: 'a', rotation: Math.PI / 6 });

  const rotated = store.getSnapshot().objects.get('a');
  ok(rotated && rotated.type === 'rect');
  equal(rotated.x, 5);
  equal(rotated.y, 7);
  equal(rotated.w, 140);
  equal(rotated.h, 90);
  equal(rotated.rotation, Math.PI / 6);

  dispatcher.undo();
  const unrotated = store.getSnapshot().objects.get('a');
  ok(unrotated && unrotated.type === 'rect');
  equal(unrotated.rotation, undefined);
  equal(unrotated.w, 140);
  equal(unrotated.h, 90);

  dispatcher.undo();
  const restored = store.getSnapshot().objects.get('a');
  ok(restored && restored.type === 'rect');
  equal(restored.x, 0);
  equal(restored.y, 0);
  equal(restored.w, 100);
  equal(restored.h, 80);
  store.destroy();
});

test('reorderObjects moves selected ids as a stable block', () => {
  const { store, dispatcher } = createTestStore();
  dispatcher.dispatch({ kind: 'addObjects', objs: [rect('a'), rect('b'), rect('c'), rect('d')] });
  dispatcher.dispatch({ kind: 'reorderObjects', ids: ['b', 'c'], placement: 'front' });

  deepEqual(store.getSnapshot().z, ['a', 'd', 'b', 'c']);

  dispatcher.undo();
  deepEqual(store.getSnapshot().z, ['a', 'b', 'c', 'd']);
  store.destroy();
});

test('group and ungroup are undoable commands', () => {
  const { store, dispatcher } = createTestStore();
  dispatcher.dispatch({ kind: 'addObjects', objs: [rect('a'), rect('b')] });
  dispatcher.dispatch({ kind: 'group', ids: ['a', 'b'], groupId: 'group-1' });

  const groupedA = store.getSnapshot().objects.get('a');
  const groupedB = store.getSnapshot().objects.get('b');
  ok(groupedA && groupedA.type === 'rect');
  ok(groupedB && groupedB.type === 'rect');
  equal(groupedA.groupId, 'group-1');
  equal(groupedB.groupId, 'group-1');

  dispatcher.dispatch({ kind: 'ungroup', ids: ['a', 'b'] });
  const ungroupedA = store.getSnapshot().objects.get('a');
  const ungroupedB = store.getSnapshot().objects.get('b');
  ok(ungroupedA && ungroupedA.type === 'rect');
  ok(ungroupedB && ungroupedB.type === 'rect');
  equal(ungroupedA.groupId, undefined);
  equal(ungroupedB.groupId, undefined);

  dispatcher.undo();
  const regroupedA = store.getSnapshot().objects.get('a');
  const regroupedB = store.getSnapshot().objects.get('b');
  ok(regroupedA && regroupedA.type === 'rect');
  ok(regroupedB && regroupedB.type === 'rect');
  equal(regroupedA.groupId, 'group-1');
  equal(regroupedB.groupId, 'group-1');

  dispatcher.undo();
  const restoredA = store.getSnapshot().objects.get('a');
  const restoredB = store.getSnapshot().objects.get('b');
  ok(restoredA && restoredA.type === 'rect');
  ok(restoredB && restoredB.type === 'rect');
  equal(restoredA.groupId, undefined);
  equal(restoredB.groupId, undefined);
  store.destroy();
});

test('text and formula content commands undo independently', () => {
  const { store, dispatcher } = createTestStore();
  dispatcher.dispatch({ kind: 'addObjects', objs: [text('text', 'old'), formula('formula', 'x')] });
  dispatcher.dispatch({ kind: 'setObjectContent', id: 'text', content: textDocFromString('new') });
  dispatcher.dispatch({ kind: 'setFormulaLatex', id: 'formula', latex: 'y^2' });

  const editedText = store.getSnapshot().objects.get('text');
  const editedFormula = store.getSnapshot().objects.get('formula');
  ok(editedText && editedText.type === 'text');
  ok(editedFormula && editedFormula.type === 'formula');
  equal(textContentFromDoc(editedText.content), 'new');
  equal(editedFormula.latex, 'y^2');

  dispatcher.undo();
  const formulaRestored = store.getSnapshot().objects.get('formula');
  const textStillEdited = store.getSnapshot().objects.get('text');
  ok(formulaRestored && formulaRestored.type === 'formula');
  ok(textStillEdited && textStillEdited.type === 'text');
  equal(formulaRestored.latex, 'x');
  equal(textContentFromDoc(textStillEdited.content), 'new');

  dispatcher.undo();
  const textRestored = store.getSnapshot().objects.get('text');
  ok(textRestored && textRestored.type === 'text');
  equal(textContentFromDoc(textRestored.content), 'old');
  store.destroy();
});
