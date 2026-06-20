import { test } from 'node:test';
import { deepEqual, equal, ok } from 'node:assert/strict';
import { CommandDispatcher } from '../src/commands/dispatch';
import { ModelStore } from '../src/model/store';
import type { Obj } from '../src/model/types';

function createTestStore(): { store: ModelStore; dispatcher: CommandDispatcher } {
  const store = new ModelStore({ persist: false, seed: false });
  return { store, dispatcher: new CommandDispatcher(store) };
}

function rect(id: string): Obj {
  return { id, type: 'rect', x: 0, y: 0, w: 100, h: 80, stroke: '#111', fill: '#fff' };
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
