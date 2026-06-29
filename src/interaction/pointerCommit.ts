import type { Command } from '../commands/types';
import type { PointerMode } from './state-machine';
import { didLineEndpointMove, didResizeBoxChange, isDragDeltaSignificant } from './pointerThresholds';
import { lineEndpointGeometry, resizeGeometry } from './transformGeometry';

export type DragPointerMode = Extract<PointerMode, { kind: 'drag' }>;
export type LineEndpointPointerMode = Extract<PointerMode, { kind: 'lineEndpoint' }>;
export type ResizePointerMode = Extract<PointerMode, { kind: 'resize' }>;

export interface DragMoveCommit {
  dx: number;
  dy: number;
  command: Extract<Command, { kind: 'moveObjects' }> | null;
}

export interface LineEndpointCommit {
  geometry: ReturnType<typeof lineEndpointGeometry>;
  command: Extract<Command, { kind: 'setLineEndpoint' }> | null;
}

export interface ResizeCommit {
  geometry: ReturnType<typeof resizeGeometry>;
  command: Extract<Command, { kind: 'resizeObject' }> | null;
}

export function dragMoveCommit(mode: DragPointerMode, wx: number, wy: number): DragMoveCommit {
  const dx = wx - mode.startWx;
  const dy = wy - mode.startWy;
  return {
    dx,
    dy,
    command: isDragDeltaSignificant(dx, dy)
      ? { kind: 'moveObjects', ids: mode.ids, dx, dy }
      : null,
  };
}

export function lineEndpointCommit(mode: LineEndpointPointerMode, wx: number, wy: number): LineEndpointCommit {
  const geometry = lineEndpointGeometry(mode, wx - mode.startWx, wy - mode.startWy);
  if (!didLineEndpointMove(mode.endpoint, mode.start, geometry)) {
    return { geometry, command: null };
  }
  return {
    geometry,
    command: {
      kind: 'setLineEndpoint',
      id: mode.id,
      endpoint: mode.endpoint,
      x: mode.endpoint === 'start' ? geometry.x1 : geometry.x2,
      y: mode.endpoint === 'start' ? geometry.y1 : geometry.y2,
    },
  };
}

export function resizeCommit(mode: ResizePointerMode, wx: number, wy: number): ResizeCommit {
  const geometry = resizeGeometry(mode.start, mode.handle, wx - mode.startWx, wy - mode.startWy);
  return {
    geometry,
    command: didResizeBoxChange(mode.start, geometry)
      ? { kind: 'resizeObject', id: mode.id, ...geometry }
      : null,
  };
}
