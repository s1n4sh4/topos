import type { BoxGeometry, LineEndpoint, LineGeometry } from './state-machine';
import { sameBox } from './transformGeometry';

export const DRAG_THRESHOLD = 3; // world px - a click smaller than this is not a drag
export const MARQUEE_CLICK_THRESHOLD = 3; // screen px - empty click, not box-select
export const RESIZE_THRESHOLD = 0.5; // world px - a click on a handle is not a resize

export function isDragDeltaSignificant(dx: number, dy: number, threshold = DRAG_THRESHOLD): boolean {
  return Math.abs(dx) >= threshold || Math.abs(dy) >= threshold;
}

export function isMarqueeDragSignificant(
  startSx: number,
  startSy: number,
  curSx: number,
  curSy: number,
  threshold = MARQUEE_CLICK_THRESHOLD,
): boolean {
  return Math.abs(curSx - startSx) >= threshold || Math.abs(curSy - startSy) >= threshold;
}

export function didLineEndpointMove(
  endpoint: LineEndpoint,
  start: LineGeometry,
  next: LineGeometry,
  threshold = DRAG_THRESHOLD,
): boolean {
  return endpoint === 'start'
    ? isDragDeltaSignificant(next.x1 - start.x1, next.y1 - start.y1, threshold)
    : isDragDeltaSignificant(next.x2 - start.x2, next.y2 - start.y2, threshold);
}

export function didResizeBoxChange(start: BoxGeometry, next: BoxGeometry, threshold = RESIZE_THRESHOLD): boolean {
  return !sameBox(start, next, threshold);
}
