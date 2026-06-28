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

function text(id: string, content: string): Extract<Obj, { type: 'text' }> {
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

test('addObjects creates and undoes a pasted batch as one command', () => {
  const { store, dispatcher } = createTestStore();

  dispatcher.dispatch({ kind: 'addObjects', objs: [rect('a'), rect('b')] });
  deepEqual(store.getSnapshot().z, ['a', 'b']);
  ok(store.getSnapshot().objects.has('a'));
  ok(store.getSnapshot().objects.has('b'));

  dispatcher.undo();
  deepEqual(store.getSnapshot().z, []);
  equal(store.getSnapshot().objects.has('a'), false);
  equal(store.getSnapshot().objects.has('b'), false);
  store.destroy();
});

test('replaceObjectWithObjects replaces one object with a split batch as one undo step', () => {
  const { store, dispatcher } = createTestStore();

  dispatcher.dispatch({ kind: 'addObject', obj: rect('before') });
  dispatcher.dispatch({ kind: 'addObject', obj: text('source', 'Alpha\nBeta') });
  dispatcher.dispatch({ kind: 'addObject', obj: rect('after') });
  dispatcher.dispatch({
    kind: 'replaceObjectWithObjects',
    id: 'source',
    objs: [
      { id: 'source-a', type: 'text', x: 0, y: 0, w: 160, content: textDocFromString('Alpha') },
      { id: 'source-b', type: 'text', x: 0, y: 36, w: 160, content: textDocFromString('Beta') },
    ],
  });

  deepEqual(store.getSnapshot().z, ['before', 'source-a', 'source-b', 'after']);
  const first = store.getSnapshot().objects.get('source-a');
  const second = store.getSnapshot().objects.get('source-b');
  ok(first && first.type === 'text');
  ok(second && second.type === 'text');
  equal(textContentFromDoc(first.content), 'Alpha');
  equal(textContentFromDoc(second.content), 'Beta');
  equal(store.getSnapshot().objects.has('source'), false);

  dispatcher.undo();
  deepEqual(store.getSnapshot().z, ['before', 'source', 'after']);
  const restored = store.getSnapshot().objects.get('source');
  ok(restored && restored.type === 'text');
  equal(textContentFromDoc(restored.content), 'Alpha\nBeta');
  equal(store.getSnapshot().objects.has('source-a'), false);
  equal(store.getSnapshot().objects.has('source-b'), false);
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

test('arrangeTextBlocks updates text placements and undoes as one command', () => {
  const { store, dispatcher } = createTestStore();
  dispatcher.dispatch({ kind: 'addObject', obj: { ...text('a', 'Alpha'), x: 10, y: 20, w: 160 } });
  dispatcher.dispatch({ kind: 'addObject', obj: { ...text('b', 'Beta'), x: 260, y: 30, w: 180 } });
  dispatcher.dispatch({ kind: 'addObject', obj: rect('shape') });

  dispatcher.dispatch({
    kind: 'arrangeTextBlocks',
    placements: [
      { id: 'a', x: 10, y: 20, w: 240 },
      { id: 'b', x: 10, y: 64, w: 240 },
      { id: 'shape', x: 10, y: 120, w: 240 },
    ],
  });

  const first = store.getSnapshot().objects.get('a');
  const second = store.getSnapshot().objects.get('b');
  const shape = store.getSnapshot().objects.get('shape');
  ok(first && first.type === 'text');
  ok(second && second.type === 'text');
  ok(shape && shape.type === 'rect');
  equal(first.w, 240);
  equal(second.x, 10);
  equal(second.y, 64);
  equal(shape.x, 0);

  dispatcher.undo();
  const firstRestored = store.getSnapshot().objects.get('a');
  const secondRestored = store.getSnapshot().objects.get('b');
  ok(firstRestored && firstRestored.type === 'text');
  ok(secondRestored && secondRestored.type === 'text');
  equal(firstRestored.w, 160);
  equal(secondRestored.x, 260);
  equal(secondRestored.y, 30);
  store.destroy();
});

test('resizeObject resizes rectangles and is undone as one command', () => {
  const { store, dispatcher } = createTestStore();
  dispatcher.dispatch({ kind: 'addObject', obj: rect('box') });
  dispatcher.dispatch({ kind: 'resizeObject', id: 'box', x: 10, y: 12, w: 140, h: 96 });

  const resized = store.getSnapshot().objects.get('box');
  ok(resized && resized.type === 'rect');
  equal(resized.x, 10);
  equal(resized.y, 12);
  equal(resized.w, 140);
  equal(resized.h, 96);

  dispatcher.undo();
  const restored = store.getSnapshot().objects.get('box');
  ok(restored && restored.type === 'rect');
  equal(restored.x, 0);
  equal(restored.y, 0);
  equal(restored.w, 100);
  equal(restored.h, 80);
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

test('text and formula content commands undo independently', () => {
  const { store, dispatcher } = createTestStore();
  dispatcher.dispatch({ kind: 'addObject', obj: text('text', 'old') });
  dispatcher.dispatch({ kind: 'addObject', obj: formula('formula', 'x') });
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
