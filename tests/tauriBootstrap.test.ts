import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import type {
  NativeOpenFileOptions,
} from '../src/platform/nativeDocumentRepository';
import {
  createRuntimeDocumentRepository,
  TOPOS_NATIVE_FILE_BRIDGE_KEY,
  type RuntimeDocumentRepositoryHost,
} from '../src/platform/runtimeDocumentRepository';
import { bootstrapToposTauriApp } from '../src/platform/tauriBootstrap';
import {
  TAURI_READ_TEXT_FILE_COMMAND,
  TAURI_WRITE_TEXT_FILE_COMMAND,
  type TauriCommandInvoker,
  type TauriDialogAdapter,
  type TauriSaveDialogOptions,
} from '../src/platform/tauriNativeFileBridge';

interface InvokeCall {
  command: string;
  args: Record<string, unknown>;
}

class FakeCommands implements TauriCommandInvoker {
  readonly calls: InvokeCall[] = [];

  async invoke<T>(command: string, args: Record<string, unknown>): Promise<T> {
    this.calls.push({ command, args });
    return (command === TAURI_READ_TEXT_FILE_COMMAND ? 'loaded' : undefined) as T;
  }
}

class FakeDialogs implements TauriDialogAdapter {
  async save(_options: TauriSaveDialogOptions): Promise<string | null> {
    return '/vault/bootstrap-save.topos';
  }

  async open(_options: NativeOpenFileOptions & { multiple: false }): Promise<string | string[] | null> {
    return '/vault/bootstrap-open.topos';
  }
}

test('bootstrapToposTauriApp installs the native bridge before mounting', async () => {
  const commands = new FakeCommands();
  const dialogs = new FakeDialogs();
  const host: RuntimeDocumentRepositoryHost = {};
  const root = { id: 'root' } as HTMLElement;
  const observedModes: string[] = [];

  const result = bootstrapToposTauriApp({
    deps: { commands, dialogs },
    host,
    root,
    mount(actualRoot) {
      observedModes.push(createRuntimeDocumentRepository(host).mode);
      assert.equal(actualRoot, root);
      return 'mounted';
    },
  });

  assert.equal(result.mounted, 'mounted');
  assert.equal(observedModes.join(','), 'native');
  assert.equal(typeof host[TOPOS_NATIVE_FILE_BRIDGE_KEY], 'object');

  assert.equal(await result.bridge.readTextFile('/vault/bootstrap-open.topos'), 'loaded');
  await result.bridge.writeTextFile('/vault/bootstrap-save.topos', 'contents');
  assert.deepEqual(commands.calls, [
    { command: TAURI_READ_TEXT_FILE_COMMAND, args: { path: '/vault/bootstrap-open.topos' } },
    {
      command: TAURI_WRITE_TEXT_FILE_COMMAND,
      args: { path: '/vault/bootstrap-save.topos', contents: 'contents' },
    },
  ]);
});

test('bootstrapToposTauriApp returns the native repository mode during a real runtime lookup', async () => {
  const commands = new FakeCommands();
  const dialogs = new FakeDialogs();
  const host: RuntimeDocumentRepositoryHost = {};

  bootstrapToposTauriApp({
    deps: { commands, dialogs },
    host,
    mount() {
      return undefined;
    },
  });

  const runtime = createRuntimeDocumentRepository(host);
  const ref = await runtime.repository.create('bootstrap', 'payload');

  assert.equal(runtime.mode, 'native');
  assert.deepEqual(ref, {
    id: '/vault/bootstrap-save.topos',
    name: 'bootstrap-save.topos',
  });
  assert.deepEqual(commands.calls, [
    {
      command: TAURI_WRITE_TEXT_FILE_COMMAND,
      args: { path: '/vault/bootstrap-save.topos', contents: 'payload' },
    },
  ]);
});
