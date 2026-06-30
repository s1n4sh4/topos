import {
  type NativeFileBridge,
  type NativeFileFilter,
  type NativeOpenFileOptions,
} from './nativeDocumentRepository';
import {
  TOPOS_NATIVE_FILE_BRIDGE_KEY,
  type RuntimeDocumentRepositoryHost,
} from './runtimeDocumentRepository';

export const TAURI_READ_TEXT_FILE_COMMAND = 'topos_read_text_file';
export const TAURI_WRITE_TEXT_FILE_COMMAND = 'topos_write_text_file';
export const LEGACY_TAURI_READ_TEXT_FILE_COMMAND = 'tessera_read_text_file';
export const LEGACY_TAURI_WRITE_TEXT_FILE_COMMAND = 'tessera_write_text_file';

export interface TauriCommandInvoker {
  invoke<T>(command: string, args: Record<string, unknown>): Promise<T>;
}

export interface TauriSaveDialogOptions {
  defaultPath?: string;
  filters?: NativeFileFilter[];
}

export interface TauriDialogAdapter {
  save(options: TauriSaveDialogOptions): Promise<string | null>;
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
      invokeWithLegacyCommandFallback<string>(
        deps.commands,
        TAURI_READ_TEXT_FILE_COMMAND,
        LEGACY_TAURI_READ_TEXT_FILE_COMMAND,
        { path },
      ),
    writeTextFile: async (path, contents) => {
      await invokeWithLegacyCommandFallback<void>(
        deps.commands,
        TAURI_WRITE_TEXT_FILE_COMMAND,
        LEGACY_TAURI_WRITE_TEXT_FILE_COMMAND,
        { path, contents },
      );
    },
    pickSaveFile: (options) =>
      deps.dialogs.save({ defaultPath: options.defaultName, filters: options.filters }),
    pickOpenFile: async (options) => normalizeOpenPath(await deps.dialogs.open({ ...options, multiple: false })),
  };
}

export function installTauriNativeFileBridge(
  deps: TauriNativeFileBridgeDependencies,
  host: RuntimeDocumentRepositoryHost = globalThis as RuntimeDocumentRepositoryHost,
): NativeFileBridge {
  const bridge = createTauriNativeFileBridge(deps);
  host[TOPOS_NATIVE_FILE_BRIDGE_KEY] = bridge;
  return bridge;
}

async function invokeWithLegacyCommandFallback<T>(
  commands: TauriCommandInvoker,
  primaryCommand: string,
  legacyCommand: string,
  args: Record<string, unknown>,
): Promise<T> {
  try {
    return await commands.invoke<T>(primaryCommand, args);
  } catch (err) {
    if (!isMissingTauriCommandError(err)) throw err;
    return commands.invoke<T>(legacyCommand, args);
  }
}

function isMissingTauriCommandError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /unknown command|command not found|not found/i.test(message);
}

function normalizeOpenPath(path: string | string[] | null): string | null {
  if (Array.isArray(path)) return path[0] ?? null;
  return path;
}
