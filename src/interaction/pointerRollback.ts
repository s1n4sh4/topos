import {
  applyBoxGeometry,
  applyLineGeometry,
  applyResizeHandlesGeometry,
  moveLineEndpointHandle,
  resizeTargetElements,
  setLineEndpointWillChange,
  setResizeWillChange,
} from './domTargets';
import type { PointerMode } from './state-machine';

export type LineEndpointPointerMode = Extract<PointerMode, { kind: 'lineEndpoint' }>;
export type ResizePointerMode = Extract<PointerMode, { kind: 'resize' }>;

export function hideMarqueeElement(el: HTMLElement | null): void {
  if (el) el.style.display = 'none';
}

export function restoreLineEndpointDom(mode: LineEndpointPointerMode): void {
  applyLineGeometry(mode.el, mode.lineEls, mode.start);
  moveLineEndpointHandle(mode.handleEl, mode.endpoint, mode.start);
  clearLineEndpointWillChange(mode);
}

export function clearLineEndpointWillChange(mode: LineEndpointPointerMode): void {
  setLineEndpointWillChange(mode.el, mode.handleEl, false);
}

export function clearResizeWillChange(mode: ResizePointerMode): void {
  setResizeWillChange([mode.el, ...resizeTargetElements(mode.handleTargets)], false);
}

export function restoreResizeDom(mode: ResizePointerMode): void {
  applyBoxGeometry(mode.el, mode.start);
  applyResizeHandlesGeometry(mode.handleTargets, mode.start);
  clearResizeWillChange(mode);
}
