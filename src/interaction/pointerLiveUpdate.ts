import type { BoxGeometry, LineGeometry } from './state-machine';
import type { PointerMode } from './state-machine';
import type { DragPointerMode, LineEndpointPointerMode, ResizePointerMode } from './pointerCommit';
import { applyBoxGeometry, applyLineGeometry, applyResizeHandlesGeometry, moveLineEndpointHandle } from './domTargets';
import { marqueeViewportBox } from './marqueeSelection';
import { dragTransformForPlan, lineEndpointGeometry, resizeGeometry } from './transformGeometry';

export type MarqueePointerMode = Extract<PointerMode, { kind: 'marquee' }>;

export function applyMarqueeLiveUpdate(
  mode: MarqueePointerMode,
  el: HTMLElement | null,
  sx: number,
  sy: number,
): ReturnType<typeof marqueeViewportBox> {
  mode.curSx = sx;
  mode.curSy = sy;
  const box = marqueeViewportBox(mode.startSx, mode.startSy, sx, sy);
  if (el) {
    el.style.display = 'block';
    el.style.left = `${box.left}px`;
    el.style.top = `${box.top}px`;
    el.style.width = `${box.w}px`;
    el.style.height = `${box.h}px`;
  }
  return box;
}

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
