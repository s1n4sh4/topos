import type { Id } from '../model/types';

// UI-side cache of measured rendered sizes (world units), used so hit-test /
// marquee selection matches the real on-screen box for content-sized objects.
// This is outside Yjs and does not become document/model state.
const sizes = new Map<Id, { w: number; h: number }>();

export function setMeasuredSize(id: Id, size: { w: number; h: number }): void {
  sizes.set(id, size);
}

export function getMeasuredSize(id: Id): { w: number; h: number } | undefined {
  return sizes.get(id);
}
