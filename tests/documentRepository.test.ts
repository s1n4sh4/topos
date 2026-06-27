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
import { textDocFromString } from '../src/model/textContent';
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

function text(id: string, value: string): Obj {
  return { id, type: 'text', x: 10, y: 20, w: 240, content: textDocFromString(value) };
}

function formula(id: string): Obj {
  return { id, type: 'formula', x: 300, y: 50, w: 260, latex: 'x^2+1' };
}

function snapshotFor(...objs: Obj[]): Snapshot {
  return { objects: new Map(objs.map((obj) => [obj.id, obj])), z: objs.map((obj) => obj.id) };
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

test('treats a seeded store as the clean initial document', () => {
  const store = new ModelStore({ persist: false, seed: true });
  const dispatcher = new CommandDispatcher(store);
  const repository = new MemoryDocumentRepository();
  const session = new DocumentSession(store, dispatcher, repository);
  assert.ok(store.getSnapshot().z.length > 0);
  assert.equal(session.getState().dirty, false);

  dispatcher.dispatch({ kind: 'addObject', obj: rect('after-seed') });
  assert.equal(session.getState().dirty, true);

  store.destroy();
  session.destroy();
});

test('notifies subscribers when document session state changes', async () => {
  const { store, dispatcher, session } = createRuntime();
  let notifications = 0;
  const unsubscribe = session.subscribe(() => {
    notifications += 1;
  });

  dispatcher.dispatch({ kind: 'addObject', obj: rect('a') });
  assert.equal(session.getState().dirty, true);
  assert.equal(notifications, 1);

  await session.saveAs('example.tessera');
  assert.equal(session.getState().dirty, false);
  assert.equal(notifications, 2);

  unsubscribe();
  dispatcher.dispatch({ kind: 'moveObjects', ids: ['a'], dx: 10, dy: 0 });
  assert.equal(session.getState().dirty, true);
  assert.equal(notifications, 2);

  store.destroy();
  session.destroy();
});

test('saveAs writes the current Phase 2 snapshot and marks the session clean', async () => {
  const { store, dispatcher, repository, session } = createRuntime();
  dispatcher.dispatch({ kind: 'addObjects', objs: [text('text', 'Saved $a^2$'), formula('formula')] });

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

  const ref = await repository.create(
    'loaded.tessera',
    stringifyTesseraDocument(snapshotFor(text('loaded-text', 'Loaded $x$'), formula('loaded-formula'))),
  );
  await session.open(ref);

  const current = store.getSnapshot();
  assert.deepEqual(current.z, ['loaded-text', 'loaded-formula']);
  const loadedText = current.objects.get('loaded-text');
  const loadedFormula = current.objects.get('loaded-formula');
  assert.ok(loadedText && loadedText.type === 'text');
  assert.ok(loadedFormula && loadedFormula.type === 'formula');
  assert.equal(loadedFormula.latex, 'x^2+1');
  assert.equal(session.getState().dirty, false);
  assert.equal(dispatcher.canUndo(), false);

  dispatcher.undo();
  assert.deepEqual(store.getSnapshot().z, ['loaded-text', 'loaded-formula']);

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
