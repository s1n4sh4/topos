import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { CommandDispatcher } from '../commands/dispatch';
import type { Id, Snapshot } from '../model/types';
import type { Camera } from '../camera/types';
import { IDENTITY_CAMERA } from '../camera/types';
import { clampZoom, screenToWorld, worldTransformCss, zoomAtCursor } from '../camera/transform';
import { selectByMarquee, selectOne, toggleSelection } from './selection';
import {
  IDLE,
  type BoxGeometry,
  type PointerMode,
  type ResizeHandle,
  type TransformableElement,
} from './state-machine';

const DRAG_THRESHOLD = 3; // world px — a click smaller than this is not a drag
const MARQUEE_CLICK_THRESHOLD = 3; // screen px — empty click, not box-select
const WHEEL_COMMIT_DELAY = 100; // ms — collapse a wheel burst into one React commit
const RESIZE_THRESHOLD = 0.5; // world px — a click on a handle is not a resize
const MIN_BOX_SIZE = 20; // world px

interface UseInteractionArgs {
  dispatcher: CommandDispatcher;
  snapshot: Snapshot;
}

/**
 * Owns camera + selection state and the entire pointer/wheel/keyboard state
 * machine. The hot path (pointermove during pan / marquee / drag) updates DOM
 * imperatively via refs and NEVER calls setState, so React does not re-render
 * per move. State is committed only at boundaries: pointerup (camera/selection/
 * move), a click that changes selection, or a discrete wheel tick.
 */
