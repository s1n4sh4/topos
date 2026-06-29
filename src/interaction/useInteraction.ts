import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { nanoid } from 'nanoid';
import type { CommandDispatcher } from '../commands/dispatch';
import type { Id, Obj, Snapshot } from '../model/types';
import type { Camera, ScreenPoint, ScreenRect } from '../camera/types';
import { IDENTITY_CAMERA } from '../camera/types';
import {
  clampZoom,
  screenToWorld,
  viewportCenterWorld,
  viewportLocalPoint,
  viewportPointToWorld,
  worldTransformCss,
  zoomAtCursor,
} from '../camera/transform';
import { textDocFromString } from '../model/textContent';
import {
  LEGACY_OBJECT_CLIPBOARD_MIME,
  OBJECT_CLIPBOARD_MIME,
  cloneObjectsForPasteAt,
  objectClipboardPlainText,
  parseObjectClipboard,
  readObjectClipboardPayload,
  selectedObjectsForClipboard,
  serializeObjectClipboard,
} from './objectClipboard';
import { selectByMarquee, selectOne, toggleSelection } from './selection';
import {
  IDLE,
  type BoxGeometry,
  type DragTarget,
  type LineEndpoint,
  type LineGeometry,
  type PointerMode,
  type ResizeHandle,
  type ResizeTarget,
  type TransformableElement,
} from './state-machine';
import {
  dragTransformForPlan,
  dragTransformPlanForElement,
  lineDomGeometry,
  lineEndpointGeometry,
  resizeGeometry,
  resizeHandlePoint,
  sameBox,
} from './transformGeometry';
import { keyboardIntentFromKeyDown, keyboardIntentFromKeyUp } from './keyboardIntent';

const DRAG_THRESHOLD = 3; // world px — a click smaller than this is not a drag
const MARQUEE_CLICK_THRESHOLD = 3; // screen px — empty click, not box-select
const WHEEL_COMMIT_DELAY = 100; // ms — collapse a wheel burst into one React commit
const RESIZE_THRESHOLD = 0.5; // world px — a click on a handle is not a resize
const PASTE_TEXT_WIDTH = 300;

