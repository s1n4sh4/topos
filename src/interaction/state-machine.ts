import type { Camera } from '../camera/types';
import type { Id } from '../model/types';

// The interaction state machine. Lives in a ref (NOT React state) so the hot
// path (pointermove) can transition modes and read/write DOM imperatively
// without triggering a re-render. Only commit points (pointerup, a click that
// changes selection) call back into React.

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
      els: HTMLElement[]; // collected once at pointerdown, mutated in place
    };

export const IDLE: PointerMode = { kind: 'idle' };
