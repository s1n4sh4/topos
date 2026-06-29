import type { Camera, ScreenPoint, ScreenRect } from '../camera/types';
import { viewportCenterWorld, viewportPointToWorld } from '../camera/transform';
import { isScreenPointInsideRect } from './pointerTargets';

export interface WorldAnchor {
  wx: number;
  wy: number;
}

export function pasteAnchorWorldPoint(
  lastPointer: ScreenPoint | null,
  viewportRect: ScreenRect,
  camera: Camera,
): WorldAnchor {
  if (lastPointer && isScreenPointInsideRect(viewportRect, lastPointer)) {
    return viewportPointToWorld(lastPointer, viewportRect, camera);
  }
  return viewportCenterWorld(viewportRect, camera);
}
