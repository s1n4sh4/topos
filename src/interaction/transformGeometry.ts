import type { BoxGeometry, DragTransformPlan, LineEndpoint, LineGeometry, ResizeHandle } from './state-machine';

export const MIN_BOX_SIZE = 20;

export interface LineDomGeometry {
  x: number;
  y: number;
  w: number;
  h: number;
  lx1: number;
  ly1: number;
  lx2: number;
  ly2: number;
}

export function dragTransformForElement(
  el: { hasAttribute(name: string): boolean; getAttribute?(name: string): string | null },
  dx: number,
  dy: number,
): string {
  return dragTransformForPlan(dragTransformPlanForElement(el), dx, dy);
}

export function dragTransformPlanForElement(
  el: { hasAttribute(name: string): boolean; getAttribute?(name: string): string | null },
): DragTransformPlan {
  const baseTransform = el.getAttribute?.('data-drag-transform');
  if (baseTransform) return { kind: 'base', baseTransform };
  if (el.hasAttribute('data-adornment-for')) return { kind: 'adornment' };
  return { kind: 'plain' };
}

export function dragTransformForPlan(plan: DragTransformPlan, dx: number, dy: number): string {
  if (plan.kind === 'base') return `${plan.baseTransform} translate(${dx}px, ${dy}px)`;
  if (plan.kind === 'adornment') return `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  return `translate(${dx}px, ${dy}px)`;
}

export function lineEndpointGeometry(
  mode: { endpoint: LineEndpoint; start: LineGeometry },
  dx: number,
  dy: number,
): LineGeometry {
  return mode.endpoint === 'start'
    ? { ...mode.start, x1: mode.start.x1 + dx, y1: mode.start.y1 + dy }
    : { ...mode.start, x2: mode.start.x2 + dx, y2: mode.start.y2 + dy };
}

export function lineDomGeometry(g: LineGeometry): LineDomGeometry {
  const x = Math.min(g.x1, g.x2);
  const y = Math.min(g.y1, g.y2);
  const w = Math.max(1, Math.abs(g.x2 - g.x1));
  const h = Math.max(1, Math.abs(g.y2 - g.y1));
  return {
    x,
    y,
    w,
    h,
    lx1: g.x1 - x,
    ly1: g.y1 - y,
    lx2: g.x2 - x,
    ly2: g.y2 - y,
  };
}

export function resizeGeometry(start: BoxGeometry, handle: ResizeHandle, dx: number, dy: number): BoxGeometry {
  const right = start.x + start.w;
  const bottom = start.y + start.h;
  let x = start.x;
  let y = start.y;
  let w = start.w;
  let h = start.h;

  if (handle === 'nw' || handle === 'sw') {
    x = Math.min(start.x + dx, right - MIN_BOX_SIZE);
    w = right - x;
  } else {
    w = Math.max(MIN_BOX_SIZE, start.w + dx);
  }

  if (handle === 'nw' || handle === 'ne') {
    y = Math.min(start.y + dy, bottom - MIN_BOX_SIZE);
    h = bottom - y;
  } else {
    h = Math.max(MIN_BOX_SIZE, start.h + dy);
  }

  return { x, y, w, h };
}

export function resizeHandlePoint(g: BoxGeometry, handle: string | null): { x: number; y: number } | null {
  const right = g.x + g.w;
  const bottom = g.y + g.h;
  switch (handle) {
    case 'nw':
      return { x: g.x, y: g.y };
    case 'ne':
      return { x: right, y: g.y };
    case 'sw':
      return { x: g.x, y: bottom };
    case 'se':
      return { x: right, y: bottom };
    default:
      return null;
  }
}

export function sameBox(a: BoxGeometry, b: BoxGeometry, epsilon: number): boolean {
  return (
    Math.abs(a.x - b.x) < epsilon &&
    Math.abs(a.y - b.y) < epsilon &&
    Math.abs(a.w - b.w) < epsilon &&
    Math.abs(a.h - b.h) < epsilon
  );
}
