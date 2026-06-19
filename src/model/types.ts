// Scene-graph data model (v0). Source of truth lives in Yjs; these are the plain
// types used by render/commands/interaction. All positions/sizes are WORLD units.

export type Id = string;

export type Obj =
  | { id: Id; type: 'text'; x: number; y: number; w: number; content: string }
  | { id: Id; type: 'rect'; x: number; y: number; w: number; h: number; stroke: string; fill: string }
  | { id: Id; type: 'ellipse'; x: number; y: number; w: number; h: number; stroke: string; fill: string }
  | { id: Id; type: 'line'; x1: number; y1: number; x2: number; y2: number; stroke: string }
  | { id: Id; type: 'arrow'; x1: number; y1: number; x2: number; y2: number; stroke: string };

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
