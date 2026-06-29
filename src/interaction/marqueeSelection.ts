import type { Camera } from '../camera/types';
import { screenToWorld } from '../camera/transform';
import type { BBox, Id } from '../model/types';

export interface MarqueeSelectionBase {
  additive: boolean;
  base: ReadonlySet<Id>;
}

export interface MarqueeStartIntent extends MarqueeSelectionBase {
  selectionOnStart: Set<Id> | null;
}

export interface MarqueeViewportBox {
  left: number;
  top: number;
  w: number;
  h: number;
}

export function marqueeStartIntent(
  selection: ReadonlySet<Id>,
  additive: boolean,
): MarqueeStartIntent {
  return {
    additive,
    base: additive ? new Set(selection) : new Set<Id>(),
    selectionOnStart: additive ? null : new Set<Id>(),
  };
}

export function marqueeViewportBox(
  startSx: number,
  startSy: number,
  curSx: number,
  curSy: number,
): MarqueeViewportBox {
  return {
    left: Math.min(startSx, curSx),
    top: Math.min(startSy, curSy),
    w: Math.abs(curSx - startSx),
    h: Math.abs(curSy - startSy),
  };
}

export function marqueeWorldRect(
  startSx: number,
  startSy: number,
  curSx: number,
  curSy: number,
  camera: Camera,
): BBox {
  const a = screenToWorld(startSx, startSy, camera);
  const b = screenToWorld(curSx, curSy, camera);
  return {
    x: Math.min(a.wx, b.wx),
    y: Math.min(a.wy, b.wy),
    w: Math.abs(a.wx - b.wx),
    h: Math.abs(a.wy - b.wy),
  };
}

export function marqueeClickSelection(intent: MarqueeSelectionBase): Set<Id> {
  return intent.additive ? new Set(intent.base) : new Set<Id>();
}

export function marqueeHitSelection(
  intent: MarqueeSelectionBase,
  hits: ReadonlySet<Id>,
): Set<Id> {
  return intent.additive ? new Set([...intent.base, ...hits]) : new Set(hits);
}
