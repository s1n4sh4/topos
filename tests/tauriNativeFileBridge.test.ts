import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import type {
  NativeFileFilter,
  NativeOpenFileOptions,
  NativeSaveFileOptions,
} from '../src/platform/nativeDocumentRepository';
import { createRuntimeDocumentRepository } from '../src/platform/runtimeDocumentRepository';
import {
  createTauriNativeFileBridge,
  installTauriNativeFileBridge,
  TAURI_READ_TEXT_FILE_COMMAND,
  TAURI_WRITE_TEXT_FILE_COMMAND,
  type TauriCommandInvoker,
  type TauriDialogAdapter,
} from '../src/platform/tauriNativeFileBridge';

interface InvokeCall {
  command: string;
  args: Record<string, unknown>;
}

class FakeTauriCommands implements TauriCommandInvoker {
  readonly calls: InvokeCall[] = [];
  readResult = 'loaded document';

  async invoke<T>(command: string, args: Record<string, unknown>): Promise<T> {
    this.calls.push({ command, args });
    return (command === TAURI_READ_TEXT_FILE_COMMAND ? this.readResult : undefined) as T;
  }
}

class FakeTauriDialogs implements TauriDialogAdapter {
  readonly saveCalls: NativeSaveFileOptions[] = [];
  readonly openCalls: (NativeOpenFileOptions & { multiple: false })[] = [];
  saveResult: string | null = '/vault/saved.tessera';
  openResult: string | string[] | null = '/vault/opened.tessera';

  async save(options: NativeSaveFileOptions): Promise<string | null> {
    this.saveCalls.push(options);
    return this.saveResult;
  }

  async open(options: NativeOpenFileOptions & { multiple: false }): Promise<string | string[] | null> {
    this.openCalls.push(options);
    return this.openResult;
  }
}

const filter: NativeFileFilter = { name: 'Tessera Document', extensions: ['tessera'] };

test('Tauri native file bridge reads and writes through stable command names', async () => {
  const commands = new FakeTauriCommands();
  const dialogs = new FakeTauriDialogs();
  const bridge = createTauriNativeFileBridge({ commands, dialogs });

  const loaded = await bridge.readTextFile('/vault/a.tessera');
  await bridge.writeTextFile('/vault/a.tessera', 'updated');

  assert.equal(loaded, 'loaded document');
  assert.deepEqual(commands.calls, [
    { command: TAURI_READ_TEXT_FILE_COMMAND, args: { path: '/vault/a.tessera' } },
    { command: TAURI_WRITE_TEXT_FILE_COMMAND, args: { path: '/vault/a.tessera', contents: 'updated' } },
  ]);
});

test('Tauri native file bridge passes picker options through dialog adapters', async () => {
  const commands = new FakeTauriCommands();
  const dialogs = new FakeTauriDialogs();
  const bridge = createTauriNativeFileBridge({ commands, dialogs });

  const savePath = await bridge.pickSaveFile({ defaultName: 'Lesson.tessera', filters: [filter] });
  const openPath = await bridge.pickOpenFile({ filters: [filter] });

  assert.equal(savePath, '/vault/saved.tessera');
  assert.equal(openPath, '/vault/opened.tessera');
  assert.deepEqual(dialogs.saveCalls, [{ defaultName: 'Lesson.tessera', filters: [filter] }]);
  assert.deepEqual(dialogs.openCalls, [{ filters: [filter], multiple: false }]);
});

test('Tauri open dialog array results normalize to one path or null', async () => {
  const commands = new FakeTauriCommands();
  const dialogs = new FakeTauriDialogs();
  const bridge = createTauriNativeFileBridge({ commands, dialogs });

  dialogs.openResult = ['/vault/first.tessera', '/vault/second.tessera'];
  assert.equal(await bridge.pickOpenFile({ filters: [filter] }), '/vault/first.tessera');

  dialogs.openResult = [];
  assert.equal(await bridge.pickOpenFile({ filters: [filter] }), null);

  dialogs.openResult = null;
  assert.equal(await bridge.pickOpenFile({ filters: [filter] }), null);
});

test('installTauriNativeFileBridge registers the bridge for runtime repository selection', async () => {
  const commands = new FakeTauriCommands();
  const dialogs = new FakeTauriDialogs();
  const host = {};

  installTauriNativeFileBridge({ commands, dialogs }, host);
  const runtime = createRuntimeDocumentRepository(host);
  const ref = await runtime.repository.create('from-runtime', 'contents');

  assert.equal(runtime.mode, 'native');
  assert.deepEqual(ref, { id: '/vault/saved.tessera', name: 'saved.tessera' });
  assert.deepEqual(commands.calls, [
    { command: TAURI_WRITE_TEXT_FILE_COMMAND, args: { path: '/vault/saved.tessera', contents: 'contents' } },
  ]);
});
