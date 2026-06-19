import { useSyncExternalStore } from 'react';
import type { ModelStore } from '../model/store';
import type { Snapshot } from '../model/types';

// React binding to the framework-agnostic ModelStore. Re-renders the calling
// component only when the Yjs model changes (never during the pointermove hot path).
export function useSnapshot(store: ModelStore): Snapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
