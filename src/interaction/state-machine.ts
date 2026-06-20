import type { Camera } from '../camera/types';
import type { Id } from '../model/types';

// The interaction state machine. Lives in a ref (NOT React state) so the hot
// path (pointermove) can transition modes and read/write DOM imperatively
// without triggering a re-render. Only commit points (pointerup, a click that
// changes selection) call back into React.

// Which resize handle is being dragged (compass directions on the bbox).
export type HandleDir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
export type LineEndpoint = 'start' | 'end';
export type TransformableElement = HTMLElement | SVGElement;

export interface LineGeometry {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export type PointerMode =
  | { kind: 'idle' }
  // Editing a text/formula object. While this mode is active, pan/drag/marquee
  // and wheel zoom are suppressed so the editor owns pointer + keyboard input.
  // The editing id is also held in React state (editingId) so the render layer
  // knows which object mounts an editor surface.
  | { kind: 'editing'; id: Id }
  // Panning the camera. We track the screen-space anchor + the camera at drag
  // start; moving applies cam = camStart + (sx - startSx, sy - startSy).
  | { kind: 'pan'; startSx: number; startSy: number; camStart: Camera }
  // Two-finger touch pinch: zoom by the ratio of current/initial finger distance
  // and pan with the midpoint, anchored so the world point under the start
  // midpoint stays under the live midpoint. idA/idB are the two tracked pointers.
  | {
      kind: 'pinch';
      idA: number;
      idB: number;
      startDist: number;
      startMidSx: number;
      startMidSy: number;
      camStart: Camera;
    }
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
      // Snap data, computed once at drag start (positions are world units):
      //   baseX/baseY — the dragged union's [min, center, max] edges before the move
      //   staticX/staticY — candidate snap edges (left/center/right, top/mid/bottom)
      //     of every non-dragged object. The move snaps a base edge to a static one.
      baseX: number[];
      baseY: number[];
      staticX: number[];
      staticY: number[];
    }
  // Resizing a single object by dragging one of its handles. We translate/scale
  // the live element (and the handle overlay) imperatively from the start
  // geometry and commit one resizeObject on pointerup. `box` = the object has a
  // model height (rect/ellipse) so vertical handles apply; otherwise (text /
  // formula) only width changes.
  | {
      kind: 'resize';
      id: Id;
      handle: HandleDir;
      startWx: number;
      startWy: number;
      start: { x: number; y: number; w: number; h: number };
      box: boolean;
      rot: number; // object rotation (rad); resize keeps the opposite anchor fixed
      el: HTMLElement;
      overlay: HTMLElement | null;
    }
  // Resizing a line/arrow by dragging one of its endpoints. The live SVG geometry
  // is updated imperatively during pointermove; pointerup commits one endpoint
  // command through Yjs.
  | {
      kind: 'lineEndpoint';
      id: Id;
      endpoint: LineEndpoint;
      startWx: number;
      startWy: number;
      start: LineGeometry;
      el: SVGSVGElement;
      overlay: HTMLElement | null;
    }
  // Rotating a single object by dragging its rotate handle. We track the object
  // center (world) and the pointer's start angle; pointermove sets the live
  // rotation imperatively and pointerup commits one rotateObject.
  | {
      kind: 'rotate';
      id: Id;
      cx: number;
      cy: number;
      startAngle: number;
      startRot: number;
      el: HTMLElement;
      overlay: HTMLElement | null;
    };

export const IDLE: PointerMode = { kind: 'idle' };
