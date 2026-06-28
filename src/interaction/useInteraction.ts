import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { nanoid } from 'nanoid';
import type { CommandDispatcher } from '../commands/dispatch';
import type { BBox, Id, Obj, Snapshot, TextContent, TextNode } from '../model/types';
import type { Camera } from '../camera/types';
import { IDENTITY_CAMERA } from '../camera/types';
import { clampZoom, screenToWorld, worldTransformCss, zoomAtCursor } from '../camera/transform';
import { isTextContent, textContentFromDoc, textDocFromString } from '../model/textContent';
import { selectByMarquee, selectOne, toggleSelection } from './selection';
import {
  IDLE,
  type BoxGeometry,
  type LineEndpoint,
  type LineGeometry,
  type PointerMode,
  type ResizeHandle,
  type TransformableElement,
} from './state-machine';

const DRAG_THRESHOLD = 3; // world px — a click smaller than this is not a drag
const MARQUEE_CLICK_THRESHOLD = 3; // screen px — empty click, not box-select
const WHEEL_COMMIT_DELAY = 100; // ms — collapse a wheel burst into one React commit
const RESIZE_THRESHOLD = 0.5; // world px — a click on a handle is not a resize
const MIN_BOX_SIZE = 20; // world px
const PASTE_TEXT_WIDTH = 300;
const OBJECT_CLIPBOARD_MIME = 'application/x-topos-objects+json';
const LEGACY_OBJECT_CLIPBOARD_MIME = 'application/x-tessera-objects+json';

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
  const lastPointerScreenRef = useRef<{ sx: number; sy: number } | null>(null);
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

  const screenToWorldAt = useCallback((sx: number, sy: number) => {
    return screenToWorld(sx, sy, cameraRef.current);
  }, []);

  const rememberPointerScreen = useCallback((sx: number, sy: number): void => {
    lastPointerScreenRef.current = { sx, sy };
  }, []);

  const pasteWorldAnchor = useCallback((): { wx: number; wy: number } => {
    const p = lastPointerScreenRef.current;
    if (p && isScreenPointInside(viewportRef.current, p)) return screenToWorld(p.sx, p.sy, cameraRef.current);
    return screenToWorld(window.innerWidth / 2, window.innerHeight / 2, cameraRef.current);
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

      const { wx, wy } = screenToWorld(e.clientX, e.clientY, cameraRef.current);
      const newId = nanoid();
      dispatcher.dispatch({
        kind: 'addObject',
        obj: { id: newId, type: 'text', x: wx, y: wy, w: 240, content: textDocFromString('') },
      });
      beginEdit(newId, true);
    },
    [beginEdit, dispatcher, objectAt, rememberPointerScreen],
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
      const { wx, wy } = screenToWorldAt(e.clientX, e.clientY);
      viewportRef.current?.setPointerCapture(e.pointerId);
      modeRef.current = {
        kind: 'lineEndpoint',
        id,
        endpoint,
        startWx: wx,
        startWy: wy,
        start: { x1: obj.x1, y1: obj.y1, x2: obj.x2, y2: obj.y2 },
        el,
        lineEls,
        handleEl: e.currentTarget instanceof HTMLElement ? e.currentTarget : null,
      };
    },
    [screenToWorldAt],
  );

  const startResize = useCallback(
    (e: React.PointerEvent<HTMLElement>, id: Id, handle: ResizeHandle): void => {
      e.stopPropagation();
      const obj = snapshotRef.current.objects.get(id);
      if (!obj || (obj.type !== 'rect' && obj.type !== 'ellipse')) return;
      const el = worldRef.current?.querySelector(`[data-id="${cssEscape(id)}"]`);
      if (!(el instanceof HTMLElement)) return;
      const handleEls = collectResizeHandleEls(worldRef.current, id);
      const { wx, wy } = screenToWorldAt(e.clientX, e.clientY);
      setResizeWillChange([el, ...handleEls], true);
      viewportRef.current?.setPointerCapture(e.pointerId);
      modeRef.current = {
        kind: 'resize',
        id,
        handle,
        startWx: wx,
        startWy: wy,
        start: { x: obj.x, y: obj.y, w: obj.w, h: obj.h },
        el,
        handleEls,
      };
    },
    [screenToWorldAt],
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
        const els = collectEls(ids);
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
    [commitSelection, endEdit, hideDragAdornments, objectAt, rememberPointerScreen, screenToWorldAt],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const mode = modeRef.current;
      const sx = e.clientX;
      const sy = e.clientY;
      rememberPointerScreen(sx, sy);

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
        for (const el of mode.els) el.style.transform = dragTransformForElement(el, dx, dy);
        return;
      }

      if (mode.kind === 'lineEndpoint') {
        const { wx, wy } = screenToWorldAt(sx, sy);
        const g = lineEndpointGeometry(mode, wx - mode.startWx, wy - mode.startWy);
        applyLineGeometry(mode.el, mode.lineEls, g);
        moveLineEndpointHandle(mode.handleEl, mode.endpoint, g);
        return;
      }

      if (mode.kind === 'resize') {
        const { wx, wy } = screenToWorldAt(sx, sy);
        const g = resizeGeometry(mode.start, mode.handle, wx - mode.startWx, wy - mode.startWy);
        applyBoxGeometry(mode.el, g);
        applyResizeHandlesGeometry(mode.handleEls, g);
        return;
      }
    },
    [rememberPointerScreen, screenToWorldAt],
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
        const { wx, wy } = screenToWorldAt(e.clientX, e.clientY);
        const dx = wx - mode.startWx;
        const dy = wy - mode.startWy;
        // A click (no meaningful move) is not a command — leave the model alone.
        if (Math.abs(dx) < DRAG_THRESHOLD && Math.abs(dy) < DRAG_THRESHOLD) {
          clearDragEls(mode.els);
          showDragAdornments();
          return;
        }
        // Commit synchronously so React updates each object's left/top BEFORE
        // we clear the live transform — otherwise there's a one-frame snap back.
        flushSync(() => {
          dispatcher.dispatch({ kind: 'moveObjects', ids: mode.ids, dx, dy });
        });
        clearDragEls(mode.els);
        showDragAdornments();
        return;
      }

      if (mode.kind === 'lineEndpoint') {
        const { wx, wy } = screenToWorldAt(e.clientX, e.clientY);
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
        const { wx, wy } = screenToWorldAt(e.clientX, e.clientY);
        const g = resizeGeometry(mode.start, mode.handle, wx - mode.startWx, wy - mode.startWy);
        setResizeWillChange([mode.el, ...mode.handleEls], false);
        if (sameBox(mode.start, g, RESIZE_THRESHOLD)) {
          applyBoxGeometry(mode.el, mode.start);
          applyResizeHandlesGeometry(mode.handleEls, mode.start);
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
        clearDragEls(mode.els);
        showDragAdornments();
      } else if (mode.kind === 'lineEndpoint') {
        applyLineGeometry(mode.el, mode.lineEls, mode.start);
        moveLineEndpointHandle(mode.handleEl, mode.endpoint, mode.start);
      } else if (mode.kind === 'resize') {
        applyBoxGeometry(mode.el, mode.start);
        applyResizeHandlesGeometry(mode.handleEls, mode.start);
        setResizeWillChange([mode.el, ...mode.handleEls], false);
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
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.code === 'Space') {
        if (isEditableTarget(e.target)) return;
        e.preventDefault();
        spaceRef.current = true;
        setSpaceHeld(true);
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      if (isEditableTarget(e.target)) return;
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
  function collectEls(ids: Id[]): TransformableElement[] {
    const world = worldRef.current;
    if (!world) return [];

    if (ids.length === 1) {
      const escaped = cssEscape(ids[0]);
      const els: TransformableElement[] = [];
      const el = world.querySelector(`[data-id="${escaped}"]`);
      if (el && isTransformableElement(el)) els.push(el);
      collectAdornmentEls(world, escaped, els);
      return els;
    }

    const wanted = new Set(ids);
    const byId = new Map<Id, TransformableElement[]>();
    const add = (id: Id, el: TransformableElement): void => {
      const existing = byId.get(id);
      if (existing) existing.push(el);
      else byId.set(id, [el]);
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

    const els: TransformableElement[] = [];
    for (const id of ids) {
      const group = byId.get(id);
      if (group) els.push(...group);
    }
    return els;
  }

function collectAdornmentEls(world: HTMLElement, escapedId: string, els: TransformableElement[]): void {
  for (const el of world.querySelectorAll(`[data-adornment-for="${escapedId}"]`)) {
    if (isTransformableElement(el)) els.push(el);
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

function collectResizeHandleEls(world: HTMLElement | null, id: Id): HTMLElement[] {
  if (!world) return [];
  const escapedId = cssEscape(id);
  return Array.from(world.querySelectorAll(`[data-adornment-for="${escapedId}"][data-resize-handle]`)).filter(
    (el): el is HTMLElement => el instanceof HTMLElement,
  );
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

export function dragTransformForElement(
  el: { hasAttribute(name: string): boolean; getAttribute?(name: string): string | null },
  dx: number,
  dy: number,
): string {
  const baseTransform = el.getAttribute?.('data-drag-transform');
  if (baseTransform) return `${baseTransform} translate(${dx}px, ${dy}px)`;
  if (el.hasAttribute('data-adornment-for')) return `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  return `translate(${dx}px, ${dy}px)`;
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

function setResizeWillChange(els: HTMLElement[], active: boolean): void {
  for (const el of els) el.style.willChange = active ? 'left, top, width, height' : '';
}

function hasDragAdornments(obj: Obj): boolean {
  return obj.type === 'line' || obj.type === 'arrow' || obj.type === 'rect' || obj.type === 'ellipse';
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

function applyLineGeometry(el: SVGSVGElement, lineEls: readonly SVGLineElement[], g: LineGeometry): void {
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
  for (const line of lineEls) {
    line.setAttribute('x1', String(lx1));
    line.setAttribute('y1', String(ly1));
    line.setAttribute('x2', String(lx2));
    line.setAttribute('y2', String(ly2));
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

function resizeGeometry(start: BoxGeometry, handle: ResizeHandle, dx: number, dy: number): BoxGeometry {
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

function applyResizeHandlesGeometry(els: readonly HTMLElement[], g: BoxGeometry): void {
  for (const el of els) {
    const handle = el.getAttribute('data-resize-handle');
    const point = resizeHandlePoint(g, handle);
    if (!point) continue;
    el.style.left = `${point.x}px`;
    el.style.top = `${point.y}px`;
  }
}

function resizeHandlePoint(g: BoxGeometry, handle: string | null): { x: number; y: number } | null {
  const right = g.x + g.w;
  const bottom = g.y + g.h;
  switch (handle) {
    case 'nw':
      return { x: g.x, y: g.y };
    case 'ne':
      return { x: right, y: g.y };
    case 'sw':
      return { x: g.x, y: bottom };
    case 'se':
      return { x: right, y: bottom };
    default:
      return null;
  }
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

interface ObjectClipboardPayload {
  version: 1;
  objects: Obj[];
}

function selectedObjectsForClipboard(snapshot: Snapshot, selection: ReadonlySet<Id>): Obj[] {
  const out: Obj[] = [];
  for (const id of snapshot.z) {
    if (!selection.has(id)) continue;
    const obj = snapshot.objects.get(id);
    if (obj) out.push(cloneObj(obj));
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
  return `${objects.length} Topos object${objects.length === 1 ? '' : 's'}`;
}

function objectPlainText(obj: Obj): string {
  switch (obj.type) {
    case 'text':
      return textContentFromDoc(obj.content);
    case 'formula':
      return `$$${obj.latex}$$`;
    case 'rect':
      return '[Topos rect]';
    case 'ellipse':
      return '[Topos ellipse]';
    case 'line':
      return '[Topos line]';
    case 'arrow':
      return '[Topos arrow]';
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
    const obj = readClipboardObj(value);
    if (!obj) return null;
    objects.push(obj);
  }
  return objects;
}

function readObjectClipboardPayload(clipboardData: DataTransfer | null | undefined): string {
  if (!clipboardData) return '';
  return clipboardData.getData(OBJECT_CLIPBOARD_MIME) || clipboardData.getData(LEGACY_OBJECT_CLIPBOARD_MIME);
}

function cloneObjectsForPasteAt(objects: Obj[], anchor: { wx: number; wy: number }): Obj[] {
  const box = objectsBBox(objects);
  if (!box) return [];
  const dx = anchor.wx - box.x;
  const dy = anchor.wy - box.y;
  return objects.map((obj) => translateClonedObj(obj, nanoid(), dx, dy));
}

function cloneObj(obj: Obj): Obj {
  switch (obj.type) {
    case 'text':
      return { ...obj, content: cloneTextContent(obj.content) };
    case 'rect':
      return { ...obj };
    case 'ellipse':
      return { ...obj };
    case 'line':
      return { ...obj };
    case 'arrow':
      return { ...obj };
    case 'formula':
      return { ...obj };
  }
}

function translateClonedObj(obj: Obj, id: Id, dx: number, dy: number): Obj {
  switch (obj.type) {
    case 'text':
      return { ...obj, id, x: obj.x + dx, y: obj.y + dy, content: cloneTextContent(obj.content) };
    case 'rect':
      return { ...obj, id, x: obj.x + dx, y: obj.y + dy };
    case 'ellipse':
      return { ...obj, id, x: obj.x + dx, y: obj.y + dy };
    case 'line':
      return { ...obj, id, x1: obj.x1 + dx, y1: obj.y1 + dy, x2: obj.x2 + dx, y2: obj.y2 + dy };
    case 'arrow':
      return { ...obj, id, x1: obj.x1 + dx, y1: obj.y1 + dy, x2: obj.x2 + dx, y2: obj.y2 + dy };
    case 'formula':
      return { ...obj, id, x: obj.x + dx, y: obj.y + dy };
  }
}

function cloneTextContent(content: TextContent): TextContent {
  return { type: 'doc', content: content.content.map((node) => cloneTextNode(node)) };
}

function cloneTextNode(node: TextNode): TextNode {
  return {
    ...node,
    attrs: node.attrs ? { ...node.attrs } : undefined,
    marks: node.marks?.map((mark) => ({ ...mark, attrs: mark.attrs ? { ...mark.attrs } : undefined })),
    content: node.content?.map((child) => cloneTextNode(child)),
  };
}

function objectsBBox(objects: Obj[]): BBox | null {
  let box: BBox | null = null;
  for (const obj of objects) box = unionBBox(box, objClipboardBBox(obj));
  return box;
}

function objClipboardBBox(obj: Obj): BBox {
  switch (obj.type) {
    case 'text': {
      const lines = Math.max(1, textContentFromDoc(obj.content).split('\n').length);
      return { x: obj.x, y: obj.y, w: obj.w, h: lines * 20 + 16 };
    }
    case 'formula':
      return { x: obj.x, y: obj.y, w: obj.w, h: 56 };
    case 'rect':
    case 'ellipse':
      return { x: obj.x, y: obj.y, w: obj.w, h: obj.h };
    case 'line':
    case 'arrow': {
      const x = Math.min(obj.x1, obj.x2);
      const y = Math.min(obj.y1, obj.y2);
      return { x, y, w: Math.max(1, Math.abs(obj.x2 - obj.x1)), h: Math.max(1, Math.abs(obj.y2 - obj.y1)) };
    }
  }
}

function unionBBox(a: BBox | null, b: BBox): BBox {
  if (!a) return b;
  const x1 = Math.min(a.x, b.x);
  const y1 = Math.min(a.y, b.y);
  const x2 = Math.max(a.x + a.w, b.x + b.w);
  const y2 = Math.max(a.y + a.h, b.y + b.h);
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

function readClipboardObj(value: unknown): Obj | null {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.type !== 'string') return null;
  switch (value.type) {
    case 'text':
      if (!hasFiniteNumbers(value, 'x', 'y', 'w') || !isTextContent(value.content)) return null;
      return { id: value.id, type: 'text', x: value.x, y: value.y, w: value.w, content: cloneTextContent(value.content) };
    case 'rect':
      if (!hasFiniteNumbers(value, 'x', 'y', 'w', 'h') || typeof value.stroke !== 'string' || typeof value.fill !== 'string') return null;
      return { id: value.id, type: 'rect', x: value.x, y: value.y, w: value.w, h: value.h, stroke: value.stroke, fill: value.fill };
    case 'ellipse':
      if (!hasFiniteNumbers(value, 'x', 'y', 'w', 'h') || typeof value.stroke !== 'string' || typeof value.fill !== 'string') return null;
      return { id: value.id, type: 'ellipse', x: value.x, y: value.y, w: value.w, h: value.h, stroke: value.stroke, fill: value.fill };
    case 'line':
      if (!hasFiniteNumbers(value, 'x1', 'y1', 'x2', 'y2') || typeof value.stroke !== 'string') return null;
      return { id: value.id, type: 'line', x1: value.x1, y1: value.y1, x2: value.x2, y2: value.y2, stroke: value.stroke };
    case 'arrow':
      if (!hasFiniteNumbers(value, 'x1', 'y1', 'x2', 'y2') || typeof value.stroke !== 'string') return null;
      return { id: value.id, type: 'arrow', x1: value.x1, y1: value.y1, x2: value.x2, y2: value.y2, stroke: value.stroke };
    case 'formula':
      if (!hasFiniteNumbers(value, 'x', 'y', 'w') || typeof value.latex !== 'string') return null;
      return { id: value.id, type: 'formula', x: value.x, y: value.y, w: value.w, latex: value.latex };
    default:
      return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasFiniteNumbers<T extends string>(
  value: Record<string, unknown>,
  ...keys: T[]
): value is Record<T, number> & Record<string, unknown> {
  return keys.every((key) => typeof value[key] === 'number' && Number.isFinite(value[key]));
}

function isEditableTarget(t: EventTarget | null): boolean {
  return (
    t instanceof HTMLElement &&
    (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
  );
}

function isScreenPointInside(el: HTMLElement | null, p: { sx: number; sy: number }): boolean {
  if (!el) return false;
  const rect = el.getBoundingClientRect();
  return p.sx >= rect.left && p.sx <= rect.right && p.sy >= rect.top && p.sy <= rect.bottom;
}
