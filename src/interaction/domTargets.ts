import type { Camera } from '../camera/types';
import { worldTransformCss } from '../camera/transform';
import type { Id } from '../model/types';
import type {
  BoxGeometry,
  DragTarget,
  LineEndpoint,
  LineGeometry,
  ResizeHandle,
  ResizeTarget,
  TransformableElement,
} from './state-machine';
import { dragTransformPlanForElement, lineDomGeometry, resizeHandlePoint } from './transformGeometry';

export interface LineEndpointTargets {
  el: SVGSVGElement;
  lineEls: SVGLineElement[];
}

export interface BoxResizeTargets {
  el: HTMLElement;
  handleTargets: ResizeTarget[];
}

export function applyCameraToDom(world: HTMLElement | null, cam: Camera): void {
  if (world) world.style.transform = worldTransformCss(cam);
}

export function setWorldWillChange(world: HTMLElement | null, active: boolean): void {
  if (world) world.style.willChange = active ? 'transform' : '';
}

// Collect the live object and adornment DOM elements for a set of ids
// (queried once at drag start).
export function collectDragTargets(world: HTMLElement | null, ids: Id[]): DragTarget[] {
  if (!world) return [];

  if (ids.length === 1) {
    const escaped = cssEscape(ids[0]);
    const targets: DragTarget[] = [];
    const el = world.querySelector(`[data-id="${escaped}"]`);
    if (el && isTransformableElement(el)) targets.push(dragTargetForElement(el));
    collectAdornmentEls(world, escaped, targets);
    return targets;
  }

  const wanted = new Set(ids);
  const byId = new Map<Id, DragTarget[]>();
  const add = (id: Id, el: TransformableElement): void => {
    const existing = byId.get(id);
    if (existing) existing.push(dragTargetForElement(el));
    else byId.set(id, [dragTargetForElement(el)]);
  };

  for (const el of world.querySelectorAll('[data-id]')) {
    const id = el.getAttribute('data-id');
    if (!id || !wanted.has(id) || !isTransformableElement(el)) continue;
    add(id, el);
  }
  for (const el of world.querySelectorAll('[data-adornment-for]')) {
    const id = el.getAttribute('data-adornment-for');
    if (!id || !wanted.has(id) || !isTransformableElement(el)) continue;
    add(id, el);
  }

  const targets: DragTarget[] = [];
  for (const id of ids) {
    const group = byId.get(id);
    if (group) targets.push(...group);
  }
  return targets;
}

function collectAdornmentEls(world: HTMLElement, escapedId: string, targets: DragTarget[]): void {
  for (const el of world.querySelectorAll(`[data-adornment-for="${escapedId}"]`)) {
    if (isTransformableElement(el)) targets.push(dragTargetForElement(el));
  }
}

export function setAdornmentVisibility(world: HTMLElement | null, id: Id, visible: boolean): void {
  if (!world) return;
  const escapedId = cssEscape(id);
  for (const el of world.querySelectorAll(`[data-adornment-for="${escapedId}"]`)) {
    if (el instanceof HTMLElement || el instanceof SVGElement) {
      el.style.visibility = visible ? '' : 'hidden';
    }
  }
}

export function collectResizeHandleTargets(world: HTMLElement | null, id: Id): ResizeTarget[] {
  if (!world) return [];
  const escapedId = cssEscape(id);
  const targets: ResizeTarget[] = [];
  for (const el of world.querySelectorAll(`[data-adornment-for="${escapedId}"][data-resize-handle]`)) {
    if (!(el instanceof HTMLElement)) continue;
    const handle = resizeHandleFromAttribute(el.getAttribute('data-resize-handle'));
    if (handle) targets.push({ el, handle });
  }
  return targets;
}

function resizeHandleFromAttribute(value: string | null): ResizeHandle | null {
  if (value === 'nw' || value === 'ne' || value === 'sw' || value === 'se') return value;
  return null;
}

