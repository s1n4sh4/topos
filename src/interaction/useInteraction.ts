import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { nanoid } from 'nanoid';
import type { CommandDispatcher } from '../commands/dispatch';
import type { Id, Obj, Snapshot } from '../model/types';
import { isRotatable } from '../model/types';
import { isTextContent, textContentFromDoc, textDocFromString } from '../model/textContent';
import type { Camera } from '../camera/types';
import { IDENTITY_CAMERA } from '../camera/types';
import {
  clampZoom,
  screenToWorld,
  worldToScreen,
  worldTransformCss,
  zoomAtCursor,
} from '../camera/transform';
import { objAABB } from '../render/render';
import { normalizePaste } from '../render/paste';
import { expandGroups, hitTest, selectByMarquee, toggleGroupSelection } from './selection';
import { computeOrganize } from './organize';
import {
  IDLE,
  type HandleDir,
  type LineEndpoint,
  type LineGeometry,
  type PointerMode,
  type TransformableElement,
} from './state-machine';

// A click/drag smaller than this is inert (treated as a click, not a gesture).
// The drag branch compares WORLD px; the marquee branch compares SCREEN px
// (marquee is tracked in screen coords) — both at 3 is fine, kept explicit.
const DRAG_THRESHOLD = 3; // world px
const MARQUEE_CLICK_THRESHOLD = 3; // screen px
const WHEEL_COMMIT_DELAY = 100; // ms — trailing commit so a wheel burst = one re-render
const RESIZE_EPSILON = 0.5; // world px — below this a resize is a no-op (a click)
const MIN_TEXT_W = 60; // world px — minimum width for text/formula boxes
const MIN_BOX = 20; // world px — minimum width/height for rect/ellipse
const SNAP_PX = 6; // screen px — drag snaps an edge/center to a nearby object's
const OBJECT_CLIPBOARD_MIME = 'application/x-tessera-objects+json';
const PASTE_TEXT_W = 320;
const PASTE_FORMULA_W = 260;

interface UseInteractionArgs {
  dispatcher: CommandDispatcher;
  snapshot: Snapshot;
}

/**
 * Owns camera + selection state and the entire pointer/wheel/keyboard state
 * machine. The hot path (pointermove during pan / marquee / drag, and every
 * wheel tick) updates DOM imperatively via refs and NEVER calls setState, so
 * React does not re-render per move. State is committed only at boundaries:
 * pointerup (camera/selection/move), the trailing edge of a wheel burst, or a
 * click that changes selection.
 *
 * The world div's transform is OWNED imperatively (see A3): React never sets it
 * via inline style. A useEffect re-applies it only when the committed `camera`
 * state changes — which never happens mid-gesture — so a model re-render during
 * a pan/zoom cannot snap the world back to a stale camera.
 */
