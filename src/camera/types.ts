// Camera state. NOT stored in Yjs (pan/zoom is not undoable). `x,y` is the
// viewport-local pixel offset of the world origin; `k` is the uniform scale.
// The world div's CSS transform is `translate3d(x,y,0) scale(k)` with
// transform-origin 0 0, so:
//   worldToScreen(wx, wy) = (wx * k + x, wy * k + y)
//   screenToWorld(sx, sy) = ((sx - x) / k, (sy - y) / k)
export interface Camera {
  x: number;
  y: number;
  k: number;
}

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

export const IDENTITY_CAMERA: Camera = { x: 0, y: 0, k: 1 };