export function collectLineEndpointTargets(world: HTMLElement | null, id: Id): LineEndpointTargets | null {
  const el = objectElementById(world, id);
  if (!(el instanceof SVGSVGElement)) return null;
  return {
    el,
    lineEls: collectSvgLines(el),
  };
}

export function collectBoxResizeTargets(world: HTMLElement | null, id: Id): BoxResizeTargets | null {
  const el = objectElementById(world, id);
  if (!(el instanceof HTMLElement)) return null;
  return {
    el,
    handleTargets: collectResizeHandleTargets(world, id),
  };
}

function objectElementById(world: HTMLElement | null, id: Id): Element | null {
  if (!world) return null;
  return world.querySelector(`[data-id="${cssEscape(id)}"]`);
}

export function setDragWillChange(targets: DragTarget[], active: boolean): void {
  for (const target of targets) target.el.style.willChange = active ? 'transform' : '';
}

export function clearDragTargets(targets: DragTarget[]): void {
  for (const target of targets) {
    target.el.style.transform = '';
    target.el.style.willChange = '';
  }
}

export function setResizeWillChange(els: readonly HTMLElement[], active: boolean): void {
  for (const el of els) el.style.willChange = active ? 'left, top, width, height' : '';
}

export function setLineEndpointWillChange(
  el: SVGSVGElement,
  handleEl: HTMLElement | null,
  active: boolean,
): void {
  el.style.willChange = active ? 'left, top, width, height' : '';
  if (handleEl) handleEl.style.willChange = active ? 'left, top' : '';
}

export function resizeTargetElements(targets: readonly ResizeTarget[]): HTMLElement[] {
  return targets.map((target) => target.el);
}

export function applyLineGeometry(el: SVGSVGElement, lineEls: readonly SVGLineElement[], g: LineGeometry): void {
  const dom = lineDomGeometry(g);
  el.style.left = `${dom.x}px`;
  el.style.top = `${dom.y}px`;
  el.style.width = `${dom.w}px`;
  el.style.height = `${dom.h}px`;
  el.setAttribute('width', String(dom.w));
  el.setAttribute('height', String(dom.h));
  el.setAttribute('viewBox', `0 0 ${dom.w} ${dom.h}`);
  for (const line of lineEls) {
    line.setAttribute('x1', String(dom.lx1));
    line.setAttribute('y1', String(dom.ly1));
    line.setAttribute('x2', String(dom.lx2));
    line.setAttribute('y2', String(dom.ly2));
  }
}

export function moveLineEndpointHandle(
  el: HTMLElement | null,
  endpoint: LineEndpoint,
  g: LineGeometry,
): void {
  if (!el) return;
  const x = endpoint === 'start' ? g.x1 : g.x2;
  const y = endpoint === 'start' ? g.y1 : g.y2;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
}

export function applyBoxGeometry(el: HTMLElement, g: BoxGeometry): void {
  el.style.left = `${g.x}px`;
  el.style.top = `${g.y}px`;
  el.style.width = `${g.w}px`;
  el.style.height = `${g.h}px`;
}

export function applyResizeHandlesGeometry(targets: readonly ResizeTarget[], g: BoxGeometry): void {
  for (const target of targets) {
    const point = resizeHandlePoint(g, target.handle);
    if (!point) continue;
    target.el.style.left = `${point.x}px`;
    target.el.style.top = `${point.y}px`;
  }
}

function isTransformableElement(el: Element): el is TransformableElement {
  return el instanceof HTMLElement || el instanceof SVGElement;
}

function dragTargetForElement(el: TransformableElement): DragTarget {
  return {
    el,
    transform: dragTransformPlanForElement(el),
  };
}

function collectSvgLines(el: SVGSVGElement): SVGLineElement[] {
  return Array.from(el.querySelectorAll('line')).filter((line): line is SVGLineElement => line instanceof SVGLineElement);
}

// nanoid ids are URL-safe (-_alnum) so a plain attribute selector is enough;
// this helper keeps things robust without pulling in a CSS-escape dependency.
function cssEscape(id: string): string {
  return id.replace(/"/g, '\\"');
}
