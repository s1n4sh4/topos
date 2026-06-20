import type { BBox, Id, Obj, Snapshot } from '../model/types';
import { objAABB } from '../render/render';

// Auto-organize: arrange objects into a tidy grid. Pure geometry → returns the
// per-object deltas to dispatch as one moveObjectsBy command (one undo step).
// Nothing here mutates the model.

const GAP = 40; // world px between grid cells

export interface OrganizeMove {
  id: Id;
  dx: number;
  dy: number;
}

// A layout unit: either one ungrouped object, or a whole group moved together
// (so grouping survives the tidy). `ids` all shift by the same delta; the bbox is
// the union of the unit's members (rotation-aware AABBs).
interface Unit {
  ids: Id[];
  box: BBox;
}

// Object types that get a grid cell. Lines/arrows are anchored by their endpoints
// (gridding them is meaningless), so ungrouped ones are left in place; grouped
// ones still ride along with their group.
function isOrganizable(obj: Obj): boolean {
  return (
    obj.type === 'text' || obj.type === 'rect' || obj.type === 'ellipse' || obj.type === 'formula'
  );
}

function union(a: BBox, b: BBox): BBox {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  const r = Math.max(a.x + a.w, b.x + b.w);
  const bm = Math.max(a.y + a.h, b.y + b.h);
  return { x, y, w: r - x, h: bm - y };
}

// Build the layout units from a scope of object ids (or all objects when scope is
// undefined). Grouped objects collapse into one unit keyed by groupId.
function buildUnits(snapshot: Snapshot, scope: ReadonlySet<Id> | undefined): Unit[] {
  const groups = new Map<Id, Unit>();
  const units: Unit[] = [];
  snapshot.objects.forEach((obj, id) => {
    if (scope && !scope.has(id)) return;
    const box = objAABB(obj);
    if (obj.groupId) {
      const existing = groups.get(obj.groupId);
      if (existing) {
        existing.ids.push(id);
        existing.box = union(existing.box, box);
      } else {
        const unit: Unit = { ids: [id], box };
        groups.set(obj.groupId, unit);
        units.push(unit);
      }
      return;
    }
    if (!isOrganizable(obj)) return; // skip stray lines/arrows
    units.push({ ids: [id], box });
  });
  return units;
}

// Compute the deltas that arrange `units` into a near-square grid, top-left
// aligned per column/row with a fixed gap. The grid's top-left is pinned to the
// current top-left of all units so the result lands where the content already is.
export function computeOrganize(
  snapshot: Snapshot,
  scope?: ReadonlySet<Id>,
): OrganizeMove[] {
  const units = buildUnits(snapshot, scope);
  if (units.length < 2) return [];

  // Reading order (top-to-bottom, then left-to-right) so the arrangement roughly
  // preserves what the user had.
  units.sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);

  const cols = Math.ceil(Math.sqrt(units.length));
  const rows = Math.ceil(units.length / cols);

  // Per-column max width and per-row max height, so varying sizes still align.
  const colW = new Array<number>(cols).fill(0);
  const rowH = new Array<number>(rows).fill(0);
  units.forEach((u, i) => {
    const c = i % cols;
    const r = Math.floor(i / cols);
    colW[c] = Math.max(colW[c], u.box.w);
    rowH[r] = Math.max(rowH[r], u.box.h);
  });

  // Cumulative cell offsets.
  const colX = new Array<number>(cols).fill(0);
  for (let c = 1; c < cols; c++) colX[c] = colX[c - 1] + colW[c - 1] + GAP;
  const rowY = new Array<number>(rows).fill(0);
  for (let r = 1; r < rows; r++) rowY[r] = rowY[r - 1] + rowH[r - 1] + GAP;

  const originX = Math.min(...units.map((u) => u.box.x));
  const originY = Math.min(...units.map((u) => u.box.y));

  const moves: OrganizeMove[] = [];
  let changed = false;
  units.forEach((u, i) => {
    const c = i % cols;
    const r = Math.floor(i / cols);
    const dx = originX + colX[c] - u.box.x;
    const dy = originY + rowY[r] - u.box.y;
    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) changed = true;
    for (const id of u.ids) moves.push({ id, dx, dy });
  });
  return changed ? moves : [];
}
