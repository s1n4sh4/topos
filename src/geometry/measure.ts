import type { Id } from '../model/types';

export interface MeasuredSize {
  w: number;
  h: number;
}

// UI-side cache of measured rendered sizes (world units), used so hit-test /
// marquee selection matches the real on-screen box for content-sized objects.
// This is outside Yjs and does not become document/model state.
const sizes = new Map<Id, MeasuredSize>();

export function setMeasuredSize(id: Id, size: MeasuredSize): boolean {
  const existing = sizes.get(id);
  if (existing && existing.w === size.w && existing.h === size.h) return false;
  sizes.set(id, size);
  return true;
}

export function getMeasuredSize(id: Id): MeasuredSize | undefined {
  return sizes.get(id);
}

export function clearMeasuredSize(id: Id): void {
  sizes.delete(id);
}
