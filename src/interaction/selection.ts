import type { BBox, Id, Snapshot } from '../model/types';
import { isRotatable } from '../model/types';
import { objAABB, objBBox } from '../render/render';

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

// All ids that share an object's group (or just [id] if it is ungrouped).
export function groupMembers(snapshot: Snapshot, id: Id): Id[] {
  const obj = snapshot.objects.get(id);
  if (!obj || !obj.groupId) return [id];
  const g = obj.groupId;
  const members: Id[] = [];
  snapshot.objects.forEach((o, oid) => {
    if (o.groupId === g) members.push(oid);
  });
  return members.length > 0 ? members : [id];
}

// Expand a set of ids to include every member of any group they touch, so a hit
// on one grouped object selects (and later moves) the whole group as a unit.
export function expandGroups(snapshot: Snapshot, ids: Iterable<Id>): Set<Id> {
  const result = new Set<Id>();
  const groups = new Set<Id>();
  for (const id of ids) {
    const obj = snapshot.objects.get(id);
    if (!obj) continue;
    result.add(id);
    if (obj.groupId) groups.add(obj.groupId);
  }
  if (groups.size > 0) {
    snapshot.objects.forEach((o, oid) => {
      if (o.groupId && groups.has(o.groupId)) result.add(oid);
    });
  }
  return result;
}

// Shift-click toggle that treats a whole group atomically: if the hit object is
// already selected, remove its whole group; otherwise add the whole group.
export function toggleGroupSelection(sel: ReadonlySet<Id>, snapshot: Snapshot, id: Id): Set<Id> {
  const members = groupMembers(snapshot, id);
  const next = new Set(sel);
  if (next.has(id)) for (const m of members) next.delete(m);
  else for (const m of members) next.add(m);
  return next;
}

// Topmost object containing the world point (scan z top -> bottom). For rotated
// objects the point is mapped into the object's local frame before the box test.
export function hitTest(snapshot: Snapshot, wx: number, wy: number): Id | null {
  for (let i = snapshot.z.length - 1; i >= 0; i--) {
    const id = snapshot.z[i];
    const obj = snapshot.objects.get(id);
    if (!obj) continue;
    if (pointInObj(snapshot, id, wx, wy)) return id;
  }
  return null;
}

// All objects whose (rotation-aware) AABB intersects the marquee rect.
export function selectByMarquee(snapshot: Snapshot, rect: BBox): Set<Id> {
  const next = new Set<Id>();
  for (const id of snapshot.z) {
    const obj = snapshot.objects.get(id);
    if (!obj) continue;
    if (bboxIntersect(objAABB(obj), rect)) next.add(id);
  }
  return next;
}

// Precise point-in-object: rotate the test point into the object's local frame
// about its center, then test against the unrotated box.
function pointInObj(snapshot: Snapshot, id: Id, wx: number, wy: number): boolean {
  const obj = snapshot.objects.get(id);
  if (!obj) return false;
  const bb = objBBox(obj);
  const rot = isRotatable(obj) ? obj.rotation ?? 0 : 0;
  let px = wx;
  let py = wy;
  if (rot) {
    const cx = bb.x + bb.w / 2;
    const cy = bb.y + bb.h / 2;
    const cos = Math.cos(-rot);
    const sin = Math.sin(-rot);
    const dx = wx - cx;
    const dy = wy - cy;
    px = cx + dx * cos - dy * sin;
    py = cy + dx * sin + dy * cos;
  }
  return pointInBBox(bb, px, py);
}

function pointInBBox(b: BBox, x: number, y: number): boolean {
  return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
}

function bboxIntersect(a: BBox, b: BBox): boolean {
  return !(a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y || b.y + b.h < a.y);
}
