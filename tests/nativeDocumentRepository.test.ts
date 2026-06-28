import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { DocumentRepositoryError } from '../src/model/documentRepository';
import {
  ensureToposExtension,
  LEGACY_TESSERA_FILE_EXTENSION,
  NativeDocumentRepository,
  refFromPath,
  TOPOS_FILE_EXTENSION,
  TOPOS_FILE_FILTER,
  type NativeFileBridge,
  type NativeOpenFileOptions,
  type NativeSaveFileOptions,
} from '../src/platform/nativeDocumentRepository';

class FakeNativeFileBridge implements NativeFileBridge {
  readonly files = new Map<string, string>();
  readonly saveOptions: NativeSaveFileOptions[] = [];
  readonly openOptions: NativeOpenFileOptions[] = [];
  savePath: string | null = null;
  openPath: string | null = null;

  async readTextFile(path: string): Promise<string> {
    const contents = this.files.get(path);
    if (contents == null) throw new Error(`missing file: ${path}`);
    return contents;
  }

  async writeTextFile(path: string, contents: string): Promise<void> {
    this.files.set(path, contents);
  }

  async pickSaveFile(options: NativeSaveFileOptions): Promise<string | null> {
    this.saveOptions.push(options);
    return this.savePath;
  }

  async pickOpenFile(options: NativeOpenFileOptions): Promise<string | null> {
    this.openOptions.push(options);
    return this.openPath;
  }
}

test('creates a document through the native save picker and returns a path ref', async () => {
  const bridge = new FakeNativeFileBridge();
  bridge.savePath = '/vault/math-notes.topos';
  const repository = new NativeDocumentRepository(bridge);

  const ref = await repository.create('math-notes', 'contents');

  assert.deepEqual(ref, { id: '/vault/math-notes.topos', name: 'math-notes.topos' });
  assert.equal(bridge.files.get('/vault/math-notes.topos'), 'contents');
  assert.deepEqual(bridge.saveOptions, [
    {
      defaultName: 'math-notes.topos',
      filters: [TOPOS_FILE_FILTER],
    },
  ]);
});

test('write and read use the document ref path directly', async () => {
  const bridge = new FakeNativeFileBridge();
  const repository = new NativeDocumentRepository(bridge);
  const ref = refFromPath('/vault/algebra.topos');

  const savedRef = await repository.write(ref, 'updated');
  const contents = await repository.read(ref);

  assert.deepEqual(savedRef, ref);
  assert.equal(contents, 'updated');
});

test('pickOpenRef returns a path ref or null when the native picker is canceled', async () => {
  const bridge = new FakeNativeFileBridge();
  const repository = new NativeDocumentRepository(bridge);

  assert.equal(await repository.pickOpenRef(), null);
  assert.deepEqual(bridge.openOptions, [{ filters: [TOPOS_FILE_FILTER] }]);

  bridge.openPath = '/vault/geometry.tessera';
  assert.deepEqual(await repository.pickOpenRef(), {
    id: '/vault/geometry.tessera',
    name: 'geometry.tessera',
  });
});

test('canceling saveAs rejects without writing a file', async () => {
  const bridge = new FakeNativeFileBridge();
  const repository = new NativeDocumentRepository(bridge);

  await expectRejects(() => repository.create('cancel-me', 'contents'), DocumentRepositoryError);
  assert.equal(bridge.files.size, 0);
});

test('normalizes document filenames for native save dialogs', () => {
  assert.equal(TOPOS_FILE_EXTENSION, 'topos');
  assert.equal(LEGACY_TESSERA_FILE_EXTENSION, 'tessera');
  assert.equal(ensureToposExtension('Lesson'), 'Lesson.topos');
  assert.equal(ensureToposExtension('Lesson.topos'), 'Lesson.topos');
  assert.equal(ensureToposExtension('Lesson.tessera'), 'Lesson.tessera');
  assert.equal(ensureToposExtension('  '), 'Untitled.topos');
  assert.deepEqual(refFromPath('C:\\vault\\linear.topos'), {
    id: 'C:\\vault\\linear.topos',
    name: 'linear.topos',
  });
});

async function expectRejects(fn: () => Promise<unknown>, expected: new (...args: never[]) => Error): Promise<void> {
  let thrown: unknown;
  try {
    await fn();
  } catch (err) {
    thrown = err;
  }
  assert.ok(thrown instanceof expected);
}
