import type { Camera, ScreenPoint } from '../camera/types';
import { clampZoom, zoomAtCursor } from '../camera/transform';

export const WHEEL_ZOOM_SENSITIVITY = 0.0015;

export function panCameraByWheel(camera: Camera, deltaX: number, deltaY: number): Camera {
  return { ...camera, x: camera.x - deltaX, y: camera.y - deltaY };
}

export function zoomCameraByWheel(camera: Camera, cursor: ScreenPoint, deltaY: number): Camera {
  return zoomAtCursor(
    cursor,
    clampZoom(camera.k * Math.exp(-deltaY * WHEEL_ZOOM_SENSITIVITY)),
    camera,
  );
}
