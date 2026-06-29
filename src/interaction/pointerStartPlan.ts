import type { ScreenRect } from '../camera/types';
import type { Id, Obj } from '../model/types';
import type { BoxResizeTargets, LineEndpointTargets } from './domTargets';
import type { LineEndpoint, PointerMode, ResizeHandle } from './state-machine';

export type LineEndpointPointerMode = Extract<PointerMode, { kind: 'lineEndpoint' }>;
export type ResizePointerMode = Extract<PointerMode, { kind: 'resize' }>;

interface PointerWorldStart {
  wx: number;
  wy: number;
  viewportRect: ScreenRect;
}

interface LineEndpointStartArgs extends PointerWorldStart {
  id: Id;
  endpoint: LineEndpoint;
  targets: LineEndpointTargets;
  handleEl: HTMLElement | null;
}

interface ResizeStartArgs extends PointerWorldStart {
  id: Id;
  handle: ResizeHandle;
  targets: BoxResizeTargets;
}

export function lineEndpointStartMode(
  obj: Obj | undefined,
  args: LineEndpointStartArgs,
): LineEndpointPointerMode | null {
  if (!obj || (obj.type !== 'line' && obj.type !== 'arrow')) return null;
  return {
    kind: 'lineEndpoint',
    id: args.id,
    endpoint: args.endpoint,
    startWx: args.wx,
    startWy: args.wy,
    viewportRect: args.viewportRect,
    start: { x1: obj.x1, y1: obj.y1, x2: obj.x2, y2: obj.y2 },
    el: args.targets.el,
    lineEls: args.targets.lineEls,
    handleEl: args.handleEl,
  };
}

export function resizeStartMode(obj: Obj | undefined, args: ResizeStartArgs): ResizePointerMode | null {
  if (!obj || (obj.type !== 'rect' && obj.type !== 'ellipse')) return null;
  return {
    kind: 'resize',
    id: args.id,
    handle: args.handle,
    startWx: args.wx,
    startWy: args.wy,
    viewportRect: args.viewportRect,
    start: { x: obj.x, y: obj.y, w: obj.w, h: obj.h },
    el: args.targets.el,
    handleTargets: args.targets.handleTargets,
  };
}