export function useInteraction({ dispatcher, snapshot }: UseInteractionArgs) {
  const [camera, setCamera] = useState<Camera>(IDENTITY_CAMERA);
  const [selection, setSelection] = useState<Set<Id>>(() => new Set());
  const [spaceHeld, setSpaceHeld] = useState(false);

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
  const handlesRef = useRef<HTMLDivElement>(null);
  const wheelCommitRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  selectionRef.current = selection;
  snapshotRef.current = snapshot;

  useEffect(() => {
    cameraRef.current = camera;
    applyCameraToDom(worldRef.current, camera);
  }, [camera]);

  // Commit a new camera: update the ref (so handlers see it) and trigger the
  // one re-render that syncs the toolbar % and reconciles the world transform.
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

  const startResize = useCallback(
    (e: React.PointerEvent<HTMLElement>, id: Id, handle: ResizeHandle): void => {
      e.stopPropagation();
      const obj = snapshotRef.current.objects.get(id);
      if (!obj || (obj.type !== 'rect' && obj.type !== 'ellipse')) return;
      const el = worldRef.current?.querySelector(`[data-id="${cssEscape(id)}"]`);
      if (!(el instanceof HTMLElement)) return;
      const { wx, wy } = screenToWorldAt(e.clientX, e.clientY);
      viewportRef.current?.setPointerCapture(e.pointerId);
      modeRef.current = {
        kind: 'resize',
        id,
        handle,
        startWx: wx,
        startWy: wy,
        start: { x: obj.x, y: obj.y, w: obj.w, h: obj.h },
        el,
        handlesEl: handlesRef.current,
      };
    },
    [screenToWorldAt],
  );

  // --- Pointer handlers (attached to the viewport) -------------------------

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      // Middle mouse always pans, even over an object.
      if (e.button === 1) {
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
          commitSelection(toggleSelection(selectionRef.current, id));
          modeRef.current = IDLE;
          return;
        }
        // Plain click on an object: drag the selection. If the target isn't
        // already selected, it becomes a solo selection first.
        const sel = selectionRef.current;
        const wasSelected = sel.has(id);
        const ids = wasSelected ? [...sel] : [id];
        if (!wasSelected) {
          viewportRef.current?.classList.add('suppress-selection-handles');
          if (handlesRef.current) handlesRef.current.style.display = 'none';
          commitSelection(selectOne(id));
        }
        const els = collectEls(ids);
        if (sel.size === 1 && wasSelected && handlesRef.current) els.push(handlesRef.current);
        setDragWillChange(els, true);
        viewportRef.current?.setPointerCapture(e.pointerId);
        const { wx, wy } = screenToWorldAt(sx, sy);
        modeRef.current = { kind: 'drag', startWx: wx, startWy: wy, ids, els };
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
    [commitSelection, objectAt, screenToWorldAt],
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
        applyCameraToDom(worldRef.current, cam);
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

      if (mode.kind === 'resize') {
        const { wx, wy } = screenToWorldAt(sx, sy);
        const next = computeResize(mode.start, mode.handle, wx - mode.startWx, wy - mode.startWy);
        applyBoxGeometry(mode.el, next);
        applyHandlesGeometry(mode.handlesEl, next);
        return;
      }
    },
    [screenToWorldAt],
  );

  const onPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const mode = modeRef.current;
      modeRef.current = IDLE;
      viewportRef.current?.classList.remove('panning');
      viewportRef.current?.classList.remove('suppress-selection-handles');
      try {
        viewportRef.current?.releasePointerCapture(e.pointerId);
      } catch {
        /* pointer may already be released */
      }

      if (mode.kind === 'pan') {
        setWorldWillChange(worldRef.current, false);
        commitCamera(cameraRef.current);
        return;
      }

      if (mode.kind === 'marquee') {
        const m = marqueeRef.current;
        if (m) m.style.display = 'none';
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
        const hits = selectByMarquee(snapshotRef.current, rect);
        const next = mode.additive
          ? new Set([...mode.base, ...hits])
          : hits;
        commitSelection(next);
        return;
      }

      if (mode.kind === 'drag') {
        const { wx, wy } = screenToWorldAt(e.clientX, e.clientY);
        const dx = wx - mode.startWx;
        const dy = wy - mode.startWy;
        // A click (no meaningful move) is not a command — leave the model alone.
        if (Math.abs(dx) < DRAG_THRESHOLD && Math.abs(dy) < DRAG_THRESHOLD) {
          clearDragEls(mode.els);
          return;
        }
        // Commit synchronously so React updates each object's left/top BEFORE
        // we clear the live transform — otherwise there's a one-frame snap back.
        flushSync(() => {
          dispatcher.dispatch({ kind: 'moveObjects', ids: mode.ids, dx, dy });
        });
        clearDragEls(mode.els);
        return;
      }

      if (mode.kind === 'resize') {
        const { wx, wy } = screenToWorldAt(e.clientX, e.clientY);
        const next = computeResize(mode.start, mode.handle, wx - mode.startWx, wy - mode.startWy);
        if (sameBox(mode.start, next, RESIZE_THRESHOLD)) {
          applyBoxGeometry(mode.el, mode.start);
          applyHandlesGeometry(mode.handlesEl, mode.start);
          return;
        }
        flushSync(() => {
          dispatcher.dispatch({ kind: 'resizeObject', id: mode.id, ...next });
        });
        return;
      }
    },
    [commitCamera, commitSelection, dispatcher, screenToWorldAt],
  );

  const onPointerCancel = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const mode = modeRef.current;
      modeRef.current = IDLE;
      viewportRef.current?.classList.remove('panning');
      viewportRef.current?.classList.remove('suppress-selection-handles');
      if (marqueeRef.current) marqueeRef.current.style.display = 'none';
      if (mode.kind === 'pan') {
        setWorldWillChange(worldRef.current, false);
        commitCamera(cameraRef.current);
      } else if (mode.kind === 'drag') {
        clearDragEls(mode.els);
      } else if (mode.kind === 'resize') {
        applyBoxGeometry(mode.el, mode.start);
        applyHandlesGeometry(mode.handlesEl, mode.start);
      }
      try {
        viewportRef.current?.releasePointerCapture(e.pointerId);
      } catch {
        /* noop */
      }
    },
    [commitCamera],
  );

  // --- Wheel: plain scroll pans, ctrl/cmd+scroll zooms at the cursor --------
  //
  // The wheel hot path is native + non-passive: preventDefault, update cameraRef,
  // write the world transform imperatively, and commit React state once at the
  // trailing edge of a wheel burst. That keeps zoom/pan responsive and preserves
  // the "no framework re-render during camera motion" rule.
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;

    const native = (e: WheelEvent): void => {
      e.preventDefault();
      if (modeRef.current.kind !== 'idle') return;

      const cam = cameraRef.current;
      const next = e.ctrlKey || e.metaKey
        ? zoomAtCursor(
            { sx: e.clientX, sy: e.clientY },
            clampZoom(cam.k * Math.exp(-e.deltaY * 0.0015)),
            cam,
          )
        : { ...cam, x: cam.x - e.deltaX, y: cam.y - e.deltaY };

      cameraRef.current = next;
      setWorldWillChange(worldRef.current, true);
      applyCameraToDom(worldRef.current, next);

      if (wheelCommitRef.current) clearTimeout(wheelCommitRef.current);
      wheelCommitRef.current = setTimeout(() => {
        wheelCommitRef.current = null;
        setWorldWillChange(worldRef.current, false);
        commitCamera(cameraRef.current);
      }, WHEEL_COMMIT_DELAY);
    };

    vp.addEventListener('wheel', native, { passive: false });
    return () => {
      vp.removeEventListener('wheel', native);
      if (wheelCommitRef.current) {
        clearTimeout(wheelCommitRef.current);
        wheelCommitRef.current = null;
        setWorldWillChange(worldRef.current, false);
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
      if ((e.key === 'Delete' || e.key === 'Backspace') && !isEditable(e.target)) {
        if (selectionRef.current.size === 0) return;
        e.preventDefault();
        const ids = [...selectionRef.current];
        dispatcher.dispatch({ kind: 'removeObjects', ids });
        commitSelection(new Set());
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
  }, [commitSelection, dispatcher]);

  // --- Toolbar actions -----------------------------------------------------

  const resetZoom = useCallback(() => commitCamera(IDENTITY_CAMERA), [commitCamera]);

  const deleteSelection = useCallback(() => {
    if (selectionRef.current.size === 0) return;
    const ids = [...selectionRef.current];
    dispatcher.dispatch({ kind: 'removeObjects', ids });
    commitSelection(new Set());
  }, [commitSelection, dispatcher]);

  // Collect the live DOM elements for a set of ids (queried once at drag start).
  function collectEls(ids: Id[]): TransformableElement[] {
    const world = worldRef.current;
    if (!world) return [];
    const els: TransformableElement[] = [];
    for (const id of ids) {
      const el = world.querySelector(`[data-id="${cssEscape(id)}"]`);
      if (el && isTransformableElement(el)) els.push(el);
    }
    return els;
  }

  return {
    camera,
    selection,
    spaceHeld,
    viewportRef,
    worldRef,
    marqueeRef,
    handlesRef,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
    },
    startResize,
    resetZoom,
    deleteSelection,
  };
}

