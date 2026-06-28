import type { Id, Obj, TextContent } from '../model/types';
import type { TextBlockPlacement } from '../model/arrangeTextBlocks';

// The ONLY way to mutate the model. Each command is applied inside a single
// Y.Doc.transaction (see dispatch.ts), which makes one command = one undo step.
export type Command =
  | { kind: 'addObject'; obj: Obj }
  | { kind: 'addObjects'; objs: Obj[] }
  | { kind: 'removeObjects'; ids: Id[] }
  | { kind: 'replaceObjectWithObjects'; id: Id; objs: Obj[] }
  | { kind: 'moveObjects'; ids: Id[]; dx: number; dy: number }
  | { kind: 'arrangeTextBlocks'; placements: TextBlockPlacement[] }
  | { kind: 'resizeObject'; id: Id; x: number; y: number; w: number; h: number }
  | { kind: 'setLineEndpoint'; id: Id; endpoint: 'start' | 'end'; x: number; y: number }
  | { kind: 'setObjectContent'; id: Id; content: TextContent }
  | { kind: 'setFormulaLatex'; id: Id; latex: string }
  | { kind: 'updateObject'; id: Id; patch: Partial<Omit<Obj, 'id' | 'type'>> }
  | { kind: 'reorder'; id: Id; toIndex: number };