function fallbackViewportRect(): ScreenRect {
  return {
    left: 0,
    top: 0,
    width: typeof window === 'undefined' ? 0 : window.innerWidth,
    height: typeof window === 'undefined' ? 0 : window.innerHeight,
  };
}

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
  const [editingId, setEditingId] = useState<Id | null>(null);
  const [editingIsNew, setEditingIsNew] = useState(false);
  const [hiddenAdornmentId, setHiddenAdornmentId] = useState<Id | null>(null);

  // Mirrors of state for use inside imperative handlers (which must not read
  // stale closure values).
  const cameraRef = useRef(camera);
  const selectionRef = useRef(selection);
  const snapshotRef = useRef(snapshot);
  const spaceRef = useRef(false);
  const modeRef = useRef<PointerMode>(IDLE);
  const viewportRectRef = useRef<ScreenRect>(fallbackViewportRect());
  const lastPointerScreenRef = useRef<ScreenPoint | null>(null);
  const hiddenAdornmentIdRef = useRef<Id | null>(null);

  // DOM refs.
  const viewportRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const marqueeRef = useRef<HTMLDivElement>(null);
  const wheelCommitRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commitEditRef = useRef<(() => void) | null>(null);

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

  const hideDragAdornments = useCallback((id: Id) => {
    hiddenAdornmentIdRef.current = id;
    setHiddenAdornmentId(id);
  }, []);

  const showDragAdornments = useCallback(() => {
    if (hiddenAdornmentIdRef.current === null) return;
    setAdornmentVisibility(worldRef.current, hiddenAdornmentIdRef.current, true);
    hiddenAdornmentIdRef.current = null;
    setHiddenAdornmentId(null);
  }, []);

  const readViewportRect = useCallback((): ScreenRect => {
    const rect = viewportRef.current?.getBoundingClientRect();
    const next = rect
      ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
      : fallbackViewportRect();
    viewportRectRef.current = next;
    return next;
  }, []);

  const viewportPointAt = useCallback((sx: number, sy: number, rect = viewportRectRef.current) => {
    return viewportLocalPoint({ sx, sy }, rect);
  }, []);

  const screenToWorldAt = useCallback((sx: number, sy: number, rect = viewportRectRef.current) => {
    return viewportPointToWorld({ sx, sy }, rect, cameraRef.current);
  }, []);

  const rememberPointerScreen = useCallback((sx: number, sy: number): void => {
    lastPointerScreenRef.current = { sx, sy };
  }, []);

  const pasteWorldAnchor = useCallback((): { wx: number; wy: number } => {
    const p = lastPointerScreenRef.current;
    const rect = readViewportRect();
    if (p && isScreenPointInsideRect(rect, p)) {
      return viewportPointToWorld(p, rect, cameraRef.current);
    }
    return viewportCenterWorld(rect, cameraRef.current);
  }, [readViewportRect]);

  useEffect(() => {
    const refresh = (): void => {
      readViewportRect();
    };
    refresh();
    const vp = viewportRef.current;
    const observer = vp && typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(refresh)
      : null;
    if (vp) observer?.observe(vp);
    window.addEventListener('resize', refresh);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', refresh);
    };
  }, [readViewportRect]);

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
    const hit = target.closest('[data-hit-id]');
    const hitId = hit?.getAttribute('data-hit-id');
    if (hitId) return hitId;
    const el = target.closest('[data-id]');
    return el?.getAttribute('data-id') ?? null;
  }, []);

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

  const endEdit = useCallback(() => {
    if (commitEditRef.current) commitEditRef.current();
    else handleExit();
  }, [handleExit]);

  const onDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      rememberPointerScreen(e.clientX, e.clientY);
      const under = document.elementFromPoint(e.clientX, e.clientY);
      const domId = objectAt(under);
      if (domId && snapshotRef.current.objects.has(domId)) {
        const obj = snapshotRef.current.objects.get(domId);
        if (obj && (obj.type === 'text' || obj.type === 'formula')) beginEdit(domId, false);
        return;
      }

      const viewportRect = readViewportRect();
      const { wx, wy } = screenToWorldAt(e.clientX, e.clientY, viewportRect);
      const newId = nanoid();
      dispatcher.dispatch({
        kind: 'addObject',
        obj: { id: newId, type: 'text', x: wx, y: wy, w: 240, content: textDocFromString('') },
      });
      beginEdit(newId, true);
    },
    [beginEdit, dispatcher, objectAt, readViewportRect, rememberPointerScreen, screenToWorldAt],
  );

  // --- Pointer handlers (attached to the viewport) -------------------------

  const startLineEndpoint = useCallback(
    (e: React.PointerEvent<HTMLElement>, id: Id, endpoint: LineEndpoint): void => {
      e.stopPropagation();
      const obj = snapshotRef.current.objects.get(id);
      if (!obj || (obj.type !== 'line' && obj.type !== 'arrow')) return;
      const el = worldRef.current?.querySelector(`[data-id="${cssEscape(id)}"]`);
      if (!(el instanceof SVGSVGElement)) return;
      const lineEls = collectSvgLines(el);
      const viewportRect = readViewportRect();
      const { wx, wy } = screenToWorldAt(e.clientX, e.clientY, viewportRect);
      viewportRef.current?.setPointerCapture(e.pointerId);
      modeRef.current = {
        kind: 'lineEndpoint',
        id,
        endpoint,
        startWx: wx,
        startWy: wy,
        viewportRect,
        start: { x1: obj.x1, y1: obj.y1, x2: obj.x2, y2: obj.y2 },
        el,
        lineEls,
        handleEl: e.currentTarget instanceof HTMLElement ? e.currentTarget : null,
      };
    },
    [readViewportRect, screenToWorldAt],
  );

  const startResize = useCallback(
    (e: React.PointerEvent<HTMLElement>, id: Id, handle: ResizeHandle): void => {
      e.stopPropagation();
      const obj = snapshotRef.current.objects.get(id);
      if (!obj || (obj.type !== 'rect' && obj.type !== 'ellipse')) return;
      const el = worldRef.current?.querySelector(`[data-id="${cssEscape(id)}"]`);
      if (!(el instanceof HTMLElement)) return;
      const handleTargets = collectResizeHandleTargets(worldRef.current, id);
      const viewportRect = readViewportRect();
      const { wx, wy } = screenToWorldAt(e.clientX, e.clientY, viewportRect);
      setResizeWillChange([el, ...resizeTargetElements(handleTargets)], true);
      viewportRef.current?.setPointerCapture(e.pointerId);
      modeRef.current = {
        kind: 'resize',
        id,
        handle,
        startWx: wx,
        startWy: wy,
        viewportRect,
        start: { x: obj.x, y: obj.y, w: obj.w, h: obj.h },
        el,
        handleTargets,
      };
    },
    [readViewportRect, screenToWorldAt],
  );

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      rememberPointerScreen(e.clientX, e.clientY);
      if (modeRef.current.kind === 'editing') {
        if (objectAt(e.target) === modeRef.current.id) return;
        endEdit();
        return;
      }

      // Middle mouse always pans, even over an object.
      if (e.button === 1) {
        startPan(e);
        return;
      }
      // Only the primary button starts the other interactions.
      if (e.button !== 0) return;
      const clientSx = e.clientX;
      const clientSy = e.clientY;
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
        const ids = sel.has(id) ? [...sel] : [id];
        if (!sel.has(id)) {
          const obj = snapshotRef.current.objects.get(id);
          if (obj && hasDragAdornments(obj)) {
            // Fresh drags select the object, but hide newly rendered adornment
            // handles until pointerup so they never appear detached mid-drag.
            hideDragAdornments(id);
            setAdornmentVisibility(worldRef.current, id, false);
          }
          commitSelection(selectOne(id));
        }
        const targets = collectDragTargets(ids);
        setDragWillChange(targets, true);
        viewportRef.current?.setPointerCapture(e.pointerId);
        const viewportRect = readViewportRect();
        const { wx, wy } = screenToWorldAt(clientSx, clientSy, viewportRect);
        modeRef.current = { kind: 'drag', startWx: wx, startWy: wy, viewportRect, ids, targets };
        return;
      }

      // Empty space: marquee. Shift adds to the current selection.
      const additive = e.shiftKey;
      const base = additive ? new Set(selectionRef.current) : new Set<Id>();
      if (!additive) commitSelection(new Set());
      const viewportRect = readViewportRect();
      const { sx, sy } = viewportPointAt(clientSx, clientSy, viewportRect);
      viewportRef.current?.setPointerCapture(e.pointerId);
      modeRef.current = {
        kind: 'marquee',
        startSx: sx,
        startSy: sy,
        curSx: sx,
        curSy: sy,
        viewportRect,
        additive,
        base,
      };
    },
    [
      commitSelection,
      endEdit,
      hideDragAdornments,
      objectAt,
      readViewportRect,
      rememberPointerScreen,
      screenToWorldAt,
      viewportPointAt,
    ],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const mode = modeRef.current;
      const clientSx = e.clientX;
      const clientSy = e.clientY;
      rememberPointerScreen(clientSx, clientSy);

      if (mode.kind === 'pan') {
        const cam = {
          ...mode.camStart,
          x: mode.camStart.x + (clientSx - mode.startSx),
          y: mode.camStart.y + (clientSy - mode.startSy),
        };
        cameraRef.current = cam;
        applyCameraToDom(worldRef.current, cam);
        return;
      }

      if (mode.kind === 'marquee') {
        const { sx, sy } = viewportPointAt(clientSx, clientSy, mode.viewportRect);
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
        const { wx, wy } = screenToWorldAt(clientSx, clientSy, mode.viewportRect);
        const dx = wx - mode.startWx;
        const dy = wy - mode.startWy;
        for (const target of mode.targets) {
          target.el.style.transform = dragTransformForPlan(target.transform, dx, dy);
        }
        return;
      }

      if (mode.kind === 'lineEndpoint') {
        const { wx, wy } = screenToWorldAt(clientSx, clientSy, mode.viewportRect);
        const g = lineEndpointGeometry(mode, wx - mode.startWx, wy - mode.startWy);
        applyLineGeometry(mode.el, mode.lineEls, g);
        moveLineEndpointHandle(mode.handleEl, mode.endpoint, g);
        return;
      }

      if (mode.kind === 'resize') {
        const { wx, wy } = screenToWorldAt(clientSx, clientSy, mode.viewportRect);
        const g = resizeGeometry(mode.start, mode.handle, wx - mode.startWx, wy - mode.startWy);
        applyBoxGeometry(mode.el, g);
        applyResizeHandlesGeometry(mode.handleTargets, g);
        return;
      }
    },
    [rememberPointerScreen, screenToWorldAt, viewportPointAt],
  );

  const onPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      rememberPointerScreen(e.clientX, e.clientY);
      const mode = modeRef.current;
      if (mode.kind === 'editing') return;
      modeRef.current = IDLE;
      viewportRef.current?.classList.remove('panning');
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
        const { wx, wy } = screenToWorldAt(e.clientX, e.clientY, mode.viewportRect);
        const dx = wx - mode.startWx;
        const dy = wy - mode.startWy;
        // A click (no meaningful move) is not a command — leave the model alone.
        if (Math.abs(dx) < DRAG_THRESHOLD && Math.abs(dy) < DRAG_THRESHOLD) {
          clearDragTargets(mode.targets);
          showDragAdornments();
          return;
        }
        // Commit synchronously so React updates each object's left/top BEFORE
        // we clear the live transform — otherwise there's a one-frame snap back.
        flushSync(() => {
          dispatcher.dispatch({ kind: 'moveObjects', ids: mode.ids, dx, dy });
        });
        clearDragTargets(mode.targets);
        showDragAdornments();
        return;
      }

      if (mode.kind === 'lineEndpoint') {
        const { wx, wy } = screenToWorldAt(e.clientX, e.clientY, mode.viewportRect);
        const g = lineEndpointGeometry(mode, wx - mode.startWx, wy - mode.startWy);
        const moved =
          mode.endpoint === 'start'
            ? Math.abs(g.x1 - mode.start.x1) >= DRAG_THRESHOLD || Math.abs(g.y1 - mode.start.y1) >= DRAG_THRESHOLD
            : Math.abs(g.x2 - mode.start.x2) >= DRAG_THRESHOLD || Math.abs(g.y2 - mode.start.y2) >= DRAG_THRESHOLD;
        if (!moved) {
          applyLineGeometry(mode.el, mode.lineEls, mode.start);
          moveLineEndpointHandle(mode.handleEl, mode.endpoint, mode.start);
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
        return;
      }

      if (mode.kind === 'resize') {
        const { wx, wy } = screenToWorldAt(e.clientX, e.clientY, mode.viewportRect);
        const g = resizeGeometry(mode.start, mode.handle, wx - mode.startWx, wy - mode.startWy);
        setResizeWillChange([mode.el, ...resizeTargetElements(mode.handleTargets)], false);
        if (sameBox(mode.start, g, RESIZE_THRESHOLD)) {
          applyBoxGeometry(mode.el, mode.start);
          applyResizeHandlesGeometry(mode.handleTargets, mode.start);
          return;
        }
        flushSync(() => {
          dispatcher.dispatch({ kind: 'resizeObject', id: mode.id, ...g });
        });
        return;
      }
    },
    [commitCamera, commitSelection, dispatcher, rememberPointerScreen, screenToWorldAt, showDragAdornments],
  );

  const onPointerCancel = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const mode = modeRef.current;
      if (mode.kind === 'editing') return;
      modeRef.current = IDLE;
      viewportRef.current?.classList.remove('panning');
      if (marqueeRef.current) marqueeRef.current.style.display = 'none';
      if (mode.kind === 'pan') {
        setWorldWillChange(worldRef.current, false);
        commitCamera(cameraRef.current);
      } else if (mode.kind === 'drag') {
        clearDragTargets(mode.targets);
        showDragAdornments();
      } else if (mode.kind === 'lineEndpoint') {
        applyLineGeometry(mode.el, mode.lineEls, mode.start);
        moveLineEndpointHandle(mode.handleEl, mode.endpoint, mode.start);
      } else if (mode.kind === 'resize') {
        applyBoxGeometry(mode.el, mode.start);
        applyResizeHandlesGeometry(mode.handleTargets, mode.start);
        setResizeWillChange([mode.el, ...resizeTargetElements(mode.handleTargets)], false);
      }
      try {
        viewportRef.current?.releasePointerCapture(e.pointerId);
      } catch {
        /* noop */
      }
    },
    [commitCamera, showDragAdornments],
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
      if (!wheelCommitRef.current) readViewportRect();

      const cam = cameraRef.current;
      const next = e.ctrlKey || e.metaKey
        ? zoomAtCursor(
            viewportPointAt(e.clientX, e.clientY, viewportRectRef.current),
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
  }, [commitCamera, readViewportRect, viewportPointAt]);

  // --- Keyboard: space (pan), undo/redo, delete ---------------------------

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      const selectedIds = [...selectionRef.current];
      const selectedId = selectedIds[0] ?? null;
      const selectedObj = selectedId ? snapshotRef.current.objects.get(selectedId) : null;
      const intent = keyboardIntentFromKeyDown(e, {
        targetEditable: isEditableTarget(e.target),
        selectionSize: selectionRef.current.size,
        selectedObjectEditable: selectedObj?.type === 'text' || selectedObj?.type === 'formula',
        spaceHeld: spaceRef.current,
      });

      if (intent.kind === 'none') return;

      if (intent.kind === 'spaceDown') {
        e.preventDefault();
        if (intent.activate) {
          spaceRef.current = true;
          setSpaceHeld(true);
        }
        return;
      }

      if (intent.kind === 'undo') {
        e.preventDefault();
        dispatcher.undo();
        return;
      }

      if (intent.kind === 'redo') {
        e.preventDefault();
        dispatcher.redo();
        return;
      }

      if (intent.kind === 'deleteSelection') {
        e.preventDefault();
        dispatcher.dispatch({ kind: 'removeObjects', ids: selectedIds });
        commitSelection(new Set());
        return;
      }

      if (intent.kind === 'editSelection' && selectedId) {
        e.preventDefault();
        beginEdit(selectedId, false);
      }
    };

    const onKeyUp = (e: KeyboardEvent): void => {
      const intent = keyboardIntentFromKeyUp(e, spaceRef.current);
      if (intent.kind === 'spaceUp' && intent.release) {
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
  }, [beginEdit, commitSelection, dispatcher]);

  // --- Clipboard: object copy/cut/paste, plus plain-text canvas paste --------
  //
  // Editors keep their native clipboard behavior. The canvas path owns selected
  // model objects first, then falls back to plain text paste.
  useEffect(() => {
    const writeSelectedObjects = (e: ClipboardEvent): Obj[] | null => {
      if (modeRef.current.kind === 'editing' || isEditableTarget(e.target)) return null;
      if (selectionRef.current.size === 0 || !e.clipboardData) return null;
      const objects = selectedObjectsForClipboard(snapshotRef.current, selectionRef.current);
      if (objects.length === 0) return null;
      e.preventDefault();
      const payload = serializeObjectClipboard(objects);
      e.clipboardData.setData(OBJECT_CLIPBOARD_MIME, payload);
      e.clipboardData.setData(LEGACY_OBJECT_CLIPBOARD_MIME, payload);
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

    const onPaste = (e: ClipboardEvent): void => {
      if (modeRef.current.kind === 'editing' || isEditableTarget(e.target)) return;
      const copiedObjects = parseObjectClipboard(readObjectClipboardPayload(e.clipboardData));
      if (copiedObjects && copiedObjects.length > 0) {
        e.preventDefault();
        const pasted = cloneObjectsForPasteAt(copiedObjects, pasteWorldAnchor());
        if (pasted.length === 0) return;
        dispatcher.dispatch({ kind: 'addObjects', objs: pasted });
        commitSelection(new Set(pasted.map((obj) => obj.id)));
        return;
      }

      const text = e.clipboardData?.getData('text/plain') ?? '';
      if (text.trim() === '') return;
      e.preventDefault();
      const { wx, wy } = pasteWorldAnchor();
      const id = nanoid();
      dispatcher.dispatch({
        kind: 'addObject',
        obj: {
          id,
          type: 'text',
          x: wx,
          y: wy,
          w: PASTE_TEXT_WIDTH,
          content: textDocFromString(text),
        },
      });
      commitSelection(selectOne(id));
    };

    window.addEventListener('copy', onCopy);
    window.addEventListener('cut', onCut);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('copy', onCopy);
      window.removeEventListener('cut', onCut);
      window.removeEventListener('paste', onPaste);
    };
  }, [commitSelection, dispatcher, pasteWorldAnchor]);

  // --- Toolbar actions -----------------------------------------------------

  const resetZoom = useCallback(() => commitCamera(IDENTITY_CAMERA), [commitCamera]);

  const deleteSelection = useCallback(() => {
    if (selectionRef.current.size === 0) return;
    const ids = [...selectionRef.current];
    dispatcher.dispatch({ kind: 'removeObjects', ids });
    commitSelection(new Set());
  }, [commitSelection, dispatcher]);

  const clearSelection = useCallback(() => {
    commitSelection(new Set());
  }, [commitSelection]);

  const selectIds = useCallback((ids: Id[]) => {
    commitSelection(new Set(ids));
  }, [commitSelection]);

  // Collect the live object and adornment DOM elements for a set of ids
  // (queried once at drag start).
  function collectDragTargets(ids: Id[]): DragTarget[] {
    const world = worldRef.current;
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

function setAdornmentVisibility(world: HTMLElement | null, id: Id, visible: boolean): void {
  if (!world) return;
  const escapedId = cssEscape(id);
  for (const el of world.querySelectorAll(`[data-adornment-for="${escapedId}"]`)) {
    if (el instanceof HTMLElement || el instanceof SVGElement) {
      el.style.visibility = visible ? '' : 'hidden';
    }
  }
}

function collectResizeHandleTargets(world: HTMLElement | null, id: Id): ResizeTarget[] {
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
    hiddenAdornmentId,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onDoubleClick,
    },
    beginEdit,
    handleExit,
    resetZoom,
    deleteSelection,
    clearSelection,
    selectIds,
    startLineEndpoint,
    startResize,
  };
}

