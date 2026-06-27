import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { CommandDispatcher } from '../src/commands/dispatch';
import {
  DocumentRepositoryError,
  DocumentSession,
  MemoryDocumentRepository,
  UNTITLED_DOCUMENT_NAME,
} from '../src/model/documentRepository';
import { stringifyTesseraDocument } from '../src/model/documentFile';
import { ModelStore } from '../src/model/store';
import type { Obj, Snapshot } from '../src/model/types';

function createRuntime(): {
  store: ModelStore;
  dispatcher: CommandDispatcher;
  repository: MemoryDocumentRepository;
  session: DocumentSession;
} {
  const store = new ModelStore({ persist: false, seed: false });
  const dispatcher = new CommandDispatcher(store);
  const repository = new MemoryDocumentRepository();
  const session = new DocumentSession(store, dispatcher, repository);
  return { store, dispatcher, repository, session };
}

function rect(id: string, x = 0): Obj {
  return { id, type: 'rect', x, y: 0, w: 100, h: 80, stroke: '#111', fill: '#fff' };
}

function snapshotFor(obj: Obj): Snapshot {
  return { objects: new Map([[obj.id, obj]]), z: [obj.id] };
}

test('starts as an untitled clean document and tracks command dirtiness', () => {
  const { store, dispatcher, session } = createRuntime();
  assert.deepEqual(session.getState(), {
    ref: null,
    displayName: UNTITLED_DOCUMENT_NAME,
    dirty: false,
  });

  dispatcher.dispatch({ kind: 'addObject', obj: rect('a') });
  assert.equal(session.getState().dirty, true);

  store.destroy();
  session.destroy();
});

test('saveAs writes the current snapshot and marks the session clean', async () => {
  const { store, dispatcher, repository, session } = createRuntime();
  dispatcher.dispatch({ kind: 'addObject', obj: rect('a', 10) });

  const ref = await session.saveAs('example.tessera');

  assert.equal(ref.name, 'example.tessera');
  assert.equal(session.getState().ref?.id, ref.id);
  assert.equal(session.getState().dirty, false);
  assert.equal(repository.get(ref), stringifyTesseraDocument(store.getSnapshot()));

  store.destroy();
  session.destroy();
});

test('save updates an existing document reference', async () => {
  const { store, dispatcher, repository, session } = createRuntime();
  dispatcher.dispatch({ kind: 'addObject', obj: rect('a') });
  const ref = await session.saveAs('example.tessera');

  dispatcher.dispatch({ kind: 'moveObjects', ids: ['a'], dx: 15, dy: 0 });
  assert.equal(session.getState().dirty, true);

  const savedRef = await session.save();
  assert.deepEqual(savedRef, ref);
  assert.equal(session.getState().dirty, false);
  assert.equal(repository.get(ref), stringifyTesseraDocument(store.getSnapshot()));

  store.destroy();
  session.destroy();
});

test('open replaces the scene, clears undo history, and starts clean', async () => {
  const { store, dispatcher, repository, session } = createRuntime();
  dispatcher.dispatch({ kind: 'addObject', obj: rect('old') });
  assert.equal(dispatcher.canUndo(), true);

  const ref = await repository.create('loaded.tessera', stringifyTesseraDocument(snapshotFor(rect('loaded', 42))));
  await session.open(ref);

  const current = store.getSnapshot();
  assert.deepEqual(current.z, ['loaded']);
  const loaded = current.objects.get('loaded');
  assert.ok(loaded && loaded.type === 'rect');
  assert.equal(loaded.x, 42);
  assert.equal(session.getState().dirty, false);
  assert.equal(dispatcher.canUndo(), false);

  dispatcher.undo();
  assert.deepEqual(store.getSnapshot().z, ['loaded']);

  store.destroy();
  session.destroy();
});

test('opening invalid contents does not mutate the active document', async () => {
  const { store, dispatcher, repository, session } = createRuntime();
  dispatcher.dispatch({ kind: 'addObject', obj: rect('active') });
  const before = stringifyTesseraDocument(store.getSnapshot());
  const ref = await repository.create('bad.tessera', '{ bad json');

  await expectRejects(() => session.open(ref));

  assert.equal(stringifyTesseraDocument(store.getSnapshot()), before);
  assert.equal(session.getState().dirty, true);

  store.destroy();
  session.destroy();
});

test('save without a document reference requires saveAs', async () => {
  const { store, session } = createRuntime();
  await expectRejects(() => session.save(), DocumentRepositoryError);
  store.destroy();
  session.destroy();
});

async function expectRejects(fn: () => Promise<unknown>, expected?: new (...args: never[]) => Error): Promise<void> {
  let thrown: unknown;
  try {
    await fn();
  } catch (err) {
    thrown = err;
  }
  assert.ok(thrown instanceof Error);
  if (expected) assert.ok(thrown instanceof expected);
}
