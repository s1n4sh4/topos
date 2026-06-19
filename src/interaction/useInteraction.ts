import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { nanoid } from 'nanoid';
import type { CommandDispatcher } from '../commands/dispatch';
import type { Id, Snapshot } from '../model/types';
import { textDocFromString } from '../model/textContent';
import type { Camera } from '../camera/types';
import { IDENTITY_CAMERA } from '../camera/types';
import { clampZoom, screenToWorld, worldTransformCss, zoomAtCursor } from '../camera/transform';
import { hitTest, selectByMarquee, selectOne, toggleSelection } from './selection';
import { IDLE, type PointerMode } from './state-machine';

// A click/drag smaller than this is inert (treated as a click, not a gesture).
// The drag branch compares WORLD px; the marquee branch compares SCREEN px
// (marquee is tracked in screen coords) — both at 3 is fine, kept explicit.
const DRAG_THRESHOLD = 3; // world px
const MARQUEE_CLICK_THRESHOLD = 3; // screen px
const WHEEL_COMMIT_DELAY = 100; // ms — trailing commit so a wheel burst = one re-render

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

  // Trailing-commit timer for wheel gestures (see onWheel).
  const wheelCommitRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The active editor registers its "commit + exit" function here so a
  // pointerdown outside the editor can flush the edit before exiting.
  const commitEditRef = useRef<(() => void) | null>(null);

  cameraRef.current = camera;
  selectionRef.current = selection;
  snapshotRef.current = snapshot;

  // Apply the world transform from the committed camera. This is the ONLY
  // React-driven write of the world transform; the imperative pan/wheel hot
  // paths write the same element.style.transform directly and win during a
  // gesture (this effect does not re-run mid-gesture because `camera` does not
  // change until commit).
  useEffect(() => {
    if (worldRef.current) worldRef.current.style.transform = worldTransformCss(camera);
  }, [camera]);

  // Commit a new camera: update the ref (so handlers see it) and trigger the
  // one re-render that syncs the toolbar % and the world-transform effect.
  const commitCamera = useCallback((cam: Camera) => {
    cameraRef.current = cam;
    setCamera(cam);
  }, []);

  const screenToWorldAt = useCallback((sx: number, sy: number) => {
    return screenToWorld(sx, sy, cameraRef.current);
  }, []);

  // Begin a camera pan from a pointerdown.
  const startPan = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    viewportRef.current?.setPointerCapture(e.pointerId);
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
    if (!(target instanceof HTMLElement)) return null;
    const el = target.closest('[data-id]');
    return el?.getAttribute('data-id') ?? null;
  }, []);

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
      // NOTE: we hit-test by coordinates, not e.target. The first pointerdown of
      // a double-click calls setPointerCapture on the viewport, which (per spec)
      // retargets the resulting dblclick to the viewport element — so e.target
      // is unreliable here. Coordinate hit-test is robust to that.
      const { wx, wy } = screenToWorld(e.clientX, e.clientY, cameraRef.current);
      const id = hitTest(snapshotRef.current, wx, wy);
      if (id) {
        // Double-click an object: edit it (only text/formula have editors).
        const obj = snapshotRef.current.objects.get(id);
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
    [beginEdit, dispatcher],
  );

  // --- Pointer handlers (attached to the viewport) -------------------------

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      // While editing, a click inside the editing object stays in the editor; a
      // click anywhere else flushes the edit and consumes this click.
      if (modeRef.current.kind === 'editing') {
        if (objectAt(e.target) === modeRef.current.id) return;
        endEdit();
        return;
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
          // Shift-click toggles membership; no drag starts.
          setSelection(toggleSelection(selectionRef.current, id));
          modeRef.current = IDLE;
          return;
        }
        // Plain click on an object: drag the selection. If the target isn't
        // already selected, it becomes a solo selection first.
        const sel = selectionRef.current;
        const ids = sel.has(id) ? [...sel] : [id];
        if (!sel.has(id)) setSelection(selectOne(id));
        const els = collectEls(worldRef.current, ids);
        viewportRef.current?.setPointerCapture(e.pointerId);
        const { wx, wy } = screenToWorldAt(sx, sy);
        modeRef.current = { kind: 'drag', startWx: wx, startWy: wy, ids, els };
        return;
      }

      // Empty space: marquee. Shift adds to the current selection.
      const additive = e.shiftKey;
      const base = additive ? new Set(selectionRef.current) : new Set<Id>();
      if (!additive) setSelection(new Set());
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
    [endEdit, objectAt, screenToWorldAt, startPan],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const mode = modeRef.current;
      const sx = e.clientX;
      const sy = e.clientY;

      if (mode.kind === 'pan') {
        const cam = {
          ...mode.camStart,
          x: mode.camStart.x + (sx - mode.startSx),
          y: mode.camStart.y + (sy - mode.startSy),
        };
        cameraRef.current = cam;
        const world = worldRef.current;
        if (world) world.style.transform = worldTransformCss(cam);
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
        const dx = wx - mode.startWx;
        const dy = wy - mode.startWy;
        const t = `translate(${dx}px, ${dy}px)`;
        for (const el of mode.els) el.style.transform = t;
        return;
      }
    },
    [screenToWorldAt],
  );

  // Shared cleanup for pointerup / pointercancel: release capture + panning
  // class. Mode-specific commit/discard is handled by the caller.
  const endGesture = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    viewportRef.current?.classList.remove('panning');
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
    if (mode.kind === 'pan') {
      commitCamera(cameraRef.current);
    } else if (mode.kind === 'drag') {
      for (const el of mode.els) el.style.transform = '';
    } else if (mode.kind === 'marquee' && marqueeRef.current) {
      marqueeRef.current.style.display = 'none';
    }
  }, [commitCamera]);

  const onPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const mode = modeRef.current;
      // Editing outlives a pointerup (the user is still typing); don't reset.
      if (mode.kind === 'editing') return;
      modeRef.current = IDLE;
      endGesture(e);

      if (mode.kind === 'pan') {
        commitCamera(cameraRef.current);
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
          setSelection(mode.additive ? new Set(mode.base) : new Set());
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
        const hits = selectByMarquee(snapshotRef.current, rect);
        setSelection(mode.additive ? new Set([...mode.base, ...hits]) : hits);
        return;
      }

      if (mode.kind === 'drag') {
        const { wx, wy } = screenToWorldAt(e.clientX, e.clientY);
        const dx = wx - mode.startWx;
        const dy = wy - mode.startWy;
        // A click (no meaningful move) is not a command — leave the model alone.
        if (Math.abs(dx) < DRAG_THRESHOLD && Math.abs(dy) < DRAG_THRESHOLD) {
          for (const el of mode.els) el.style.transform = '';
          return;
        }
        // Commit synchronously so React updates each object's left/top BEFORE
        // we clear the live transform — otherwise there's a one-frame snap back.
        flushSync(() => {
          dispatcher.dispatch({ kind: 'moveObjects', ids: mode.ids, dx, dy });
        });
        for (const el of mode.els) el.style.transform = '';
        return;
      }
    },
    [commitCamera, dispatcher, endGesture, screenToWorldAt],
  );

  const onPointerCancel = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (modeRef.current.kind === 'editing') return; // editing survives a cancel
      discardGesture();
      endGesture(e); // release pointer capture
    },
    [discardGesture, endGesture],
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
      e.preventDefault(); // always — the canvas is never a scrollable page
      if (modeRef.current.kind !== 'idle') return; // A2: no mid-gesture zoom/pan

      const cam = cameraRef.current;
      let next: Camera;
      if (e.ctrlKey || e.metaKey) {
        const factor = Math.exp(-e.deltaY * 0.0015);
        next = zoomAtCursor({ sx: e.clientX, sy: e.clientY }, clampZoom(cam.k * factor), cam);
      } else {
        next = { ...cam, x: cam.x - e.deltaX, y: cam.y - e.deltaY };
      }
      cameraRef.current = next;
      if (worldRef.current) worldRef.current.style.transform = worldTransformCss(next);

      // Trailing commit: collapse a burst of wheel ticks into one re-render.
      if (wheelCommitRef.current) clearTimeout(wheelCommitRef.current);
      wheelCommitRef.current = setTimeout(() => {
        wheelCommitRef.current = null;
        commitCamera(cameraRef.current);
      }, WHEEL_COMMIT_DELAY);
    };

    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      vp.removeEventListener('wheel', onWheel);
      if (wheelCommitRef.current) {
        clearTimeout(wheelCommitRef.current);
        wheelCommitRef.current = null;
      }
    };
  }, [commitCamera]);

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
        setSelection(new Set());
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
  }, [dispatcher]);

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
      discardGesture();
    };
    window.addEventListener('blur', onBlur);
    return () => window.removeEventListener('blur', onBlur);
  }, [discardGesture]);

  // --- Paste: drop clipboard text as a new text object at the viewport center -
  //
  // Minimal normalization for v1: plain text becomes a text object (paragraphs
  // per line). Full markdown/LaTeX detection is deferred. Editors handle their
  // own paste, so this only fires when the canvas itself has focus.
  useEffect(() => {
    const isEditable = (t: EventTarget | null): boolean =>
      t instanceof HTMLElement &&
      (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);

    const onPaste = (e: ClipboardEvent): void => {
      if (modeRef.current.kind === 'editing' || isEditable(e.target)) return;
      const text = e.clipboardData?.getData('text/plain') ?? '';
      if (!text) return;
      e.preventDefault();
      const { wx, wy } = screenToWorld(
        window.innerWidth / 2,
        window.innerHeight / 2,
        cameraRef.current,
      );
      dispatcher.dispatch({
        kind: 'addObject',
        obj: {
          id: nanoid(),
          type: 'text',
          x: wx - 160,
          y: wy - 40,
          w: 320,
          content: textDocFromString(text),
        },
      });
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [dispatcher]);

  // --- Toolbar actions -----------------------------------------------------

  const resetZoom = useCallback(() => commitCamera(IDENTITY_CAMERA), [commitCamera]);

  const deleteSelection = useCallback(() => {
    if (selectionRef.current.size === 0) return;
    const ids = [...selectionRef.current];
    dispatcher.dispatch({ kind: 'removeObjects', ids });
    setSelection(new Set());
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
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onDoubleClick,
      onContextMenu,
    },
    beginEdit,
    handleExit,
    resetZoom,
    deleteSelection,
  };
}

// Collect the live DOM elements for a set of ids (queried once at drag start).
// Pure module helper so it is referentially stable and lint-clean.
function collectEls(world: HTMLElement | null, ids: Id[]): HTMLElement[] {
  if (!world) return [];
  const els: HTMLElement[] = [];
  for (const id of ids) {
    const el = world.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
    if (el) els.push(el);
  }
  return els;
}
