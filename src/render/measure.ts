import type { Id } from '../model/types';

// UI-side cache of measured rendered sizes (world units), used so hit-test /
// marquee selection matches the real on-screen box for content-sized objects
// (formulas today; wrapped text later). This is NOT model state — positions
// live in the model; this is only a measured-size hint for selection geometry,
// kept outside Yjs (like the selection Set itself). Stale entries are harmless
// (ids are unique), and a remount re-measures.
const sizes = new Map<Id, { w: number; h: number }>();

export function setMeasuredSize(id: Id, size: { w: number; h: number }): void {
  sizes.set(id, size);
}

export function getMeasuredSize(id: Id): { w: number; h: number } | undefined {
  return sizes.get(id);
}
