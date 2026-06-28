import {
  DocumentRepositoryError,
  type DocumentRef,
  type DocumentRepository,
} from '../model/documentRepository';

export interface NativeFileFilter {
  name: string;
  extensions: string[];
}

export interface NativeSaveFileOptions {
  defaultName: string;
  filters: NativeFileFilter[];
}

export interface NativeOpenFileOptions {
  filters: NativeFileFilter[];
}

export interface NativeFileBridge {
  readTextFile(path: string): Promise<string>;
  writeTextFile(path: string, contents: string): Promise<void>;
  pickSaveFile(options: NativeSaveFileOptions): Promise<string | null>;
  pickOpenFile(options: NativeOpenFileOptions): Promise<string | null>;
}

export const TOPOS_FILE_EXTENSION = 'topos';
export const LEGACY_TESSERA_FILE_EXTENSION = 'tessera';
export const TESSERA_FILE_EXTENSION = LEGACY_TESSERA_FILE_EXTENSION;

export const TOPOS_FILE_FILTER: NativeFileFilter = {
  name: 'Topos Document',
  extensions: [TOPOS_FILE_EXTENSION, LEGACY_TESSERA_FILE_EXTENSION],
};
export const TESSERA_FILE_FILTER = TOPOS_FILE_FILTER;

export class NativeDocumentRepository implements DocumentRepository {
  constructor(private readonly bridge: NativeFileBridge) {}

  async read(ref: DocumentRef): Promise<string> {
    return this.bridge.readTextFile(ref.id);
  }

  async write(ref: DocumentRef, contents: string): Promise<DocumentRef> {
    await this.bridge.writeTextFile(ref.id, contents);
    return refFromPath(ref.id);
  }

  async create(name: string, contents: string): Promise<DocumentRef> {
    const path = await this.bridge.pickSaveFile({
      defaultName: ensureToposExtension(name),
      filters: [TOPOS_FILE_FILTER],
    });
    if (!path) throw repositoryError('save canceled');
    await this.bridge.writeTextFile(path, contents);
    return refFromPath(path);
  }

  async pickOpenRef(): Promise<DocumentRef | null> {
    const path = await this.bridge.pickOpenFile({ filters: [TOPOS_FILE_FILTER] });
    return path ? refFromPath(path) : null;
  }
}

export function refFromPath(path: string): DocumentRef {
  if (path.length === 0) throw repositoryError('document path is empty');
  return {
    id: path,
    name: baseName(path),
  };
}

export function ensureToposExtension(name: string): string {
  const trimmed = name.trim();
  const safeName = trimmed.length > 0 ? trimmed : 'Untitled';
  return hasSupportedDocumentExtension(safeName)
    ? safeName
    : `${safeName}.${TOPOS_FILE_EXTENSION}`;
}

export const ensureTesseraExtension = ensureToposExtension;

function hasSupportedDocumentExtension(name: string): boolean {
  const lower = name.toLowerCase();
  return lower.endsWith(`.${TOPOS_FILE_EXTENSION}`) || lower.endsWith(`.${LEGACY_TESSERA_FILE_EXTENSION}`);
}

function baseName(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

function repositoryError(message: string): DocumentRepositoryError {
  return new DocumentRepositoryError(message);
}
