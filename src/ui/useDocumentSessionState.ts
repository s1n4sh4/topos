import { useSyncExternalStore } from 'react';
import type { DocumentSession, DocumentSessionState } from '../model/documentRepository';

export function useDocumentSessionState(session: DocumentSession): DocumentSessionState {
  return useSyncExternalStore(session.subscribe, session.getState, session.getState);
}