function applyCameraToDom(world: HTMLElement | null, cam: Camera): void {
  if (world) world.style.transform = worldTransformCss(cam);
}

function setWorldWillChange(world: HTMLElement | null, active: boolean): void {
  if (world) world.style.willChange = active ? 'transform' : '';
}

function setDragWillChange(els: TransformableElement[], active: boolean): void {
  for (const el of els) el.style.willChange = active ? 'transform' : '';
}

function clearDragEls(els: TransformableElement[]): void {
  for (const el of els) {
    el.style.transform = '';
    el.style.willChange = '';
  }
}

function computeResize(start: BoxGeometry, handle: ResizeHandle, dx: number, dy: number): BoxGeometry {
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

function applyBoxGeometry(el: HTMLElement, g: BoxGeometry): void {
  el.style.left = `${g.x}px`;
  el.style.top = `${g.y}px`;
  el.style.width = `${g.w}px`;
  el.style.height = `${g.h}px`;
}

function applyHandlesGeometry(el: HTMLElement | null, g: BoxGeometry): void {
  if (!el) return;
  el.style.left = `${g.x}px`;
  el.style.top = `${g.y}px`;
  el.style.width = `${g.w}px`;
  el.style.height = `${g.h}px`;
}

function sameBox(a: BoxGeometry, b: BoxGeometry, epsilon: number): boolean {
  return (
    Math.abs(a.x - b.x) < epsilon &&
    Math.abs(a.y - b.y) < epsilon &&
    Math.abs(a.w - b.w) < epsilon &&
    Math.abs(a.h - b.h) < epsilon
  );
}

function isTransformableElement(el: Element): el is TransformableElement {
  return el instanceof HTMLElement || el instanceof SVGElement;
}

function sameSelection(a: ReadonlySet<Id>, b: ReadonlySet<Id>): boolean {
  if (a.size !== b.size) return false;
  for (const id of a) if (!b.has(id)) return false;
  return true;
}

// nanoid ids are URL-safe (-_alnum) so a plain attribute selector is enough;
// this helper keeps things robust without pulling in a CSS-escape dependency.
function cssEscape(id: string): string {
  return id.replace(/"/g, '\\"');
}
