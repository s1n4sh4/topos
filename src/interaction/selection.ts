import type { BBox, Id, Snapshot } from '../model/types';
import { objBBox } from './objectBounds';

// Selection helpers. Selection is UI state (a Set<Id>), kept outside Yjs.

export function toggleSelection(sel: ReadonlySet<Id>, id: Id): Set<Id> {
  const next = new Set(sel);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

export function selectOne(id: Id): Set<Id> {
  return new Set([id]);
}

export function sameSelection(a: ReadonlySet<Id>, b: ReadonlySet<Id>): boolean {
  if (a.size !== b.size) return false;
  for (const id of a) if (!b.has(id)) return false;
  return true;
}

// Topmost object whose bbox contains the world point (scan z top -> bottom).
export function hitTest(snapshot: Snapshot, wx: number, wy: number): Id | null {
  for (let i = snapshot.z.length - 1; i >= 0; i--) {
    const id = snapshot.z[i];
    const obj = snapshot.objects.get(id);
    if (!obj) continue;
    if (pointInBBox(objBBox(obj), wx, wy)) return id;
  }
  return null;
}

// All objects whose bbox intersects the marquee rect (world coords).
export function selectByMarquee(snapshot: Snapshot, rect: BBox): Set<Id> {
  const next = new Set<Id>();
  for (const id of snapshot.z) {
    const obj = snapshot.objects.get(id);
    if (!obj) continue;
    if (bboxIntersect(objBBox(obj), rect)) next.add(id);
  }
  return next;
}

function pointInBBox(b: BBox, x: number, y: number): boolean {
  return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
}

function bboxIntersect(a: BBox, b: BBox): boolean {
  return !(a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y || b.y + b.h < a.y);
}
