import type { Camera, ScreenPoint, ScreenRect } from '../camera/types';
import { viewportLocalPoint, viewportPointToWorld } from '../camera/transform';

export interface ClientPoint {
  clientX: number;
  clientY: number;
}

export interface ViewportRectSource {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function viewportRectFromSource(source: ViewportRectSource | null | undefined, fallback: ScreenRect): ScreenRect {
  return source
    ? { left: source.left, top: source.top, width: source.width, height: source.height }
    : fallback;
}

export function viewportLocalPointFromClient(point: ClientPoint, rect: ScreenRect): ScreenPoint {
  return viewportLocalPoint({ sx: point.clientX, sy: point.clientY }, rect);
}

export function viewportWorldPointFromClient(
  point: ClientPoint,
  rect: ScreenRect,
  camera: Camera,
): { wx: number; wy: number } {
  return viewportPointToWorld({ sx: point.clientX, sy: point.clientY }, rect, camera);
}
