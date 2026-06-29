import type { Camera } from './types';

export interface ScreenRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface ScreenPoint {
  sx: number;
  sy: number;
}

// World <-> screen. Screen coordinates here are viewport-local pixels:
// screen = world * k + (x, y). Pure functions, no DOM access.
export function worldToScreen(wx: number, wy: number, cam: Camera): { sx: number; sy: number } {
  return { sx: wx * cam.k + cam.x, sy: wy * cam.k + cam.y };
}

export function screenToWorld(sx: number, sy: number, cam: Camera): { wx: number; wy: number } {
  return { wx: (sx - cam.x) / cam.k, wy: (sy - cam.y) / cam.k };
}

export function screenRectCenter(rect: ScreenRect): { sx: number; sy: number } {
  return { sx: rect.left + rect.width / 2, sy: rect.top + rect.height / 2 };
}

export function viewportLocalPoint(point: ScreenPoint, rect: ScreenRect): ScreenPoint {
  return { sx: point.sx - rect.left, sy: point.sy - rect.top };
}

export function viewportLocalCenter(rect: ScreenRect): ScreenPoint {
  return { sx: rect.width / 2, sy: rect.height / 2 };
}

export function viewportPointToWorld(point: ScreenPoint, rect: ScreenRect, cam: Camera): { wx: number; wy: number } {
  const local = viewportLocalPoint(point, rect);
  return screenToWorld(local.sx, local.sy, cam);
}

export function viewportCenterWorld(rect: ScreenRect, cam: Camera): { wx: number; wy: number } {
  const { sx, sy } = viewportLocalCenter(rect);
  return screenToWorld(sx, sy, cam);
}

// CSS transform for the .world div (transform-origin: 0 0).
export function worldTransformCss(cam: Camera): string {
  return `translate3d(${cam.x}px, ${cam.y}px, 0) scale(${cam.k})`;
}

export function clampZoom(k: number): number {
  return Math.max(0.1, Math.min(8, k));
}

// Zoom anchored at a screen point: keep the world point under the cursor pinned.
// Pure — returns a new camera.
export function zoomAtCursor(cursor: { sx: number; sy: number }, kNew: number, cam: Camera): Camera {
  const { wx, wy } = screenToWorld(cursor.sx, cursor.sy, cam);
  return { x: cursor.sx - wx * kNew, y: cursor.sy - wy * kNew, k: kNew };
}
