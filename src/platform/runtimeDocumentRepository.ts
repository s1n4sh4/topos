import {
  MemoryDocumentRepository,
  type DocumentRef,
  type DocumentRepository,
} from '../model/documentRepository';
import {
  NativeDocumentRepository,
  type NativeFileBridge,
} from './nativeDocumentRepository';

export const TOPOS_NATIVE_FILE_BRIDGE_KEY = '__TOPOS_NATIVE_FILE_BRIDGE__';
export const TESSERA_NATIVE_FILE_BRIDGE_KEY = '__TESSERA_NATIVE_FILE_BRIDGE__';

export interface RuntimeDocumentRepositoryHost {
  __TOPOS_NATIVE_FILE_BRIDGE__?: unknown;
  __TESSERA_NATIVE_FILE_BRIDGE__?: unknown;
}

export interface OpenableDocumentRepository extends DocumentRepository {
  pickOpenRef(): Promise<DocumentRef | null>;
}

export interface RuntimeDocumentRepository {
  repository: DocumentRepository;
  openableRepository: OpenableDocumentRepository | null;
  mode: 'memory' | 'native';
}

export function createRuntimeDocumentRepository(
  host: RuntimeDocumentRepositoryHost = globalThis as RuntimeDocumentRepositoryHost,
): RuntimeDocumentRepository {
  const bridge = host[TOPOS_NATIVE_FILE_BRIDGE_KEY] ?? host[TESSERA_NATIVE_FILE_BRIDGE_KEY];
  if (bridge == null) {
    return {
      repository: new MemoryDocumentRepository(),
      openableRepository: null,
      mode: 'memory',
    };
  }

  if (!isNativeFileBridge(bridge)) {
    throw new Error('Invalid Topos native file bridge');
  }

  const repository = new NativeDocumentRepository(bridge);
  return {
    repository,
    openableRepository: repository,
    mode: 'native',
  };
}

function isNativeFileBridge(value: unknown): value is NativeFileBridge {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.readTextFile === 'function' &&
    typeof record.writeTextFile === 'function' &&
    typeof record.pickSaveFile === 'function' &&
    typeof record.pickOpenFile === 'function'
  );
}
