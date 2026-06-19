// Scene-graph data model (v0). Source of truth lives in Yjs; these are the plain
// types used by render/commands/interaction. All positions/sizes are WORLD units.

export type Id = string;

// Deterministic TipTap JSON doc, stored as the text object's content. Kept as a
// local structural type (a faithful subset of TipTap's JSONContent) so model/
// stays free of editor dependencies and serializes cleanly to Yjs / disk. The
// render layer narrows it; model/ never imports TipTap.
export interface TextNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: TextNode[];
  text?: string;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
}

export interface TextContent {
  type: 'doc';
  content: TextNode[];
}

export type Obj =
  | { id: Id; type: 'text'; x: number; y: number; w: number; content: TextContent }
  | { id: Id; type: 'rect'; x: number; y: number; w: number; h: number; stroke: string; fill: string }
  | { id: Id; type: 'ellipse'; x: number; y: number; w: number; h: number; stroke: string; fill: string }
  | { id: Id; type: 'line'; x1: number; y1: number; x2: number; y2: number; stroke: string }
  | { id: Id; type: 'arrow'; x1: number; y1: number; x2: number; y2: number; stroke: string }
  | { id: Id; type: 'formula'; x: number; y: number; w: number; latex: string };

export type ObjType = Obj['type'];

// Immutable-ish snapshot handed to render. A fresh Map/array reference is produced
// on every model change so useSyncExternalStore detects the update.
export interface Snapshot {
  objects: Map<Id, Obj>;
  z: Id[]; // paint order, bottom -> top
}

// Axis-aligned bounding box in world units, used by hit-test + marquee.
export interface BBox {
  x: number;
  y: number;
  w: number;
  h: number;
}
