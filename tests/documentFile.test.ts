import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { CommandDispatcher } from '../src/commands/dispatch';
import {
  documentFileToSnapshot,
  LEGACY_TESSERA_FILE_FORMAT,
  parseToposDocument,
  parseTesseraDocument,
  snapshotToDocumentFile,
  stringifyToposDocument,
  stringifyTesseraDocument,
  TOPOS_FILE_FORMAT,
  TOPOS_FILE_VERSION,
  ToposDocumentFileError,
} from '../src/model/documentFile';
import { ModelStore } from '../src/model/store';
import { textDocFromString } from '../src/model/textContent';
import type { Obj, Snapshot } from '../src/model/types';

const objs: Obj[] = [
  { id: 'text', type: 'text', x: 10, y: 20, w: 240, content: textDocFromString('hello $x^2$') },
  { id: 'formula', type: 'formula', x: 200, y: 40, w: 260, latex: String.raw`\int_0^1 x\,dx` },
  { id: 'rect', type: 'rect', x: -5, y: 15, w: 100, h: 80, stroke: '#111', fill: '#fff' },
  { id: 'ellipse', type: 'ellipse', x: 3, y: 4, w: 30, h: 40, stroke: '#222', fill: '#ddd' },
  { id: 'line', type: 'line', x1: 0, y1: 0, x2: 30, y2: 40, stroke: '#333' },
  { id: 'arrow', type: 'arrow', x1: 5, y1: 6, x2: 70, y2: 80, stroke: '#444' },
];

function snapshot(): Snapshot {
  return {
    objects: new Map(objs.map((obj) => [obj.id, obj])),
    z: objs.map((obj) => obj.id),
  };
}

test('serializes the current Phase 2 scene graph to a versioned Topos document file', () => {
  const file = snapshotToDocumentFile(snapshot());
  assert.equal(file.format, TOPOS_FILE_FORMAT);
  assert.equal(file.version, TOPOS_FILE_VERSION);
  assert.deepEqual(file.z, ['text', 'formula', 'rect', 'ellipse', 'line', 'arrow']);
  assert.deepEqual(file.objects, objs);
});

test('parses a Topos document file back into a snapshot', () => {
  const file = snapshotToDocumentFile(snapshot());
  const parsed = documentFileToSnapshot(file);
  assert.deepEqual(parsed.z, snapshot().z);
  assert.deepEqual([...parsed.objects.values()], objs);
});

test('round-trips through formatted JSON text', () => {
  const text = stringifyToposDocument(snapshot());
  assert.ok(text.endsWith('\n'));
  assert.ok(text.includes(`"format": "${TOPOS_FILE_FORMAT}"`));

  const parsed = parseToposDocument(text);
  assert.deepEqual(parsed.z, snapshot().z);
  assert.deepEqual([...parsed.objects.values()], objs);
});

test('parses legacy Tessera document files for backward compatibility', () => {
  const legacyText = stringifyToposDocument(snapshot()).replace(TOPOS_FILE_FORMAT, LEGACY_TESSERA_FILE_FORMAT);
  const parsed = parseToposDocument(legacyText);
  assert.deepEqual(parsed.z, snapshot().z);
  assert.deepEqual([...parsed.objects.values()], objs);
});

test('keeps legacy Tessera document helpers as aliases', () => {
  const text = stringifyTesseraDocument(snapshot());
  assert.ok(text.includes(`"format": "${TOPOS_FILE_FORMAT}"`));
  const parsed = parseTesseraDocument(text);
  assert.deepEqual(parsed.z, snapshot().z);
});

test('rejects invalid or inconsistent document files', () => {
  expectDocumentFileError(() => documentFileToSnapshot({ format: 'other', version: 1, objects: [], z: [] }));
  expectDocumentFileError(() => documentFileToSnapshot({ format: TOPOS_FILE_FORMAT, version: 99, objects: [], z: [] }));
  expectDocumentFileError(() => documentFileToSnapshot({ format: TOPOS_FILE_FORMAT, version: 1, objects: [objs[0]], z: [] }));
  expectDocumentFileError(() => documentFileToSnapshot({ format: TOPOS_FILE_FORMAT, version: 1, objects: [objs[0]], z: ['missing'] }));
  expectDocumentFileError(() => documentFileToSnapshot({
    format: TOPOS_FILE_FORMAT,
    version: 1,
    objects: [{ id: 'legacy', type: 'text', x: 0, y: 0, w: 100, content: 'legacy string' }],
    z: ['legacy'],
  }));
});

test('replaces a ModelStore scene from a parsed document snapshot', () => {
  const store = new ModelStore({ persist: false, seed: false });
  const dispatcher = new CommandDispatcher(store);
  dispatcher.dispatch({ kind: 'addObject', obj: { id: 'old', type: 'text', x: 0, y: 0, w: 100, content: textDocFromString('old') } });
  assert.equal(dispatcher.canUndo(), true);

  store.replaceSnapshot(parseToposDocument(stringifyToposDocument(snapshot())));

  const current = store.getSnapshot();
  assert.deepEqual(current.z, snapshot().z);
  assert.deepEqual([...current.objects.values()], objs);

  dispatcher.clearHistory();
  assert.equal(dispatcher.canUndo(), false);
  dispatcher.undo();
  assert.deepEqual(store.getSnapshot().z, snapshot().z);
  store.destroy();
});

function expectDocumentFileError(fn: () => void): void {
  let thrown: unknown;
  try {
    fn();
  } catch (err) {
    thrown = err;
  }
  assert.ok(thrown instanceof ToposDocumentFileError);
}
