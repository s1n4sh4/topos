import type { Id, Obj, TextContent } from '../model/types';

// The ONLY way to mutate the model. Each command is applied inside a single
// Y.Doc.transaction (see dispatch.ts), which makes one command = one undo step.
export type Command =
  | { kind: 'addObject'; obj: Obj }
  | { kind: 'addObjects'; objs: Obj[] }
  | { kind: 'removeObjects'; ids: Id[] }
  | { kind: 'moveObjects'; ids: Id[]; dx: number; dy: number }
  | { kind: 'setLineEndpoint'; id: Id; endpoint: 'start' | 'end'; x: number; y: number }
  // Move many objects by PER-OBJECT deltas in one transaction (one undo step).
  // Used by auto-organize, where each object shifts by a different amount.
  | { kind: 'moveObjectsBy'; moves: { id: Id; dx: number; dy: number }[] }
  // Geometry resize. Dedicated + type-safe (only x/y/w/h, all optional) so the
  // command is explicit and applies cleanly across object types: text/formula
  // take x/y/w (height is content-driven); rect/ellipse take x/y/w/h. One
  // resize drag dispatches a single resizeObject on pointerup (one undo step).
  | { kind: 'resizeObject'; id: Id; x?: number; y?: number; w?: number; h?: number }
  | { kind: 'updateObject'; id: Id; patch: Partial<Omit<Obj, 'id' | 'type'>> }
  | { kind: 'reorder'; id: Id; toIndex: number }
  // Move a set of objects in the paint order as one block (one undo step):
  // front/back jump to the top/bottom; forward/backward shift by one slot.
  | { kind: 'reorderObjects'; ids: Id[]; placement: 'front' | 'back' | 'forward' | 'backward' }
  // Rotation about the object's center, in radians (box-like objects only).
  | { kind: 'rotateObject'; id: Id; rotation: number }
  // Grouping: assign every id to the same new groupId (selected/moved as a unit),
  // or clear the groupId on every id. Selection expands a hit to the whole group.
  | { kind: 'group'; ids: Id[]; groupId: Id }
  | { kind: 'ungroup'; ids: Id[] }
  // Phase 2 content edits. Dedicated, type-safe commands (rather than the loose
  // updateObject patch) so the content mutation is explicit and one undo step.
  | { kind: 'setObjectContent'; id: Id; content: TextContent }
  | { kind: 'setFormulaLatex'; id: Id; latex: string }
  // Pop one or more slices out of a doc onto the canvas: replace the doc's content
  // (with the slices removed) AND add every extracted object, in ONE transaction
  // (one undo step) so the whole pop "moves out" atomically — including a
  // multi-selection that becomes several notes at once. One entry per disjoint
  // selected range; a single selection is just a one-element array.
  | { kind: 'extractBlock'; docId: Id; content: TextContent; objs: Obj[] };
