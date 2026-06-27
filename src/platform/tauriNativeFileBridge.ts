import {
  type NativeFileBridge,
  type NativeOpenFileOptions,
  type NativeSaveFileOptions,
} from './nativeDocumentRepository';
import {
  TESSERA_NATIVE_FILE_BRIDGE_KEY,
  type RuntimeDocumentRepositoryHost,
} from './runtimeDocumentRepository';

export const TAURI_READ_TEXT_FILE_COMMAND = 'tessera_read_text_file';
export const TAURI_WRITE_TEXT_FILE_COMMAND = 'tessera_write_text_file';

export interface TauriCommandInvoker {
  invoke<T>(command: string, args: Record<string, unknown>): Promise<T>;
}

export interface TauriDialogAdapter {
  save(options: NativeSaveFileOptions): Promise<string | null>;
  open(options: NativeOpenFileOptions & { multiple: false }): Promise<string | string[] | null>;
}

export interface TauriNativeFileBridgeDependencies {
  commands: TauriCommandInvoker;
  dialogs: TauriDialogAdapter;
}

export function createTauriNativeFileBridge(
  deps: TauriNativeFileBridgeDependencies,
): NativeFileBridge {
  return {
    readTextFile: (path) =>
      deps.commands.invoke<string>(TAURI_READ_TEXT_FILE_COMMAND, { path }),
    writeTextFile: async (path, contents) => {
      await deps.commands.invoke<void>(TAURI_WRITE_TEXT_FILE_COMMAND, { path, contents });
    },
    pickSaveFile: (options) => deps.dialogs.save(options),
    pickOpenFile: async (options) => normalizeOpenPath(await deps.dialogs.open({ ...options, multiple: false })),
  };
}

export function installTauriNativeFileBridge(
  deps: TauriNativeFileBridgeDependencies,
  host: RuntimeDocumentRepositoryHost = globalThis as RuntimeDocumentRepositoryHost,
): NativeFileBridge {
  const bridge = createTauriNativeFileBridge(deps);
  host[TESSERA_NATIVE_FILE_BRIDGE_KEY] = bridge;
  return bridge;
}

function normalizeOpenPath(path: string | string[] | null): string | null {
  if (Array.isArray(path)) return path[0] ?? null;
  return path;
}
