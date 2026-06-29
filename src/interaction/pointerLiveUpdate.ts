import type { BoxGeometry, LineGeometry } from './state-machine';
import type { DragPointerMode, LineEndpointPointerMode, ResizePointerMode } from './pointerCommit';
import { applyBoxGeometry, applyLineGeometry, applyResizeHandlesGeometry, moveLineEndpointHandle } from './domTargets';
import { dragTransformForPlan, lineEndpointGeometry, resizeGeometry } from './transformGeometry';

export function applyDragLiveUpdate(mode: DragPointerMode, wx: number, wy: number): void {
  const dx = wx - mode.startWx;
  const dy = wy - mode.startWy;
  for (const target of mode.targets) {
    target.el.style.transform = dragTransformForPlan(target.transform, dx, dy);
  }
}

export function applyLineEndpointLiveUpdate(
  mode: LineEndpointPointerMode,
  wx: number,
  wy: number,
): LineGeometry {
  const geometry = lineEndpointGeometry(mode, wx - mode.startWx, wy - mode.startWy);
  applyLineGeometry(mode.el, mode.lineEls, geometry);
  moveLineEndpointHandle(mode.handleEl, mode.endpoint, geometry);
  return geometry;
}

export function applyResizeLiveUpdate(mode: ResizePointerMode, wx: number, wy: number): BoxGeometry {
  const geometry = resizeGeometry(mode.start, mode.handle, wx - mode.startWx, wy - mode.startWy);
  applyBoxGeometry(mode.el, geometry);
  applyResizeHandlesGeometry(mode.handleTargets, geometry);
  return geometry;
}
