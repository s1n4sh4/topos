import type { Id, Obj } from '../model/types';

// The ONLY way to mutate the model. Each command is applied inside a single
// Y.Doc.transaction (see dispatch.ts), which makes one command = one undo step.
export type Command =
  | { kind: 'addObject'; obj: Obj }
  | { kind: 'removeObjects'; ids: Id[] }
  | { kind: 'moveObjects'; ids: Id[]; dx: number; dy: number }
  | { kind: 'setLineEndpoint'; id: Id; endpoint: 'start' | 'end'; x: number; y: number }
  | { kind: 'updateObject'; id: Id; patch: Partial<Omit<Obj, 'id' | 'type'>> }
  | { kind: 'reorder'; id: Id; toIndex: number };