function applyCameraToDom(world: HTMLElement | null, cam: Camera): void {
  if (world) world.style.transform = worldTransformCss(cam);
}

function setWorldWillChange(world: HTMLElement | null, active: boolean): void {
  if (world) world.style.willChange = active ? 'transform' : '';
}

function setDragWillChange(targets: DragTarget[], active: boolean): void {
  for (const target of targets) target.el.style.willChange = active ? 'transform' : '';
}

function clearDragTargets(targets: DragTarget[]): void {
  for (const target of targets) {
    target.el.style.transform = '';
    target.el.style.willChange = '';
  }
}

function setResizeWillChange(els: readonly HTMLElement[], active: boolean): void {
  for (const el of els) el.style.willChange = active ? 'left, top, width, height' : '';
}

function resizeTargetElements(targets: readonly ResizeTarget[]): HTMLElement[] {
  return targets.map((target) => target.el);
}

function hasDragAdornments(obj: Obj): boolean {
  return obj.type === 'line' || obj.type === 'arrow' || obj.type === 'rect' || obj.type === 'ellipse';
}

function applyLineGeometry(el: SVGSVGElement, lineEls: readonly SVGLineElement[], g: LineGeometry): void {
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

function moveLineEndpointHandle(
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

function applyBoxGeometry(el: HTMLElement, g: BoxGeometry): void {
  el.style.left = `${g.x}px`;
  el.style.top = `${g.y}px`;
  el.style.width = `${g.w}px`;
  el.style.height = `${g.h}px`;
}

function applyResizeHandlesGeometry(targets: readonly ResizeTarget[], g: BoxGeometry): void {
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

function isEditableTarget(t: EventTarget | null): boolean {
  return (
    t instanceof HTMLElement &&
    (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
  );
}

function isScreenPointInsideRect(rect: ScreenRect, p: ScreenPoint): boolean {
  return (
    p.sx >= rect.left &&
    p.sx <= rect.left + rect.width &&
    p.sy >= rect.top &&
    p.sy <= rect.top + rect.height
  );
}
