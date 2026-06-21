import type { Camera } from '../camera/types';
import type { Id } from '../model/types';

// The interaction state machine. Lives in a ref (NOT React state) so the hot
// path (pointermove) can transition modes and read/write DOM imperatively
// without triggering a re-render. Only commit points (pointerup, a click that
// changes selection) call back into React.

export type TransformableElement = HTMLElement | SVGElement;
export type ResizeHandle = 'nw' | 'ne' | 'sw' | 'se';

export interface BoxGeometry {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type PointerMode =
  | { kind: 'idle' }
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
      ids: Id[];
      els: TransformableElement[]; // collected once at pointerdown, mutated in place
    }
  // Resizing one rect/ellipse from a corner handle. The object DOM and handle
  // overlay are updated imperatively during pointermove; pointerup commits one
  // resizeObject command.
  | {
      kind: 'resize';
      id: Id;
      handle: ResizeHandle;
      startWx: number;
      startWy: number;
      start: BoxGeometry;
      el: HTMLElement;
      handlesEl: HTMLElement | null;
    };

export const IDLE: PointerMode = { kind: 'idle' };
