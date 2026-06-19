import type { Id, Obj, TextContent } from '../model/types';

// The ONLY way to mutate the model. Each command is applied inside a single
// Y.Doc.transaction (see dispatch.ts), which makes one command = one undo step.
export type Command =
  | { kind: 'addObject'; obj: Obj }
  | { kind: 'removeObjects'; ids: Id[] }
  | { kind: 'moveObjects'; ids: Id[]; dx: number; dy: number }
  | { kind: 'updateObject'; id: Id; patch: Partial<Omit<Obj, 'id' | 'type'>> }
  | { kind: 'reorder'; id: Id; toIndex: number }
  // Phase 2 content edits. Dedicated, type-safe commands (rather than the loose
  // updateObject patch) so the content mutation is explicit and one undo step.
  | { kind: 'setObjectContent'; id: Id; content: TextContent }
  | { kind: 'setFormulaLatex'; id: Id; latex: string };
