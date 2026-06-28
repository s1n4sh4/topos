import type { CommandDispatcher } from '../commands/dispatch';
import type { ModelStore } from './store';
import type { Snapshot } from './types';
import { DEFAULT_WORKSPACE_MODE, type WorkspaceMode } from './documentMode';
import { parseToposDocument, stringifyToposDocument } from './documentFile';

export const UNTITLED_DOCUMENT_NAME = 'Untitled.topos';

export interface DocumentRef {
  id: string;
  name: string;
}

export interface DocumentRepository {
  read(ref: DocumentRef): Promise<string>;
  write(ref: DocumentRef, contents: string): Promise<DocumentRef>;
  create(name: string, contents: string): Promise<DocumentRef>;
}

export interface DocumentSessionState {
  ref: DocumentRef | null;
  displayName: string;
  dirty: boolean;
  workspaceMode: WorkspaceMode;
}

export class DocumentRepositoryError extends Error {
  override name = 'DocumentRepositoryError';
}

export class MemoryDocumentRepository implements DocumentRepository {
  private readonly docs = new Map<string, { ref: DocumentRef; contents: string }>();
  private nextId = 1;

  async read(ref: DocumentRef): Promise<string> {
    const doc = this.docs.get(ref.id);
    if (!doc) throw repositoryError(`document not found: ${ref.id}`);
    return doc.contents;
  }

  async write(ref: DocumentRef, contents: string): Promise<DocumentRef> {
    const nextRef = { ...ref };
    this.docs.set(nextRef.id, { ref: nextRef, contents });
    return nextRef;
  }

  async create(name: string, contents: string): Promise<DocumentRef> {
    const ref = { id: `memory:${this.nextId++}`, name };
    this.docs.set(ref.id, { ref, contents });
    return ref;
  }

  get(ref: DocumentRef): string | null {
    return this.docs.get(ref.id)?.contents ?? null;
  }
}

export class DocumentSession {
  private readonly listeners = new Set<() => void>();
  private readonly unsubscribeStore: () => void;
  private savedContents: string;
  private destroyed = false;
  private dirtyTrackingReady: boolean;
  private state: DocumentSessionState;

  constructor(
    private readonly store: ModelStore,
    private readonly dispatcher: CommandDispatcher,
    private readonly repository: DocumentRepository,
    initialRef: DocumentRef | null = null,
    initialWorkspaceMode: WorkspaceMode = DEFAULT_WORKSPACE_MODE,
  ) {
    this.savedContents = stringifyToposDocument(store.getSnapshot());
    this.dirtyTrackingReady = store.isReady;
    this.state = {
      ref: initialRef,
      displayName: initialRef?.name ?? UNTITLED_DOCUMENT_NAME,
      dirty: false,
      workspaceMode: initialWorkspaceMode,
    };
    this.unsubscribeStore = store.subscribe(() => this.refreshDirty());
    if (!this.dirtyTrackingReady) {
      void store.ready.then(() => this.markInitialSnapshotClean());
    }
  }

  subscribe = (cb: () => void): (() => void) => {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  };

  getState = (): DocumentSessionState => this.state;

  async open(ref: DocumentRef): Promise<void> {
    const contents = await this.repository.read(ref);
    const snapshot = parseToposDocument(contents);
    this.replaceWithSnapshot(ref, snapshot);
  }

  newUntitled(workspaceMode: WorkspaceMode, snapshot: Snapshot): void {
    this.replaceWithSnapshot(null, snapshot, workspaceMode);
  }

  setWorkspaceMode(workspaceMode: WorkspaceMode): void {
    this.setState({ ...this.state, workspaceMode });
  }

  async save(): Promise<DocumentRef> {
    const ref = this.state.ref;
    if (!ref) throw repositoryError('cannot save an untitled document without saveAs');
    const contents = stringifyToposDocument(this.store.getSnapshot());
    const savedRef = await this.repository.write(ref, contents);
    this.markSaved(savedRef, contents);
    return savedRef;
  }

  async saveAs(name: string): Promise<DocumentRef> {
    const contents = stringifyToposDocument(this.store.getSnapshot());
    const savedRef = await this.repository.create(name, contents);
    this.markSaved(savedRef, contents);
    return savedRef;
  }

  replaceWithSnapshot(
    ref: DocumentRef | null,
    snapshot: Snapshot,
    workspaceMode: WorkspaceMode = this.state.workspaceMode,
  ): void {
    this.store.replaceSnapshot(snapshot);
    this.dispatcher.clearHistory();
    this.dirtyTrackingReady = true;
    this.markSaved(ref, stringifyToposDocument(this.store.getSnapshot()), workspaceMode);
  }

  destroy(): void {
    this.destroyed = true;
    this.unsubscribeStore();
    this.listeners.clear();
  }

  private refreshDirty(): void {
    if (!this.dirtyTrackingReady) return;
    const dirty = stringifyToposDocument(this.store.getSnapshot()) !== this.savedContents;
    if (dirty === this.state.dirty) return;
    this.setState({ ...this.state, dirty });
  }

  private markInitialSnapshotClean(): void {
    if (this.destroyed) return;
    this.savedContents = stringifyToposDocument(this.store.getSnapshot());
    this.dirtyTrackingReady = true;
    this.setState({ ...this.state, dirty: false });
  }

  private markSaved(
    ref: DocumentRef | null,
    contents: string,
    workspaceMode: WorkspaceMode = this.state.workspaceMode,
  ): void {
    this.savedContents = contents;
    this.setState({
      ref,
      displayName: ref?.name ?? UNTITLED_DOCUMENT_NAME,
      dirty: false,
      workspaceMode,
    });
  }

  private setState(state: DocumentSessionState): void {
    if (
      this.state.ref?.id === state.ref?.id &&
      this.state.ref?.name === state.ref?.name &&
      this.state.displayName === state.displayName &&
      this.state.dirty === state.dirty &&
      this.state.workspaceMode === state.workspaceMode
    ) {
      return;
    }
    this.state = state;
    for (const l of this.listeners) l();
  }
}

function repositoryError(message: string): DocumentRepositoryError {
  return new DocumentRepositoryError(message);
}