export function useInteraction({ dispatcher, snapshot }: UseInteractionArgs) {
  const [camera, setCamera] = useState<Camera>(IDENTITY_CAMERA);
  const [selection, setSelection] = useState<Set<Id>>(() => new Set());
  const [spaceHeld, setSpaceHeld] = useState(false);
  // The object currently being edited (text/formula), or null. Held in React
  // state so the render layer mounts an editor surface; the matching 'editing'
  // mode in modeRef drives the pointer/wheel suppressions.
  const [editingId, setEditingId] = useState<Id | null>(null);
  // True when the editing session created the object itself (double-click empty
  // space, or the +Text/+Formula buttons). On commit, an empty NEW object is
  // removed so abandoned clicks don't litter the canvas; editing an EXISTING
  // object never auto-deletes (your edits stand, even to empty).
  const [editingIsNew, setEditingIsNew] = useState(false);

  // Mirrors of state for use inside imperative handlers (which must not read
  // stale closure values).
  const cameraRef = useRef(camera);
  const selectionRef = useRef(selection);
  const snapshotRef = useRef(snapshot);
  const spaceRef = useRef(false);
  const modeRef = useRef<PointerMode>(IDLE);

  // DOM refs.
  const viewportRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const marqueeRef = useRef<HTMLDivElement>(null);
  // Alignment guide lines (vertical / horizontal), shown imperatively during a
  // drag when an edge or center snaps to another object. Hidden otherwise.
  const vGuideRef = useRef<HTMLDivElement>(null);
  const hGuideRef = useRef<HTMLDivElement>(null);
  // The resize-handle overlay for the single selected object (when shown). Held
  // so the hot path can move it with the object during a drag and resize it in
  // lockstep during a resize, without a re-render.
  const handlesRef = useRef<HTMLDivElement | null>(null);

  // Trailing-commit timer for wheel gestures (see onWheel).
  const wheelCommitRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Live positions of active touch pointers (screen px), for two-finger pinch.
  const touchPointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  // Last known pointer/cursor position over the canvas. Clipboard paste events
  // do not carry coordinates, so Cmd/Ctrl+V uses this as the world-space anchor.
  const lastPointerScreenRef = useRef<{ sx: number; sy: number } | null>(null);

  // The active editor registers its "commit + exit" function here so a
  // pointerdown outside the editor can flush the edit before exiting.
  const commitEditRef = useRef<(() => void) | null>(null);

  cameraRef.current = camera;
  selectionRef.current = selection;
  snapshotRef.current = snapshot;

  // Apply the world transform (and the world-anchored grid) from the committed
  // camera. This is the ONLY React-driven write of the world transform; the
  // imperative pan/wheel hot paths call applyCameraToDom directly and win during
  // a gesture (this effect does not re-run mid-gesture because `camera` does not
  // change until commit).
  useEffect(() => {
    applyCameraToDom(worldRef.current, viewportRef.current, camera);
  }, [camera]);

  // Commit a new camera: update the ref (so handlers see it) and trigger the
  // one re-render that syncs the toolbar % and the world-transform effect.
  const commitCamera = useCallback((cam: Camera) => {
    cameraRef.current = cam;
    setCamera(cam);
  }, []);

  const commitSelection = useCallback((next: Set<Id>) => {
    if (sameSelection(selectionRef.current, next)) return;
    selectionRef.current = next;
    setSelection(next);
  }, []);

  const screenToWorldAt = useCallback((sx: number, sy: number) => {
    return screenToWorld(sx, sy, cameraRef.current);
  }, []);

  const rememberPointerScreen = useCallback((sx: number, sy: number): void => {
    lastPointerScreenRef.current = { sx, sy };
  }, []);

  const pasteWorldAnchor = useCallback((): { wx: number; wy: number } => {
    const p = lastPointerScreenRef.current;
    if (p && isScreenPointInside(viewportRef.current, p)) return screenToWorld(p.sx, p.sy, cameraRef.current);
    const r = viewportRef.current?.getBoundingClientRect();
    if (r) return screenToWorld(r.left + r.width / 2, r.top + r.height / 2, cameraRef.current);
    return screenToWorld(window.innerWidth / 2, window.innerHeight / 2, cameraRef.current);
  }, []);

  // Keep paste placement tied to the actual cursor even when no canvas gesture
  // is active. React's pointermove handler also records this, but a native
  // listener avoids losing the latest cursor position when the browser dispatches
  // paste from `window` / `body` instead of the viewport.
  useEffect(() => {
    const onPointerMove = (e: PointerEvent): void => {
      const p = { sx: e.clientX, sy: e.clientY };
      if (isScreenPointInside(viewportRef.current, p)) lastPointerScreenRef.current = p;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', onPointerMove);
  }, []);

  // Position/show the alignment guides at world coords gx (vertical) / gy
  // (horizontal); null hides that guide. Imperative — called from the drag hot
  // path, never triggers a re-render.
  const showGuides = useCallback((gx: number | null, gy: number | null) => {
    const cam = cameraRef.current;
    const v = vGuideRef.current;
    const h = hGuideRef.current;
    if (v) {
      if (gx == null) v.style.display = 'none';
      else {
        v.style.display = 'block';
        v.style.left = `${worldToScreen(gx, 0, cam).sx}px`;
      }
    }
    if (h) {
      if (gy == null) h.style.display = 'none';
      else {
        h.style.display = 'block';
        h.style.top = `${worldToScreen(0, gy, cam).sy}px`;
      }
    }
  }, []);

  const hideGuides = useCallback(() => {
    if (vGuideRef.current) vGuideRef.current.style.display = 'none';
    if (hGuideRef.current) hGuideRef.current.style.display = 'none';
  }, []);

  // Clear the live DOM of an in-progress single-pointer gesture WITHOUT committing
  // it — used when a second touch promotes the gesture to a pinch. The camera's
  // imperative position is preserved (pinch starts from cameraRef.current).
  const resetActiveGestureDom = useCallback(() => {
    const mode = modeRef.current;
    if (mode.kind === 'drag') {
      hideGuides();
      clearDragEls(mode.els);
    } else if (mode.kind === 'marquee' && marqueeRef.current) {
      marqueeRef.current.style.display = 'none';
    }
    viewportRef.current?.classList.remove('panning');
  }, [hideGuides]);

  // Begin a camera pan from a pointerdown.
  const startPan = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    viewportRef.current?.setPointerCapture(e.pointerId);
    setWorldWillChange(worldRef.current, true);
    modeRef.current = {
      kind: 'pan',
      startSx: e.clientX,
      startSy: e.clientY,
      camStart: cameraRef.current,
    };
    viewportRef.current?.classList.add('panning');
  }, []);

  // Resolve the object element under a pointer (or null if empty space).
  const objectAt = useCallback((target: EventTarget | null): Id | null => {
    if (!(target instanceof Element)) return null;
    const el = target.closest('[data-id]');
    return el?.getAttribute('data-id') ?? null;
  }, []);

  // --- Resize (drag a selection handle) -----------------------------------
  //
  // Called from a handle's pointerdown (see SelectionHandles). We stop the event
  // from reaching the viewport (so no drag/marquee starts), capture the pointer,
  // and enter 'resize' mode with the object's starting geometry. pointermove
  // scales the live DOM imperatively; pointerup commits one resizeObject.
  const startResize = useCallback(
    (e: React.PointerEvent, id: Id, handle: HandleDir): void => {
      e.stopPropagation();
      const obj = snapshotRef.current.objects.get(id);
      if (!obj || obj.type === 'line' || obj.type === 'arrow') return;
      const el = worldRef.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
      if (!el) return;
      const box = obj.type === 'rect' || obj.type === 'ellipse';
      // Real height (world px) even for content-sized text, so the rotation anchor
      // math has a correct center. offsetHeight ignores the CSS rotate transform.
      const start = { x: obj.x, y: obj.y, w: obj.w, h: box ? obj.h : el.offsetHeight };
      const { wx, wy } = screenToWorldAt(e.clientX, e.clientY);
      viewportRef.current?.setPointerCapture(e.pointerId);
      modeRef.current = {
        kind: 'resize',
        id,
        handle,
        startWx: wx,
        startWy: wy,
        start,
        box,
        rot: isRotatable(obj) ? obj.rotation ?? 0 : 0,
        el,
        overlay: handlesRef.current,
      };
    },
    [screenToWorldAt],
  );

  // --- Line/arrow endpoint resize ------------------------------------------
  const startLineEndpoint = useCallback(
    (e: React.PointerEvent, id: Id, endpoint: LineEndpoint): void => {
      e.stopPropagation();
      const obj = snapshotRef.current.objects.get(id);
      if (!obj || (obj.type !== 'line' && obj.type !== 'arrow')) return;
      const el = worldRef.current?.querySelector(`[data-id="${CSS.escape(id)}"]`);
      if (!(el instanceof SVGSVGElement)) return;
      const { wx, wy } = screenToWorldAt(e.clientX, e.clientY);
      viewportRef.current?.setPointerCapture(e.pointerId);
      if (handlesRef.current) handlesRef.current.style.display = 'none';
      modeRef.current = {
        kind: 'lineEndpoint',
        id,
        endpoint,
        startWx: wx,
        startWy: wy,
        start: { x1: obj.x1, y1: obj.y1, x2: obj.x2, y2: obj.y2 },
        el,
        overlay: handlesRef.current,
      };
    },
    [screenToWorldAt],
  );

  // --- Rotate (drag the rotate knob) --------------------------------------
  const startRotate = useCallback(
    (e: React.PointerEvent, id: Id): void => {
      e.stopPropagation();
      const obj = snapshotRef.current.objects.get(id);
      if (!obj || !isRotatable(obj)) return;
      const el = worldRef.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
      if (!el) return;
      const cx = obj.x + el.offsetWidth / 2;
      const cy = obj.y + el.offsetHeight / 2;
      const { wx, wy } = screenToWorldAt(e.clientX, e.clientY);
      viewportRef.current?.setPointerCapture(e.pointerId);
      modeRef.current = {
        kind: 'rotate',
        id,
        cx,
        cy,
        startAngle: Math.atan2(wy - cy, wx - cx),
        startRot: obj.rotation ?? 0,
        el,
        overlay: handlesRef.current,
      };
    },
    [screenToWorldAt],
  );

  // Reset an object's rotation to 0 (straighten). Bound to a double-click on the
  // rotate knob. React omits `transform` at rotation 0, so we also clear any
  // lingering imperative rotate() on the element + overlay to avoid a stale angle.
  const resetRotation = useCallback(
    (id: Id): void => {
      const obj = snapshotRef.current.objects.get(id);
      if (!obj || !isRotatable(obj) || !obj.rotation) return; // already straight
      dispatcher.dispatch({ kind: 'rotateObject', id, rotation: 0 });
      const el = worldRef.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
      if (el) el.style.transform = '';
      if (handlesRef.current) handlesRef.current.style.transform = '';
    },
    [dispatcher],
  );

  // --- Editing (text / formula) -------------------------------------------
  //
  // Interaction model (selection / editing / typing-new):
  //   single-click object      -> select it (replaces selection)
  //   shift-click object       -> toggle it in/out of the selection
  //   single-click empty       -> clear selection
  //   drag object              -> move all selected objects together
  //   drag empty               -> marquee-select intersecting objects
  //   double-click text/formula-> edit that object
  //   double-click empty       -> create a text object there and start typing
  //   Space-drag / mid-drag / wheel -> pan ; ctrl/cmd+wheel -> zoom
  //   Esc / click away / blur  -> commit the edit (empty NEW object is deleted)
  //
  // While editing, pan/drag/marquee/wheel are suppressed and the editor owns
  // keyboard input (TipTap history for text; the textarea for formula). One
  // command is committed on blur / Escape via the editor's registered commit.

  const handleExit = useCallback(() => {
    modeRef.current = IDLE;
    setEditingId(null);
    setEditingIsNew(false);
  }, []);

  const beginEdit = useCallback((id: Id, isNew = false) => {
    modeRef.current = { kind: 'editing', id };
    setEditingId(id);
    setEditingIsNew(isNew);
  }, []);

  // Flush the current edit (if any) and exit. Called when a pointerdown lands
  // outside the editing object. Consumes that click — a second click interacts.
  const endEdit = useCallback(() => {
    if (commitEditRef.current) commitEditRef.current();
    else handleExit();
  }, [handleExit]);

  const onDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      rememberPointerScreen(e.clientX, e.clientY);
      // NOTE: we hit-test by coordinates, not e.target. The first pointerdown of
      // a double-click calls setPointerCapture on the viewport, which (per spec)
      // retargets the resulting dblclick to the viewport element — so e.target
      // is unreliable here. Coordinate hit-test is robust to that.

      // Double-click on the rotate knob straightens the object (rotation → 0).
      // elementFromPoint finds the REAL element under the cursor (e.target was
      // retargeted to the viewport by the pointer capture, per the note above).
      const under = document.elementFromPoint(e.clientX, e.clientY);
      if (under instanceof HTMLElement && under.closest('[data-rotate]')) {
        const sel = selectionRef.current;
        if (sel.size === 1) resetRotation([...sel][0]);
        return;
      }

      // Resolve the target once. Prefer the real DOM object under the pointer
      // (formula/text measured sizes can lag the first paint); coordinate hit-test
      // is the fallback for objects whose DOM target is not available.
      const { wx, wy } = screenToWorld(e.clientX, e.clientY, cameraRef.current);
      const domId = under instanceof Element ? under.closest('[data-id]')?.getAttribute('data-id') ?? null : null;
      const id =
        domId && snapshotRef.current.objects.has(domId) ? domId : hitTest(snapshotRef.current, wx, wy);

      if (id) {
        const obj = snapshotRef.current.objects.get(id);
        // Drill in: a double-click on a grouped block (e.g. a document block)
        // singles it out — selects ONLY that block so it can be moved/resized/
        // deleted on its own — UNLESS it is already the sole selection, in which
        // case fall through to editing it. Ungrouped objects edit directly.
        const sel = selectionRef.current;
        const soleSelected = sel.size === 1 && sel.has(id);
        if (obj?.groupId != null && !soleSelected) {
          commitSelection(new Set([id]));
          return;
        }
        // Double-click an object: edit it (only text/formula have editors).
        if (obj && (obj.type === 'text' || obj.type === 'formula')) beginEdit(id, false);
        return;
      }
      // Double-click empty space: drop a text object here and start typing.
      const newId = nanoid();
      dispatcher.dispatch({
        kind: 'addObject',
        obj: { id: newId, type: 'text', x: wx, y: wy, w: 240, content: textDocFromString('') },
      });
      beginEdit(newId, true);
    },
    [beginEdit, commitSelection, dispatcher, rememberPointerScreen, resetRotation],
  );

  // --- Pointer handlers (attached to the viewport) -------------------------

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      rememberPointerScreen(e.clientX, e.clientY);
      // While editing, a click inside the editing object stays in the editor; a
      // click anywhere else flushes the edit and consumes this click.
      if (modeRef.current.kind === 'editing') {
        if (objectAt(e.target) === modeRef.current.id) return;
        endEdit();
        return;
      }

      // Track touch pointers; the second one starts a pinch (zoom + pan). The
      // first touch falls through to the normal single-pointer logic below, so a
      // one-finger drag still pans/drags/marquees; the second touch promotes it.
      if (e.pointerType === 'touch') {
        const pts = touchPointersRef.current;
        pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pts.size === 2) {
          resetActiveGestureDom();
          const [[idA, a], [idB, b]] = [...pts.entries()];
          viewportRef.current?.setPointerCapture(idA);
          viewportRef.current?.setPointerCapture(idB);
          modeRef.current = {
            kind: 'pinch',
            idA,
            idB,
            startDist: Math.hypot(b.x - a.x, b.y - a.y) || 1,
            startMidSx: (a.x + b.x) / 2,
            startMidSy: (a.y + b.y) / 2,
            camStart: cameraRef.current,
          };
          return;
        }
        if (pts.size > 2) return; // ignore third+ fingers
      }
      // Middle mouse always pans, even over an object. preventDefault to avoid
      // the browser's middle-click autoscroll.
      if (e.button === 1) {
        e.preventDefault();
        startPan(e);
        return;
      }
      // Only the primary button starts the other interactions.
      if (e.button !== 0) return;
      const sx = e.clientX;
      const sy = e.clientY;
      const id = objectAt(e.target);

      // Space-drag always pans, even over an object.
      if (spaceRef.current) {
        startPan(e);
        return;
      }

      if (id) {
        if (e.shiftKey) {
          // Shift-click toggles membership (whole group); no drag starts.
          commitSelection(toggleGroupSelection(selectionRef.current, snapshotRef.current, id));
          modeRef.current = IDLE;
          return;
        }
        // Plain click on an object: drag the selection. If the target isn't
        // already selected, it (and its group) becomes the selection first.
        const sel = selectionRef.current;
        const wasSelected = sel.has(id);
        const ids = wasSelected ? [...sel] : [...expandGroups(snapshotRef.current, [id])];
        if (!wasSelected) {
          viewportRef.current?.classList.add('suppress-selection-handles');
          if (handlesRef.current) handlesRef.current.style.display = 'none';
          commitSelection(new Set(ids));
        }
        const els = collectEls(worldRef.current, ids);
        // If this object is the sole current selection, its resize-handle overlay
        // is mounted — move it in lockstep with the object during the drag.
        if (sel.size === 1 && wasSelected && handlesRef.current) els.push(handlesRef.current);
        // Promote each dragged element to its own compositor layer so per-move
        // transform writes are GPU-composited (no repaint). Cleared on pointerup.
        for (const el of els) el.style.willChange = 'transform';
        viewportRef.current?.setPointerCapture(e.pointerId);
        const { wx, wy } = screenToWorldAt(sx, sy);
        const snap = buildSnapData(snapshotRef.current, ids);
        modeRef.current = { kind: 'drag', startWx: wx, startWy: wy, ids, els, ...snap };
        return;
      }

      // Empty space: marquee. Shift adds to the current selection.
      const additive = e.shiftKey;
      const base = additive ? new Set(selectionRef.current) : new Set<Id>();
      if (!additive) commitSelection(new Set());
      viewportRef.current?.setPointerCapture(e.pointerId);
      modeRef.current = {
        kind: 'marquee',
        startSx: sx,
        startSy: sy,
        curSx: sx,
        curSy: sy,
        additive,
        base,
      };
    },
    [commitSelection, endEdit, objectAt, rememberPointerScreen, resetActiveGestureDom, screenToWorldAt, startPan],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const mode = modeRef.current;
      const sx = e.clientX;
      const sy = e.clientY;
      rememberPointerScreen(sx, sy);

      if (e.pointerType === 'touch' && touchPointersRef.current.has(e.pointerId)) {
        touchPointersRef.current.set(e.pointerId, { x: sx, y: sy });
      }

      if (mode.kind === 'pinch') {
        const a = touchPointersRef.current.get(mode.idA);
        const b = touchPointersRef.current.get(mode.idB);
        if (!a || !b) return;
        const curDist = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const k = clampZoom(mode.camStart.k * (curDist / mode.startDist));
        // Keep the world point under the start midpoint pinned to the live midpoint.
        const wMid = screenToWorld(mode.startMidSx, mode.startMidSy, mode.camStart);
        const cam = { x: (a.x + b.x) / 2 - wMid.wx * k, y: (a.y + b.y) / 2 - wMid.wy * k, k };
        cameraRef.current = cam;
        applyCameraToDom(worldRef.current, viewportRef.current, cam);
        return;
      }

      if (mode.kind === 'pan') {
        const cam = {
          ...mode.camStart,
          x: mode.camStart.x + (sx - mode.startSx),
          y: mode.camStart.y + (sy - mode.startSy),
        };
        cameraRef.current = cam;
        applyCameraToDom(worldRef.current, viewportRef.current, cam);
        return;
      }

      if (mode.kind === 'marquee') {
        mode.curSx = sx;
        mode.curSy = sy;
        const left = Math.min(mode.startSx, sx);
        const top = Math.min(mode.startSy, sy);
        const w = Math.abs(sx - mode.startSx);
        const h = Math.abs(sy - mode.startSy);
        const m = marqueeRef.current;
        if (m) {
          m.style.display = 'block';
          m.style.left = `${left}px`;
          m.style.top = `${top}px`;
          m.style.width = `${w}px`;
          m.style.height = `${h}px`;
        }
        return;
      }

      if (mode.kind === 'drag') {
        const { wx, wy } = screenToWorldAt(sx, sy);
        const snapped = computeSnap(mode, wx - mode.startWx, wy - mode.startWy, cameraRef.current.k);
        for (const el of mode.els) el.style.transform = dragTransform(el, snapped.dx, snapped.dy);
        showGuides(snapped.gx, snapped.gy);
        return;
      }

      if (mode.kind === 'resize') {
        const { wx, wy } = screenToWorldAt(sx, sy);
        const g = computeResizeRotated(mode, wx - mode.startWx, wy - mode.startWy);
        applyResizeStyle(mode.el, g, mode.box);
        if (mode.overlay) applyResizeStyle(mode.overlay, g, mode.box);
        return;
      }

      if (mode.kind === 'lineEndpoint') {
        const { wx, wy } = screenToWorldAt(sx, sy);
        applyLineGeometry(mode.el, lineEndpointGeometry(mode, wx - mode.startWx, wy - mode.startWy));
        return;
      }

      if (mode.kind === 'rotate') {
        const { wx, wy } = screenToWorldAt(sx, sy);
        const rot = rotateAngle(mode, wx, wy, e.shiftKey);
        mode.el.style.transform = `rotate(${rot}rad)`;
        if (mode.overlay) mode.overlay.style.transform = `rotate(${rot}rad)`;
        return;
      }
    },
    [rememberPointerScreen, screenToWorldAt, showGuides],
  );

  // Shared cleanup for pointerup / pointercancel: release capture + panning
  // class. Mode-specific commit/discard is handled by the caller.
  const endGesture = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    viewportRef.current?.classList.remove('panning');
    viewportRef.current?.classList.remove('suppress-selection-handles');
    try {
      viewportRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      /* pointer may already be released */
    }
  }, []);

  // Discard an in-flight gesture on interrupt (pointercancel, window blur): pan
  // is committed (the camera already moved imperatively); drag/marquee are
  // discarded (clear the live transform / hide the marquee). Always resets to
  // IDLE so the wheel guard and subsequent pointerdowns behave. Editing is left
  // alone — it has its own commit-on-blur path.
  const discardGesture = useCallback((): void => {
    const mode = modeRef.current;
    if (mode.kind === 'editing') return;
    modeRef.current = IDLE;
    viewportRef.current?.classList.remove('panning');
    viewportRef.current?.classList.remove('suppress-selection-handles');
    if (mode.kind === 'pan') {
      setWorldWillChange(worldRef.current, false);
      commitCamera(cameraRef.current);
    } else if (mode.kind === 'drag') {
      hideGuides();
      clearDragEls(mode.els);
    } else if (mode.kind === 'marquee' && marqueeRef.current) {
      marqueeRef.current.style.display = 'none';
    } else if (mode.kind === 'resize') {
      applyResizeStyle(mode.el, mode.start, mode.box);
      if (mode.overlay) applyResizeStyle(mode.overlay, mode.start, mode.box);
    } else if (mode.kind === 'lineEndpoint') {
      applyLineGeometry(mode.el, mode.start);
      showOverlay(mode.overlay);
    } else if (mode.kind === 'rotate') {
      const t = mode.startRot ? `rotate(${mode.startRot}rad)` : '';
      mode.el.style.transform = t;
      if (mode.overlay) mode.overlay.style.transform = t;
    }
  }, [commitCamera, hideGuides]);

  const onPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const mode = modeRef.current;
      // Editing outlives a pointerup (the user is still typing); don't reset.
      if (mode.kind === 'editing') return;

      if (e.pointerType === 'touch') touchPointersRef.current.delete(e.pointerId);
      // A finger lifting ends the pinch (commit the camera it produced).
      if (mode.kind === 'pinch') {
        modeRef.current = IDLE;
        endGesture(e);
        commitCamera(cameraRef.current);
        return;
      }

      modeRef.current = IDLE;
      endGesture(e);

      if (mode.kind === 'pan') {
        setWorldWillChange(worldRef.current, false);
        commitCamera(cameraRef.current);
        return;
      }

      if (mode.kind === 'resize') {
        const { wx, wy } = screenToWorldAt(e.clientX, e.clientY);
        const g = computeResizeRotated(mode, wx - mode.startWx, wy - mode.startWy);
        const moved =
          Math.abs(g.x - mode.start.x) > RESIZE_EPSILON ||
          Math.abs(g.y - mode.start.y) > RESIZE_EPSILON ||
          Math.abs(g.w - mode.start.w) > RESIZE_EPSILON ||
          (mode.box && Math.abs(g.h - mode.start.h) > RESIZE_EPSILON);
        if (!moved) {
          // A click on a handle with no real drag: restore the live geometry.
          applyResizeStyle(mode.el, mode.start, mode.box);
          if (mode.overlay) applyResizeStyle(mode.overlay, mode.start, mode.box);
          return;
        }
        // Commit synchronously so React re-renders the object at its new geometry
        // (it owns left/top/width/height) before we leave the gesture — the
        // imperative styles we wrote match the model, so there is no snap. Text
        // also commits y (rotation can shift it; for unrotated text y is a no-op).
        flushSync(() => {
          dispatcher.dispatch(
            mode.box
              ? { kind: 'resizeObject', id: mode.id, x: g.x, y: g.y, w: g.w, h: g.h }
              : { kind: 'resizeObject', id: mode.id, x: g.x, y: g.y, w: g.w },
          );
        });
        return;
      }

      if (mode.kind === 'lineEndpoint') {
        const { wx, wy } = screenToWorldAt(e.clientX, e.clientY);
        const g = lineEndpointGeometry(mode, wx - mode.startWx, wy - mode.startWy);
        const moved =
          mode.endpoint === 'start'
            ? Math.abs(g.x1 - mode.start.x1) > RESIZE_EPSILON || Math.abs(g.y1 - mode.start.y1) > RESIZE_EPSILON
            : Math.abs(g.x2 - mode.start.x2) > RESIZE_EPSILON || Math.abs(g.y2 - mode.start.y2) > RESIZE_EPSILON;
        if (!moved) {
          applyLineGeometry(mode.el, mode.start);
          showOverlay(mode.overlay);
          return;
        }
        flushSync(() => {
          dispatcher.dispatch({
            kind: 'setLineEndpoint',
            id: mode.id,
            endpoint: mode.endpoint,
            x: mode.endpoint === 'start' ? g.x1 : g.x2,
            y: mode.endpoint === 'start' ? g.y1 : g.y2,
          });
        });
        showOverlay(mode.overlay);
        return;
      }

      if (mode.kind === 'rotate') {
        const { wx, wy } = screenToWorldAt(e.clientX, e.clientY);
        const rot = rotateAngle(mode, wx, wy, e.shiftKey);
        // A click on the knob with no real turn is not a command — leave the
        // model alone (and don't push a no-op undo step that would swallow the
        // straighten-on-double-click).
        if (Math.abs(rot - mode.startRot) > ROT_EPS) {
          flushSync(() => {
            dispatcher.dispatch({ kind: 'rotateObject', id: mode.id, rotation: rot });
          });
        }
        // Sync the live transform to the committed rotation. React omits
        // `transform` when rotation is 0, so it won't clear an imperative
        // rotate() set during the gesture — do it ourselves so a stale angle
        // can't linger on an object rotated back to 0.
        const t = rot ? `rotate(${rot}rad)` : '';
        mode.el.style.transform = t;
        if (mode.overlay) mode.overlay.style.transform = t;
        return;
      }

      if (mode.kind === 'marquee') {
        const m = marqueeRef.current;
        if (m) m.style.display = 'none';
        // A click on empty space (no real drag) is a deselect, not a marquee.
        if (
          Math.abs(mode.curSx - mode.startSx) < MARQUEE_CLICK_THRESHOLD &&
          Math.abs(mode.curSy - mode.startSy) < MARQUEE_CLICK_THRESHOLD
        ) {
          commitSelection(mode.additive ? new Set(mode.base) : new Set());
          return;
        }
        // Convert the screen-space rect to world coords, then intersect.
        const a = screenToWorld(mode.startSx, mode.startSy, cameraRef.current);
        const b = screenToWorld(mode.curSx, mode.curSy, cameraRef.current);
        const rect = {
          x: Math.min(a.wx, b.wx),
          y: Math.min(a.wy, b.wy),
          w: Math.abs(a.wx - b.wx),
          h: Math.abs(a.wy - b.wy),
        };
        const hits = expandGroups(snapshotRef.current, selectByMarquee(snapshotRef.current, rect));
        commitSelection(mode.additive ? new Set([...mode.base, ...hits]) : hits);
        return;
      }

      if (mode.kind === 'drag') {
        hideGuides();
        const { wx, wy } = screenToWorldAt(e.clientX, e.clientY);
        const rawDx = wx - mode.startWx;
        const rawDy = wy - mode.startWy;
        // A click (no meaningful move) is not a command — leave the model alone.
        // The click test uses the RAW delta so a tiny snap can't promote a click
        // into a move.
        if (Math.abs(rawDx) < DRAG_THRESHOLD && Math.abs(rawDy) < DRAG_THRESHOLD) {
          clearDragEls(mode.els);
          return;
        }
        // Commit the SNAPPED delta (matches the live preview), synchronously so
        // React updates each object's left/top BEFORE we clear the live transform
        // — otherwise there's a one-frame snap back.
        const snapped = computeSnap(mode, rawDx, rawDy, cameraRef.current.k);
        flushSync(() => {
          dispatcher.dispatch({ kind: 'moveObjects', ids: mode.ids, dx: snapped.dx, dy: snapped.dy });
        });
        clearDragEls(mode.els);
        return;
      }
    },
    [commitCamera, commitSelection, dispatcher, endGesture, hideGuides, screenToWorldAt],
  );

  const onPointerCancel = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (modeRef.current.kind === 'editing') return; // editing survives a cancel
      if (e.pointerType === 'touch') touchPointersRef.current.delete(e.pointerId);
      if (modeRef.current.kind === 'pinch') {
        modeRef.current = IDLE;
        commitCamera(cameraRef.current);
        endGesture(e);
        return;
      }
      discardGesture();
      endGesture(e); // release pointer capture
    },
    [commitCamera, discardGesture, endGesture],
  );

  // Suppress the native context menu over the canvas (right-click is reserved).
  const onContextMenu = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
  }, []);

  // --- Wheel: plain scroll pans, ctrl/cmd+scroll zooms at the cursor --------
  //
  // One native non-passive listener does preventDefault + the camera math +
  // the imperative transform write. The React onWheel is intentionally absent
  // (it is passive and can't preventDefault, and would imply a per-tick render).
  // The camera is committed on a trailing timer so a wheel burst re-renders at
  // most once. Wheel is ignored entirely while a gesture/edit is in progress
  // (mixing a mid-drag zoom with the drag's captured start coordinates would
  // corrupt the delta).

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;

    const onWheel = (e: WheelEvent): void => {
      // While editing, a wheel OVER THE EDITOR scrolls the editor's own overflow
      // (don't preventDefault); a wheel over the canvas still pans/zooms, so the
      // canvas isn't frozen during editing.
      const editing = modeRef.current.kind === 'editing';
      if (editing && e.target instanceof Element && e.target.closest('[data-editing="true"]')) return;
      e.preventDefault(); // always — the canvas is never a scrollable page
      rememberPointerScreen(e.clientX, e.clientY);
      // Block pan/zoom only during an active POINTER gesture (captured coords);
      // editing is fine to pan/zoom around.
      if (!editing && modeRef.current.kind !== 'idle') return;

      const cam = cameraRef.current;
      let next: Camera;
      if (e.ctrlKey || e.metaKey) {
        const factor = Math.exp(-e.deltaY * 0.0015);
        next = zoomAtCursor({ sx: e.clientX, sy: e.clientY }, clampZoom(cam.k * factor), cam);
      } else {
        next = { ...cam, x: cam.x - e.deltaX, y: cam.y - e.deltaY };
      }
      cameraRef.current = next;
      setWorldWillChange(worldRef.current, true);
      applyCameraToDom(worldRef.current, viewportRef.current, next);

      // Trailing commit: collapse a burst of wheel ticks into one re-render.
      if (wheelCommitRef.current) clearTimeout(wheelCommitRef.current);
      wheelCommitRef.current = setTimeout(() => {
        wheelCommitRef.current = null;
        commitCamera(cameraRef.current);
        setWorldWillChange(worldRef.current, false);
      }, WHEEL_COMMIT_DELAY);
    };

    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      vp.removeEventListener('wheel', onWheel);
      if (wheelCommitRef.current) {
        clearTimeout(wheelCommitRef.current);
        wheelCommitRef.current = null;
        setWorldWillChange(worldRef.current, false);
      }
    };
  }, [commitCamera, rememberPointerScreen]);

  // --- Keyboard: space (pan), undo/redo, delete ---------------------------

  useEffect(() => {
    const isEditable = (t: EventTarget | null): boolean =>
      t instanceof HTMLElement &&
      (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);

    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.code === 'Space') {
        if (isEditable(e.target)) return;
        e.preventDefault();
        spaceRef.current = true;
        setSpaceHeld(true);
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      // While editing text/formula, let the editor own undo/redo + delete.
      if (isEditable(e.target)) return;
      if (mod && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        if (e.shiftKey) dispatcher.redo();
        else dispatcher.undo();
        return;
      }
      if (mod && e.key === 'y') {
        e.preventDefault();
        dispatcher.redo();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectionRef.current.size === 0) return;
        e.preventDefault();
        const ids = [...selectionRef.current];
        dispatcher.dispatch({ kind: 'removeObjects', ids });
        commitSelection(new Set());
        return;
      }
      // Grouping: Ctrl/Cmd+G groups the selection; add Shift to ungroup.
      if (mod && (e.key === 'g' || e.key === 'G')) {
        if (selectionRef.current.size === 0) return;
        e.preventDefault();
        const ids = [...selectionRef.current];
        if (e.shiftKey) dispatcher.dispatch({ kind: 'ungroup', ids });
        else if (ids.length >= 2) dispatcher.dispatch({ kind: 'group', ids, groupId: nanoid() });
        return;
      }
      // z-order: ] forward / [ backward; add Shift for to-front / to-back. Use
      // e.code (layout-independent) so Shift+] still resolves to the bracket key.
      if ((e.code === 'BracketRight' || e.code === 'BracketLeft') && !mod) {
        if (selectionRef.current.size === 0) return;
        e.preventDefault();
        const ids = [...selectionRef.current];
        const right = e.code === 'BracketRight';
        const placement = right
          ? e.shiftKey
            ? 'front'
            : 'forward'
          : e.shiftKey
            ? 'back'
            : 'backward';
        dispatcher.dispatch({ kind: 'reorderObjects', ids, placement });
        return;
      }
      // Enter / F2 edits the single selected text/formula (keyboard counterpart
      // to double-click). Plain Enter only — modified Enter is left for shortcuts.
      if ((e.key === 'Enter' && !e.shiftKey && !mod) || e.key === 'F2') {
        if (selectionRef.current.size !== 1) return;
        const id = [...selectionRef.current][0];
        const obj = snapshotRef.current.objects.get(id);
        if (obj && (obj.type === 'text' || obj.type === 'formula')) {
          e.preventDefault();
          beginEdit(id, false);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent): void => {
      if (e.code === 'Space') {
        spaceRef.current = false;
        setSpaceHeld(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [dispatcher, beginEdit, commitSelection]);

  // Clear a stuck Space modifier if the window loses focus mid-press (the keyup
  // would never fire on this window). Also recover any in-flight gesture (pan is
  // committed; drag/marquee discarded) so the imperative DOM state isn't left
  // dangling and wheel isn't left suppressed.
  useEffect(() => {
    const onBlur = (): void => {
      if (spaceRef.current) {
        spaceRef.current = false;
        setSpaceHeld(false);
      }
      touchPointersRef.current.clear();
      discardGesture();
    };
    window.addEventListener('blur', onBlur);
    return () => window.removeEventListener('blur', onBlur);
  }, [discardGesture]);

  // --- Object clipboard: copy/cut selected objects through the model --------
  //
  // Non-editing object selection must not fall through to the browser's text
  // selection clipboard. Text/formula editors still own their native clipboard.
  useEffect(() => {
    const isEditable = (t: EventTarget | null): boolean =>
      t instanceof HTMLElement &&
      (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);

    const writeSelectedObjects = (e: ClipboardEvent): Obj[] | null => {
      if (modeRef.current.kind === 'editing' || isEditable(e.target)) return null;
      if (selectionRef.current.size === 0 || !e.clipboardData) return null;
      const objects = selectedObjectsForClipboard(snapshotRef.current, selectionRef.current);
      if (objects.length === 0) return null;
      e.preventDefault();
      e.clipboardData.setData(OBJECT_CLIPBOARD_MIME, serializeObjectClipboard(objects));
      e.clipboardData.setData('text/plain', objectClipboardPlainText(objects));
      return objects;
    };

    const onCopy = (e: ClipboardEvent): void => {
      writeSelectedObjects(e);
    };

    const onCut = (e: ClipboardEvent): void => {
      const objects = writeSelectedObjects(e);
      if (!objects) return;
      dispatcher.dispatch({ kind: 'removeObjects', ids: objects.map((obj) => obj.id) });
      commitSelection(new Set());
    };

    window.addEventListener('copy', onCopy);
    window.addEventListener('cut', onCut);
    return () => {
      window.removeEventListener('copy', onCopy);
      window.removeEventListener('cut', onCut);
    };
  }, [dispatcher, commitSelection]);

  // --- Paste: drop clipboard content as a new object at the cursor ------------
  //
  // Tessera object payloads paste as cloned model objects. Otherwise,
  // normalizePaste turns a pure-LaTeX clipboard into a formula and rich text /
  // markdown into a styled text object. Editors handle their own paste, so this
  // only fires when the canvas itself has focus.
  useEffect(() => {
    const isEditable = (t: EventTarget | null): boolean =>
      t instanceof HTMLElement &&
      (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);

    const onPaste = (e: ClipboardEvent): void => {
      if (modeRef.current.kind === 'editing' || isEditable(e.target)) return;
      const objectPayload = e.clipboardData?.getData(OBJECT_CLIPBOARD_MIME) ?? '';
      const copiedObjects = parseObjectClipboard(objectPayload);
      if (copiedObjects && copiedObjects.length > 0) {
        e.preventDefault();
        const pasted = cloneObjectsForPasteAt(copiedObjects, pasteWorldAnchor());
        dispatcher.dispatch({ kind: 'addObjects', objs: pasted });
        commitSelection(new Set(pasted.map((obj) => obj.id)));
        return;
      }
      const text = e.clipboardData?.getData('text/plain') ?? '';
      const html = e.clipboardData?.getData('text/html') ?? '';
      if (!text && !html) return;
      e.preventDefault();
      const { wx, wy } = pasteWorldAnchor();
      // Normalize clipboard content into our schema: a pure-LaTeX paste becomes a
      // formula; rich text / markdown becomes a styled text object (with inline math).
      const result = normalizePaste(text, html);
      if (result.kind === 'formula') {
        const id = nanoid();
        dispatcher.dispatch({
          kind: 'addObject',
          obj: {
            id,
            type: 'formula',
            x: wx,
            y: wy,
            w: PASTE_FORMULA_W,
            latex: result.latex,
          },
        });
        commitSelection(new Set([id]));
      } else {
        const id = nanoid();
        dispatcher.dispatch({
          kind: 'addObject',
          obj: {
            id,
            type: 'text',
            x: wx,
            y: wy,
            w: PASTE_TEXT_W,
            content: result.content,
          },
        });
        commitSelection(new Set([id]));
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [dispatcher, commitSelection, pasteWorldAnchor]);

  // --- Toolbar actions -----------------------------------------------------

  const resetZoom = useCallback(() => commitCamera(IDENTITY_CAMERA), [commitCamera]);

  const deleteSelection = useCallback(() => {
    if (selectionRef.current.size === 0) return;
    const ids = [...selectionRef.current];
    dispatcher.dispatch({ kind: 'removeObjects', ids });
    commitSelection(new Set());
  }, [dispatcher, commitSelection]);

  const reorderSelection = useCallback(
    (placement: 'front' | 'back' | 'forward' | 'backward') => {
      const ids = [...selectionRef.current];
      if (ids.length === 0) return;
      dispatcher.dispatch({ kind: 'reorderObjects', ids, placement });
    },
    [dispatcher],
  );

  const groupSelection = useCallback(() => {
    const ids = [...selectionRef.current];
    if (ids.length < 2) return; // a group needs at least two objects
    dispatcher.dispatch({ kind: 'group', ids, groupId: nanoid() });
  }, [dispatcher]);

  const ungroupSelection = useCallback(() => {
    const ids = [...selectionRef.current];
    if (ids.length === 0) return;
    dispatcher.dispatch({ kind: 'ungroup', ids });
  }, [dispatcher]);

  // Replace the selection with a given set of ids (e.g. select a freshly created
  // document group). Routed through commitSelection so it stays UI-only state.
  const selectObjects = useCallback(
    (ids: Id[]) => {
      commitSelection(new Set(ids));
    },
    [commitSelection],
  );

  // Auto-organize into a tidy grid. Scope = the current selection (expanded to
  // whole groups) when 2+ are selected, otherwise every object. One undo step.
  const organize = useCallback(() => {
    const sel = selectionRef.current;
    const scope = sel.size >= 2 ? expandGroups(snapshotRef.current, sel) : undefined;
    const moves = computeOrganize(snapshotRef.current, scope);
    if (moves.length === 0) return;
    dispatcher.dispatch({ kind: 'moveObjectsBy', moves });
  }, [dispatcher]);

  return {
    camera,
    selection,
    spaceHeld,
    editingId,
    editingIsNew,
    commitEditRef,
    viewportRef,
    worldRef,
    marqueeRef,
    handlesRef,
    vGuideRef,
    hGuideRef,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onDoubleClick,
      onContextMenu,
    },
    beginEdit,
    startResize,
    startLineEndpoint,
    startRotate,
    resetRotation,
    handleExit,
    resetZoom,
    deleteSelection,
    reorderSelection,
    groupSelection,
    ungroupSelection,
    organize,
    selectObjects,
  };
}

// World-space spacing of the background grid dots at zoom 1 (screen px between
// dots scales with the camera). Kept in sync with the CSS `background-size`
// default on `.viewport`.
const GRID_WORLD = 32;

// Apply the camera to the DOM imperatively: the world transform AND the
// world-anchored dot grid. The grid is a viewport background whose size tracks
// zoom and whose position tracks the camera translation, so a dot at world x is
// drawn at `x * k + cam.x` — exactly where objects land, keeping the grid pinned
// under the cursor through zoom. Pure DOM writes (no React), so it is safe to
// call from the pan/wheel hot path as well as the commit effect.
function applyCameraToDom(
  world: HTMLElement | null,
  viewport: HTMLElement | null,
  cam: Camera,
): void {
  if (world) world.style.transform = worldTransformCss(cam);
  if (viewport) {
    const spacing = GRID_WORLD * cam.k;
    viewport.style.backgroundSize = `${spacing}px ${spacing}px`;
    viewport.style.backgroundPosition = `${cam.x}px ${cam.y}px`;
  }
}

function setWorldWillChange(world: HTMLElement | null, active: boolean): void {
  if (world) world.style.willChange = active ? 'transform' : '';
}

function isScreenPointInside(viewport: HTMLElement | null, p: { sx: number; sy: number }): boolean {
  if (!viewport) return false;
  const r = viewport.getBoundingClientRect();
  return p.sx >= r.left && p.sx <= r.right && p.sy >= r.top && p.sy <= r.bottom;
}

function sameSelection(a: ReadonlySet<Id>, b: ReadonlySet<Id>): boolean {
  if (a.size !== b.size) return false;
  for (const id of a) if (!b.has(id)) return false;
  return true;
}

// Geometry of one object during a resize. Returns the new {x,y,w,h} given the
// dragged handle, the start geometry, and the world-space pointer delta. Width
// and (for boxes) height are clamped to a minimum; the opposite edge stays
// pinned (dragging the west edge moves x and shrinks w, keeping the east edge).
function computeResize(
  mode: { handle: HandleDir; start: { x: number; y: number; w: number; h: number }; box: boolean },
  dwx: number,
  dwy: number,
): { x: number; y: number; w: number; h: number } {
  const { handle, start, box } = mode;
  const minW = box ? MIN_BOX : MIN_TEXT_W;
  let { x, y, w, h } = start;
  if (handle.includes('e')) {
    w = Math.max(minW, start.w + dwx);
  } else if (handle.includes('w')) {
    w = Math.max(minW, start.w - dwx);
    x = start.x + (start.w - w);
  }
  if (box) {
    if (handle.includes('s')) {
      h = Math.max(MIN_BOX, start.h + dwy);
    } else if (handle.includes('n')) {
      h = Math.max(MIN_BOX, start.h - dwy);
      y = start.y + (start.h - h);
    }
  }
  return { x, y, w, h };
}

// Write resize geometry to a live element's React-owned layout styles. left/top/
// width are always set (text needs top too: under rotation, a width change shifts
// its world y); height is set only for boxes (text height is content-driven). A
// later React render restores ownership with matching model values, so there is no
// snap-back. The element's rotate() transform is left untouched.
function applyResizeStyle(
  el: HTMLElement,
  g: { x: number; y: number; w: number; h: number },
  box: boolean,
): void {
  el.style.left = `${g.x}px`;
  el.style.top = `${g.y}px`;
  el.style.width = `${g.w}px`;
  if (box) el.style.height = `${g.h}px`;
}

// Compose a drag's translate with the element's own rotation (read from data-rot),
// so dragging a rotated object keeps its angle. Non-rotated elements get a plain
// translate.
function dragTransform(el: TransformableElement, dx: number, dy: number): string {
  const rot = Number(el.getAttribute('data-rot')) || 0;
  return rot ? `translate(${dx}px, ${dy}px) rotate(${rot}rad)` : `translate(${dx}px, ${dy}px)`;
}

// New rotation (rad) for a rotate gesture: start rotation plus the angular change
// of the pointer about the object center. Shift snaps to 15° increments. A result
// within ROT_EPS of 0 is snapped to exactly 0 so the model stores a clean value
// (and the render layer omits `transform`) rather than a floating-point smear.
const ROT_EPS = 1e-4; // rad — ~0.006°, imperceptible
function rotateAngle(
  mode: { cx: number; cy: number; startAngle: number; startRot: number },
  wx: number,
  wy: number,
  snap: boolean,
): number {
  let rot = mode.startRot + (Math.atan2(wy - mode.cy, wx - mode.cx) - mode.startAngle);
  if (snap) {
    const step = Math.PI / 12; // 15°
    rot = Math.round(rot / step) * step;
  }
  if (Math.abs(rot) < ROT_EPS) rot = 0;
  return rot;
}

// Resize that respects rotation: project the world-space pointer delta into the
// object's local axes, resize there (computeResize), then place the box so the
// anchor — the corner/edge opposite the dragged handle — stays fixed in world
// space. Reduces to computeResize when rotation is 0.
function computeResizeRotated(
  mode: {
    handle: HandleDir;
    start: { x: number; y: number; w: number; h: number };
    box: boolean;
    rot: number;
  },
  dwx: number,
  dwy: number,
): { x: number; y: number; w: number; h: number } {
  if (!mode.rot) return computeResize(mode, dwx, dwy);
  const { handle, start, box, rot } = mode;
  const cosN = Math.cos(-rot);
  const sinN = Math.sin(-rot);
  const g = computeResize(mode, dwx * cosN - dwy * sinN, dwx * sinN + dwy * cosN);
  // Sign of the fixed anchor relative to center along each local axis.
  const sx = handle.includes('e') ? -1 : handle.includes('w') ? 1 : 0;
  const sy = box ? (handle.includes('s') ? -1 : handle.includes('n') ? 1 : 0) : 0;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  // World position of the anchor before the resize.
  const c0x = start.x + start.w / 2;
  const c0y = start.y + start.h / 2;
  const fx0 = (sx * start.w) / 2;
  const fy0 = (sy * start.h) / 2;
  const ax = c0x + (fx0 * cos - fy0 * sin);
  const ay = c0y + (fx0 * sin + fy0 * cos);
  // New center so the anchor maps back to the same world point.
  const fx1 = (sx * g.w) / 2;
  const fy1 = (sy * g.h) / 2;
  const c1x = ax - (fx1 * cos - fy1 * sin);
  const c1y = ay - (fx1 * sin + fy1 * cos);
  return { x: c1x - g.w / 2, y: c1y - g.h / 2, w: g.w, h: g.h };
}

// Clear the live drag styles on each element: drop the compositor-layer hint and
// restore the transform to the object's OWN rotation (read from data-rot) rather
// than blanking it — blanking would drop a rotated object's angle until React's
// next render (React only re-emits `transform` when rotation is nonzero).
function clearDragEls(els: TransformableElement[]): void {
  for (const el of els) {
    const rot = Number(el.getAttribute('data-rot')) || 0;
    el.style.transform = rot ? `rotate(${rot}rad)` : '';
    el.style.willChange = '';
  }
}

function lineEndpointGeometry(
  mode: { endpoint: LineEndpoint; start: LineGeometry },
  dx: number,
  dy: number,
): LineGeometry {
  return mode.endpoint === 'start'
    ? { ...mode.start, x1: mode.start.x1 + dx, y1: mode.start.y1 + dy }
    : { ...mode.start, x2: mode.start.x2 + dx, y2: mode.start.y2 + dy };
}

function applyLineGeometry(el: SVGSVGElement, g: LineGeometry): void {
  const minX = Math.min(g.x1, g.x2);
  const minY = Math.min(g.y1, g.y2);
  const w = Math.max(1, Math.abs(g.x2 - g.x1));
  const h = Math.max(1, Math.abs(g.y2 - g.y1));
  const lx1 = g.x1 - minX;
  const ly1 = g.y1 - minY;
  const lx2 = g.x2 - minX;
  const ly2 = g.y2 - minY;
  el.style.left = `${minX}px`;
  el.style.top = `${minY}px`;
  el.style.width = `${w}px`;
  el.style.height = `${h}px`;
  el.setAttribute('width', String(w));
  el.setAttribute('height', String(h));
  el.setAttribute('viewBox', `0 0 ${w} ${h}`);
  for (const line of el.querySelectorAll('line')) {
    line.setAttribute('x1', String(lx1));
    line.setAttribute('y1', String(ly1));
    line.setAttribute('x2', String(lx2));
    line.setAttribute('y2', String(ly2));
  }
}

function showOverlay(overlay: HTMLElement | null): void {
  if (overlay) overlay.style.display = '';
}

// Precompute snap geometry at drag start: the dragged union's edges and the
// candidate snap edges of every other object. Done once (not per move) since
// neither set changes during a drag.
function buildSnapData(
  snapshot: Snapshot,
  ids: Id[],
): { baseX: number[]; baseY: number[]; staticX: number[]; staticY: number[] } {
  const dragged = new Set(ids);
  let l = Infinity,
    t = Infinity,
    r = -Infinity,
    b = -Infinity;
  for (const id of ids) {
    const o = snapshot.objects.get(id);
    if (!o) continue;
    const bb = objAABB(o);
    l = Math.min(l, bb.x);
    t = Math.min(t, bb.y);
    r = Math.max(r, bb.x + bb.w);
    b = Math.max(b, bb.y + bb.h);
  }
  const baseX = Number.isFinite(l) ? [l, (l + r) / 2, r] : [];
  const baseY = Number.isFinite(t) ? [t, (t + b) / 2, b] : [];
  const staticX: number[] = [];
  const staticY: number[] = [];
  snapshot.objects.forEach((o, id) => {
    if (dragged.has(id)) return;
    const bb = objAABB(o);
    staticX.push(bb.x, bb.x + bb.w / 2, bb.x + bb.w);
    staticY.push(bb.y, bb.y + bb.h / 2, bb.y + bb.h);
  });
  return { baseX, baseY, staticX, staticY };
}

// Given a raw (dx, dy), nudge it so a dragged edge/center lands on a nearby
// object's edge/center (within SNAP_PX screen px). Returns the adjusted delta and
// the world coords of any guide line to draw (null = no snap on that axis).
function computeSnap(
  data: { baseX: number[]; baseY: number[]; staticX: number[]; staticY: number[] },
  dx: number,
  dy: number,
  zoom: number,
): { dx: number; dy: number; gx: number | null; gy: number | null } {
  const threshold = SNAP_PX / zoom; // screen px -> world px
  const axis = (
    base: number[],
    statics: number[],
    delta: number,
  ): { delta: number; guide: number | null } => {
    let best = threshold;
    let cor = 0;
    let guide: number | null = null;
    for (const e of base) {
      const moved = e + delta;
      for (const s of statics) {
        const d = Math.abs(s - moved);
        if (d < best) {
          best = d;
          cor = s - moved;
          guide = s;
        }
      }
    }
    return { delta: delta + cor, guide };
  };
  const x = axis(data.baseX, data.staticX, dx);
  const y = axis(data.baseY, data.staticY, dy);
  return { dx: x.delta, dy: y.delta, gx: x.guide, gy: y.guide };
}

// Collect the live DOM elements for a set of ids (queried once at drag start).
// Pure module helper so it is referentially stable and lint-clean.
function collectEls(world: HTMLElement | null, ids: Id[]): TransformableElement[] {
  if (!world) return [];
  const els: TransformableElement[] = [];
  for (const id of ids) {
    const el = world.querySelector(`[data-id="${CSS.escape(id)}"]`);
    if (el && isTransformableElement(el)) els.push(el);
  }
  return els;
}

function isTransformableElement(el: Element): el is TransformableElement {
  return el instanceof HTMLElement || el instanceof SVGElement;
}

interface ObjectClipboardPayload {
  version: 1;
  objects: Obj[];
}

function selectedObjectsForClipboard(snapshot: Snapshot, selection: ReadonlySet<Id>): Obj[] {
  const out: Obj[] = [];
  for (const id of snapshot.z) {
    if (!selection.has(id)) continue;
    const obj = snapshot.objects.get(id);
    if (obj) out.push(obj);
  }
  return out;
}

function serializeObjectClipboard(objects: Obj[]): string {
  const payload: ObjectClipboardPayload = { version: 1, objects };
  return JSON.stringify(payload);
}

function objectClipboardPlainText(objects: Obj[]): string {
  const text = objects.map((obj) => objectPlainText(obj)).filter((s) => s.length > 0);
  if (text.length > 0) return text.join('\n');
  return `${objects.length} Tessera object${objects.length === 1 ? '' : 's'}`;
}

function objectPlainText(obj: Obj): string {
  switch (obj.type) {
    case 'text':
      return textContentFromDoc(obj.content);
    case 'formula':
      return obj.latex;
    case 'rect':
      return '[Tessera rect]';
    case 'ellipse':
      return '[Tessera ellipse]';
    case 'line':
      return '[Tessera line]';
    case 'arrow':
      return '[Tessera arrow]';
  }
}

function parseObjectClipboard(data: string): Obj[] | null {
  if (!data.trim()) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(data) as unknown;
  } catch {
    return null;
  }
  if (!isRecord(parsed) || parsed.version !== 1 || !Array.isArray(parsed.objects)) return null;
  const objects: Obj[] = [];
  for (const value of parsed.objects) {
    if (!isClipboardObj(value)) return null;
    objects.push(value);
  }
  return objects;
}

function cloneObjectsForPasteAt(objects: Obj[], anchor: { wx: number; wy: number }): Obj[] {
  const box = objectsBBox(objects);
  const dx = anchor.wx - box.x;
  const dy = anchor.wy - box.y;
  const idMap = new Map<Id, Id>();
  const groupMap = new Map<Id, Id>();
  for (const obj of objects) idMap.set(obj.id, nanoid());
  return objects.map((obj) => cloneObjForPaste(obj, idMap.get(obj.id) ?? nanoid(), groupMap, dx, dy));
}

function objectsBBox(objects: Obj[]): { x: number; y: number; w: number; h: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const obj of objects) {
    const bb = objAABB(obj);
    minX = Math.min(minX, bb.x);
    minY = Math.min(minY, bb.y);
    maxX = Math.max(maxX, bb.x + bb.w);
    maxY = Math.max(maxY, bb.y + bb.h);
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) {
    return { x: 0, y: 0, w: 0, h: 0 };
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

function cloneObjForPaste(obj: Obj, id: Id, groupMap: Map<Id, Id>, dx: number, dy: number): Obj {
  const groupId = cloneGroupId(obj.groupId, groupMap);
  switch (obj.type) {
    case 'text':
      return {
        ...obj,
        id,
        x: obj.x + dx,
        y: obj.y + dy,
        content: structuredClone(obj.content),
        groupId,
      };
    case 'rect':
      return { ...obj, id, x: obj.x + dx, y: obj.y + dy, groupId };
    case 'ellipse':
      return { ...obj, id, x: obj.x + dx, y: obj.y + dy, groupId };
    case 'formula':
      return { ...obj, id, x: obj.x + dx, y: obj.y + dy, groupId };
    case 'line':
      return {
        ...obj,
        id,
        x1: obj.x1 + dx,
        y1: obj.y1 + dy,
        x2: obj.x2 + dx,
        y2: obj.y2 + dy,
        groupId,
      };
    case 'arrow':
      return {
        ...obj,
        id,
        x1: obj.x1 + dx,
        y1: obj.y1 + dy,
        x2: obj.x2 + dx,
        y2: obj.y2 + dy,
        groupId,
      };
  }
}

function cloneGroupId(groupId: Id | undefined, groupMap: Map<Id, Id>): Id | undefined {
  if (!groupId) return undefined;
  const existing = groupMap.get(groupId);
  if (existing) return existing;
  const next = nanoid();
  groupMap.set(groupId, next);
  return next;
}

function isClipboardObj(value: unknown): value is Obj {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.type !== 'string' ||
    !isOptionalString(value.groupId)
  ) {
    return false;
  }
  switch (value.type) {
    case 'text':
      return (
        hasFiniteNumbers(value, 'x', 'y', 'w') &&
        isOptionalFiniteNumber(value.rotation) &&
        isTextContent(value.content)
      );
    case 'rect':
    case 'ellipse':
      return (
        hasFiniteNumbers(value, 'x', 'y', 'w', 'h') &&
        isOptionalFiniteNumber(value.rotation) &&
        typeof value.stroke === 'string' &&
        typeof value.fill === 'string'
      );
    case 'line':
    case 'arrow':
      return hasFiniteNumbers(value, 'x1', 'y1', 'x2', 'y2') && typeof value.stroke === 'string';
    case 'formula':
      return (
        hasFiniteNumbers(value, 'x', 'y', 'w') &&
        isOptionalFiniteNumber(value.rotation) &&
        typeof value.latex === 'string'
      );
    default:
      return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasFiniteNumbers(value: Record<string, unknown>, ...keys: string[]): boolean {
  return keys.every((key) => typeof value[key] === 'number' && Number.isFinite(value[key]));
}

function isOptionalFiniteNumber(value: unknown): boolean {
  return value === undefined || (typeof value === 'number' && Number.isFinite(value));
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === 'string';
}
