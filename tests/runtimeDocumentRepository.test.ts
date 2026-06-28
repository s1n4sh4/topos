import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import type {
  NativeFileBridge,
  NativeOpenFileOptions,
  NativeSaveFileOptions,
} from '../src/platform/nativeDocumentRepository';
import {
  createRuntimeDocumentRepository,
  TOPOS_NATIVE_FILE_BRIDGE_KEY,
  TESSERA_NATIVE_FILE_BRIDGE_KEY,
  type RuntimeDocumentRepositoryHost,
} from '../src/platform/runtimeDocumentRepository';

class FakeNativeFileBridge implements NativeFileBridge {
  readonly files = new Map<string, string>();
  savePath: string | null = '/vault/runtime.topos';
  openPath: string | null = '/vault/opened.topos';

  async readTextFile(path: string): Promise<string> {
    return this.files.get(path) ?? '';
  }

  async writeTextFile(path: string, contents: string): Promise<void> {
    this.files.set(path, contents);
  }

  async pickSaveFile(_options: NativeSaveFileOptions): Promise<string | null> {
    return this.savePath;
  }

  async pickOpenFile(_options: NativeOpenFileOptions): Promise<string | null> {
    return this.openPath;
  }
}

test('uses an in-memory document repository when no native bridge is present', async () => {
  const runtime = createRuntimeDocumentRepository({});

  const ref = await runtime.repository.create('web.topos', 'contents');
  const contents = await runtime.repository.read(ref);

  assert.equal(runtime.mode, 'memory');
  assert.equal(runtime.openableRepository, null);
  assert.equal(ref.name, 'web.topos');
  assert.equal(contents, 'contents');
});

test('uses the native document repository when a runtime native bridge is present', async () => {
  const bridge = new FakeNativeFileBridge();
  const host: RuntimeDocumentRepositoryHost = {
    [TOPOS_NATIVE_FILE_BRIDGE_KEY]: bridge,
  };

  const runtime = createRuntimeDocumentRepository(host);
  const savedRef = await runtime.repository.create('runtime', 'saved');
  const openRef = await runtime.openableRepository?.pickOpenRef();

  assert.equal(runtime.mode, 'native');
  assert.deepEqual(savedRef, { id: '/vault/runtime.topos', name: 'runtime.topos' });
  assert.equal(bridge.files.get('/vault/runtime.topos'), 'saved');
  assert.deepEqual(openRef, { id: '/vault/opened.topos', name: 'opened.topos' });
});

test('uses the legacy Tessera native bridge key as a fallback', async () => {
  const bridge = new FakeNativeFileBridge();
  const host: RuntimeDocumentRepositoryHost = {
    [TESSERA_NATIVE_FILE_BRIDGE_KEY]: bridge,
  };

  const runtime = createRuntimeDocumentRepository(host);

  assert.equal(runtime.mode, 'native');
});

test('rejects an invalid runtime native bridge instead of silently falling back', () => {
  const host: RuntimeDocumentRepositoryHost = {
    [TOPOS_NATIVE_FILE_BRIDGE_KEY]: { readTextFile: 'not a function' },
  };

  let thrown: unknown;
  try {
    createRuntimeDocumentRepository(host);
  } catch (err) {
    thrown = err;
  }
  assert.ok(thrown instanceof Error);
  assert.ok(/Invalid Topos native file bridge/.test(thrown.message));
});
