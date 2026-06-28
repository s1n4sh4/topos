import type { Snapshot } from './types';

export function createEmptySnapshot(): Snapshot {
  return { objects: new Map(), z: [] };
}
