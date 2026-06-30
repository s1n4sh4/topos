import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import type {
  NativeFileFilter,
  NativeOpenFileOptions,
} from '../src/platform/nativeDocumentRepository';
import { createRuntimeDocumentRepository } from '../src/platform/runtimeDocumentRepository';
import {
  createTauriNativeFileBridge,
  installTauriNativeFileBridge,
  LEGACY_TAURI_READ_TEXT_FILE_COMMAND,
  LEGACY_TAURI_WRITE_TEXT_FILE_COMMAND,
  TAURI_READ_TEXT_FILE_COMMAND,
  TAURI_WRITE_TEXT_FILE_COMMAND,
  type TauriSaveDialogOptions,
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
  legacyOnly = false;

  async invoke<T>(command: string, args: Record<string, unknown>): Promise<T> {
    this.calls.push({ command, args });
    if (this.legacyOnly && (command === TAURI_READ_TEXT_FILE_COMMAND || command === TAURI_WRITE_TEXT_FILE_COMMAND)) {
      throw new Error(`unknown command: ${command}`);
    }
    const isReadCommand = command === TAURI_READ_TEXT_FILE_COMMAND || command === LEGACY_TAURI_READ_TEXT_FILE_COMMAND;
    return (isReadCommand ? this.readResult : undefined) as T;
  }
}

class FakeTauriDialogs implements TauriDialogAdapter {
  readonly saveCalls: TauriSaveDialogOptions[] = [];
  readonly openCalls: (NativeOpenFileOptions & { multiple: false })[] = [];
  saveResult: string | null = '/vault/saved.topos';
  openResult: string | string[] | null = '/vault/opened.topos';

  async save(options: TauriSaveDialogOptions): Promise<string | null> {
    this.saveCalls.push(options);
    return this.saveResult;
  }

  async open(options: NativeOpenFileOptions & { multiple: false }): Promise<string | string[] | null> {
    this.openCalls.push(options);
    return this.openResult;
  }
}

const filter: NativeFileFilter = { name: 'Topos Document', extensions: ['topos', 'tessera'] };

test('Tauri native file bridge reads and writes through Topos command names', async () => {
  const commands = new FakeTauriCommands();
  const dialogs = new FakeTauriDialogs();
  const bridge = createTauriNativeFileBridge({ commands, dialogs });

  const loaded = await bridge.readTextFile('/vault/a.topos');
  await bridge.writeTextFile('/vault/a.topos', 'updated');

  assert.equal(loaded, 'loaded document');
  assert.deepEqual(commands.calls, [
    { command: TAURI_READ_TEXT_FILE_COMMAND, args: { path: '/vault/a.topos' } },
    { command: TAURI_WRITE_TEXT_FILE_COMMAND, args: { path: '/vault/a.topos', contents: 'updated' } },
  ]);
});

test('Tauri native file bridge falls back to legacy Tessera command aliases', async () => {
  const commands = new FakeTauriCommands();
  commands.legacyOnly = true;
  const dialogs = new FakeTauriDialogs();
  const bridge = createTauriNativeFileBridge({ commands, dialogs });

  const loaded = await bridge.readTextFile('/vault/a.tessera');
  await bridge.writeTextFile('/vault/a.tessera', 'updated');

  assert.equal(loaded, 'loaded document');
  assert.deepEqual(commands.calls, [
    { command: TAURI_READ_TEXT_FILE_COMMAND, args: { path: '/vault/a.tessera' } },
    { command: LEGACY_TAURI_READ_TEXT_FILE_COMMAND, args: { path: '/vault/a.tessera' } },
    { command: TAURI_WRITE_TEXT_FILE_COMMAND, args: { path: '/vault/a.tessera', contents: 'updated' } },
    { command: LEGACY_TAURI_WRITE_TEXT_FILE_COMMAND, args: { path: '/vault/a.tessera', contents: 'updated' } },
  ]);
});

test('Tauri native file bridge maps picker options to Tauri dialog adapters', async () => {
  const commands = new FakeTauriCommands();
  const dialogs = new FakeTauriDialogs();
  const bridge = createTauriNativeFileBridge({ commands, dialogs });

  const savePath = await bridge.pickSaveFile({ defaultName: 'Lesson.topos', filters: [filter] });
  const openPath = await bridge.pickOpenFile({ filters: [filter] });

  assert.equal(savePath, '/vault/saved.topos');
  assert.equal(openPath, '/vault/opened.topos');
  assert.deepEqual(dialogs.saveCalls, [{ defaultPath: 'Lesson.topos', filters: [filter] }]);
  assert.deepEqual(dialogs.openCalls, [{ filters: [filter], multiple: false }]);
});

test('Tauri open dialog array results normalize to one path or null', async () => {
  const commands = new FakeTauriCommands();
  const dialogs = new FakeTauriDialogs();
  const bridge = createTauriNativeFileBridge({ commands, dialogs });

  dialogs.openResult = ['/vault/first.topos', '/vault/second.tessera'];
  assert.equal(await bridge.pickOpenFile({ filters: [filter] }), '/vault/first.topos');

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
  assert.deepEqual(ref, { id: '/vault/saved.topos', name: 'saved.topos' });
  assert.deepEqual(commands.calls, [
    { command: TAURI_WRITE_TEXT_FILE_COMMAND, args: { path: '/vault/saved.topos', contents: 'contents' } },
  ]);
});
