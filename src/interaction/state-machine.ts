import type { Camera, ScreenRect } from '../camera/types';
import type { Id } from '../model/types';

// The interaction state machine. Lives in a ref (NOT React state) so the hot
// path (pointermove) can transition modes and read/write DOM imperatively
// without triggering a re-render. Only commit points (pointerup, a click that
// changes selection) call back into React.

export type TransformableElement = HTMLElement | SVGElement;
export type LineEndpoint = 'start' | 'end';
export type ResizeHandle = 'nw' | 'ne' | 'sw' | 'se';
export type DragTransformPlan =
  | { kind: 'base'; baseTransform: string }
  | { kind: 'adornment' }
  | { kind: 'plain' };
export interface DragTarget {
  el: TransformableElement;
  transform: DragTransformPlan;
}
export interface ResizeTarget {
  el: HTMLElement;
  handle: ResizeHandle;
}
export interface LineGeometry {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface BoxGeometry {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type PointerMode =
  | { kind: 'idle' }
  // Editing a text/formula object. While active, pointer interactions outside
  // the editor first commit/exit the editor; the editor owns keyboard input.
  | { kind: 'editing'; id: Id }
  // Panning the camera. We track the screen-space anchor + the camera at drag
  // start; moving applies cam = camStart + (sx - startSx, sy - startSy).
  | { kind: 'pan'; startSx: number; startSy: number; camStart: Camera }
  // Box-select. Tracked in screen coords (the marquee div is a viewport child);
  // converted to world on pointerup for the intersection test.
  | {
      kind: 'marquee';
      startSx: number;
      startSy: number;
      curSx: number;
      curSy: number;
      viewportRect: ScreenRect;
      additive: boolean; // shift-drag adds to existing selection
      base: ReadonlySet<Id>; // selection to start from when additive
    }
  // Dragging objects. ids = the set being moved (already resolved to include
  // the pointerdown target). dx/dy are world deltas from the drag start; we
  // translate the live DOM elements by (dx, dy) and commit one moveObjects on
  // pointerup.
  | {
      kind: 'drag';
      startWx: number;
      startWy: number;
      viewportRect: ScreenRect;
      ids: Id[];
      targets: DragTarget[]; // objects + adornments collected once at pointerdown, mutated in place
    }
  // Resizing a line/arrow by dragging one endpoint. The live SVG is updated
  // imperatively during pointermove; pointerup commits one command.
  | {
      kind: 'lineEndpoint';
      id: Id;
      endpoint: LineEndpoint;
      startWx: number;
      startWy: number;
      viewportRect: ScreenRect;
      start: LineGeometry;
      el: SVGSVGElement;
      lineEls: SVGLineElement[];
      handleEl: HTMLElement | null;
    }
  // Resizing one rectangular object from a corner handle. The object DOM and
  // resize handle adornments are updated imperatively during pointermove;
  // pointerup commits one command-layer resize.
  | {
      kind: 'resize';
      id: Id;
      handle: ResizeHandle;
      startWx: number;
      startWy: number;
      viewportRect: ScreenRect;
      start: BoxGeometry;
      el: HTMLElement;
      handleTargets: ResizeTarget[];
    };

export const IDLE: PointerMode = { kind: 'idle' };
