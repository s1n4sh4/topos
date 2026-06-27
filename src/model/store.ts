import * as Y from 'yjs';
import { IndexeddbPersistence } from 'y-indexeddb';
import type { Id, Obj, Snapshot } from './types';
import { createSeedObjects } from './seed';
import { snapshotToDocumentFile, documentFileToSnapshot } from './documentFile';

/**
 * ModelStore wraps a Yjs doc holding the scene graph:
 *   - objects: Y.Map<Id, Obj>  — the objects themselves
 *   - z:        Y.Array<Id>     — paint order, bottom -> top
 *
 * It is framework-agnostic. React subscribes via useSyncExternalStore (see
 * ui/useSnapshot.ts). The hot path (pointermove) NEVER touches this store, so
 * React only re-renders on real model mutations (commands / undo-redo).
 */
export class ModelStore {
  readonly doc = new Y.Doc();
  readonly objects: Y.Map<Obj> = this.doc.getMap<Obj>('objects');
  readonly z: Y.Array<Id> = this.doc.getArray<Id>('z');

  private readonly listeners = new Set<() => void>();
  private snapshot: Snapshot = { objects: new Map(), z: [] };
  private persistence: IndexeddbPersistence | null = null;
  private seeded = false;

  constructor(options: { persist?: boolean; seed?: boolean; docName?: string } = {}) {
    const { persist = true, seed = true, docName = 'tessera-doc' } = options;
    this.objects.observeDeep(this.onChange);
    this.z.observe(this.onChange);
    this.rebuildSnapshot();

    // Persist to IndexedDB. Seeding waits for the initial sync so we never
    // duplicate seed objects over a reloaded doc.
    if (persist) {
      this.persistence = new IndexeddbPersistence(docName, this.doc);
      this.persistence.once('synced', () => {
        if (seed) this.maybeSeed();
      });
    } else if (seed) {
      this.maybeSeed();
    }
  }

  private onChange = (): void => {
    this.rebuildSnapshot();
    for (const l of this.listeners) l();
  };

  private rebuildSnapshot(): void {
    // Fresh references every change so useSyncExternalStore sees a new snapshot.
    const objects = new Map<Id, Obj>();
    this.objects.forEach((v, k) => objects.set(k, v));
    this.snapshot = { objects, z: this.z.toArray() };
  }

  private maybeSeed(): void {
    if (this.seeded) return;
    this.seeded = true; // set before the transaction to be race-safe
    this.doc.transact(() => {
      // Re-check inside the transaction; a reloaded doc already has objects.
      if (this.z.length > 0 || this.objects.size > 0) return;
      for (const obj of createSeedObjects()) {
        this.objects.set(obj.id, obj);
        this.z.push([obj.id]);
      }
    });
  }

  // --- useSyncExternalStore API ---
  subscribe = (cb: () => void): (() => void) => {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  };

  getSnapshot = (): Snapshot => this.snapshot;

  // Replace the whole scene from a file/import snapshot. This is intentionally
  // not a command-layer mutation: opening a document should not become an undo
  // step. The CommandDispatcher tracks only store.doc.clientID as an origin.
  replaceSnapshot(snapshot: Snapshot): void {
    const normalized = documentFileToSnapshot(snapshotToDocumentFile(snapshot));
    this.seeded = true;
    this.doc.transact(() => {
      const ids: Id[] = [];
      this.objects.forEach((_obj, id) => ids.push(id));
      for (const id of ids) this.objects.delete(id);
      if (this.z.length > 0) this.z.delete(0, this.z.length);

      for (const id of normalized.z) {
        const obj = normalized.objects.get(id);
        if (!obj) continue;
        this.objects.set(id, obj);
      }
      this.z.push(normalized.z);
    }, this);
  }

  destroy(): void {
    this.objects.unobserveDeep(this.onChange);
    this.z.unobserve(this.onChange);
    this.persistence?.destroy();
    this.doc.destroy();
  }
}
