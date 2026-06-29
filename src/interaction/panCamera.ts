import type { Camera } from '../camera/types';
import type { ClientPoint } from './viewportFrame';
import type { PointerMode } from './state-machine';

export type PanPointerMode = Extract<PointerMode, { kind: 'pan' }>;

export function panStartMode(point: ClientPoint, camera: Camera): PanPointerMode {
  return {
    kind: 'pan',
    startSx: point.clientX,
    startSy: point.clientY,
    camStart: camera,
  };
}

export function panCameraForClient(mode: PanPointerMode, point: ClientPoint): Camera {
  return {
    ...mode.camStart,
    x: mode.camStart.x + (point.clientX - mode.startSx),
    y: mode.camStart.y + (point.clientY - mode.startSy),
  };
}
