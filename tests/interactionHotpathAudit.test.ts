import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';

const auditScript = resolve(process.cwd(), 'scripts/interaction-hotpath-audit.mjs');

function runAudit(source: string) {
  const root = join(tmpdir(), `tessera-hotpath-audit-${process.pid}-${Math.random().toString(36).slice(2)}`);
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });
  const file = join(root, 'useInteraction.ts');
  writeFileSync(file, source);

  return spawnSync(process.execPath, [auditScript, '--file', file], {
    cwd: process.cwd(),
    encoding: 'utf8',
  });
}

function sourceForPointerMove(body: string, wheelBody = validWheelHotPath): string {
  return `
${validStartLineEndpoint}

${validStartResize}

${validPointerDown}

const onPointerMove = useCallback(
  (e: React.PointerEvent<HTMLDivElement>) => {
    ${body}
  },
  [],
);

${validPointerUp}

${validPointerCancel}

// --- Wheel: plain scroll pans, ctrl/cmd+scroll zooms at the cursor --------
useEffect(() => {
  const vp = viewportRef.current;
  if (!vp) return;

  const native = (e: WheelEvent): void => {
    ${wheelBody}
  };

  vp.addEventListener('wheel', native, { passive: false });
  return () => {
    vp.removeEventListener('wheel', native);
  };
}, [commitCamera]);

// --- Keyboard: space (pan), undo/redo, delete ---------------------------

${validCollectTargets}

${validResizeHandleCollection}

${validDragTransformPlan}

${validResizeHandleGeometry}

function setDragWillChange(): void {}

function isTransformableElement(): void {}

${validWheelCameraHelpers}

${validWheelBurstCommitHelpers}

${validPanCameraHelpers}

${validPointerCommitHelpers}

${validPointerLiveUpdateHelper}

${validPointerStartPlanHelper}

${validObjectDragStartHelper}
`;
}

const validStartLineEndpoint = `
const startLineEndpoint = useCallback(
  (e: React.PointerEvent<HTMLElement>, id: Id, endpoint: LineEndpoint): void => {
    const obj = snapshotRef.current.objects.get(id);
    const targets = collectLineEndpointTargets(worldRef.current, id);
    if (!targets) return;
    const viewportRect = readViewportRect();
    const { wx, wy } = screenToWorldAt(e.clientX, e.clientY, viewportRect);
    const handleEl = e.currentTarget instanceof HTMLElement ? e.currentTarget : null;
    const mode = lineEndpointStartMode(obj, { id, endpoint, wx, wy, viewportRect, targets, handleEl });
    if (!mode) return;
    setLineEndpointWillChange(targets.el, handleEl, true);
    modeRef.current = mode;
  },
  [],
);
`;

const validStartResize = `
const startResize = useCallback(
  (e: React.PointerEvent<HTMLElement>, id: Id, handle: ResizeHandle): void => {
    const obj = snapshotRef.current.objects.get(id);
    const targets = collectBoxResizeTargets(worldRef.current, id);
    if (!targets) return;
    const viewportRect = readViewportRect();
    const { wx, wy } = screenToWorldAt(e.clientX, e.clientY, viewportRect);
    const mode = resizeStartMode(obj, { id, handle, wx, wy, viewportRect, targets });
    if (!mode) return;
    setResizeWillChange([targets.el, ...resizeTargetElements(targets.handleTargets)], true);
    modeRef.current = mode;
  },
  [],
);
`;

const validPointerDown = `
const onPointerDown = useCallback(
  (e: React.PointerEvent<HTMLDivElement>) => {
    const clientSx = e.clientX;
    const clientSy = e.clientY;
    const id = objectAt(e.target);
    if (id) {
      const obj = snapshotRef.current.objects.get(id);
      const intent = objectDragStartIntent(selectionRef.current, id, e.shiftKey, obj);
      if (intent.kind === 'toggleSelection') {
        commitSelection(intent.nextSelection);
        modeRef.current = IDLE;
        return;
      }
      if (intent.nextSelection) {
        const nextSelection = intent.nextSelection;
        if (intent.hideAdornmentId) {
          hideDragAdornments(intent.hideAdornmentId);
          setAdornmentVisibility(worldRef.current, intent.hideAdornmentId, false);
        }
        commitSelection(nextSelection);
      }
      const targets = collectDragTargets(worldRef.current, intent.ids);
      const viewportRect = readViewportRect();
      const { wx, wy } = screenToWorldAt(clientSx, clientSy, viewportRect);
      modeRef.current = { kind: 'drag', startWx: wx, startWy: wy, viewportRect, ids: intent.ids, targets };
    }
  },
  [],
);
`;

const validPointerUp = `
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

    if (mode.kind === 'drag') {
      const { wx, wy } = screenToWorldAt(e.clientX, e.clientY, mode.viewportRect);
      const drag = dragMoveCommit(mode, wx, wy);
      if (!drag.command) {
        clearDragTargets(mode.targets);
        showDragAdornments();
        return;
      }
      const command = drag.command;
      flushSync(() => {
        dispatcher.dispatch(command);
      });
      clearDragTargets(mode.targets);
      showDragAdornments();
      return;
    }

    if (mode.kind === 'lineEndpoint') {
      const { wx, wy } = screenToWorldAt(e.clientX, e.clientY, mode.viewportRect);
      const line = lineEndpointCommit(mode, wx, wy);
      if (!line.command) {
        restoreLineEndpointDom(mode);
        return;
      }
      clearLineEndpointWillChange(mode);
      const command = line.command;
      flushSync(() => {
        dispatcher.dispatch(command);
      });
      return;
    }

    if (mode.kind === 'resize') {
      const { wx, wy } = screenToWorldAt(e.clientX, e.clientY, mode.viewportRect);
      const resize = resizeCommit(mode, wx, wy);
      if (!resize.command) {
        restoreResizeDom(mode);
        return;
      }
      clearResizeWillChange(mode);
      const command = resize.command;
      flushSync(() => {
        dispatcher.dispatch(command);
      });
      return;
    }
  },
  [],
);
`;

const validPointerCancel = `
const onPointerCancel = useCallback(
  (e: React.PointerEvent<HTMLDivElement>) => {
    const mode = modeRef.current;
    if (mode.kind === 'editing') return;
    modeRef.current = IDLE;
    viewportRef.current?.classList.remove('panning');
    hideMarqueeElement(marqueeRef.current);
    if (mode.kind === 'pan') {
      setWorldWillChange(worldRef.current, false);
      commitCamera(cameraRef.current);
    } else if (mode.kind === 'drag') {
      clearDragTargets(mode.targets);
      showDragAdornments();
    } else if (mode.kind === 'lineEndpoint') {
      restoreLineEndpointDom(mode);
    } else if (mode.kind === 'resize') {
      restoreResizeDom(mode);
    }
    try {
      viewportRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
  },
  [],
);
`;

const validHotPath = `
const mode = modeRef.current;
const clientSx = e.clientX;
const clientSy = e.clientY;
if (mode.kind === 'pan') {
  const cam = panCameraForClient(mode, { clientX: clientSx, clientY: clientSy });
  cameraRef.current = cam;
  applyCameraToDom(worldRef.current, cam);
  return;
}
if (mode.kind === 'marquee') {
  const { sx, sy } = viewportPointAt(clientSx, clientSy, mode.viewportRect);
  applyMarqueeLiveUpdate(mode, marqueeRef.current, sx, sy);
  return;
}
if (mode.kind === 'drag') {
  const { wx, wy } = screenToWorldAt(clientSx, clientSy, mode.viewportRect);
  applyDragLiveUpdate(mode, wx, wy);
  return;
}
if (mode.kind === 'lineEndpoint') {
  const { wx, wy } = screenToWorldAt(clientSx, clientSy, mode.viewportRect);
  applyLineEndpointLiveUpdate(mode, wx, wy);
  return;
}
if (mode.kind === 'resize') {
  const { wx, wy } = screenToWorldAt(clientSx, clientSy, mode.viewportRect);
  applyResizeLiveUpdate(mode, wx, wy);
  return;
}
`;

const validWheelHotPath = `
e.preventDefault();
if (isWheelBurstStart(wheelCommitRef.current)) {
  readViewportRect();
  setWorldWillChange(worldRef.current, true);
}
const cam = cameraRef.current;
const next = e.ctrlKey || e.metaKey
  ? zoomCameraByWheel(cam, viewportPointAt(e.clientX, e.clientY, viewportRectRef.current), e.deltaY)
  : panCameraByWheel(cam, e.deltaX, e.deltaY);
cameraRef.current = next;
applyCameraToDom(worldRef.current, next);
scheduleWheelBurstCommit(
  wheelCommitRef.current,
  setTimeout,
  clearTimeout,
  () => {
  commitCamera(cameraRef.current);
  },
  WHEEL_COMMIT_DELAY,
);
cancelWheelBurstCommit(wheelCommitRef.current, clearTimeout, () => {});
`;

const validWheelCameraHelpers = `
export const WHEEL_ZOOM_SENSITIVITY = 0.0015;

export function panCameraByWheel(camera: Camera, deltaX: number, deltaY: number): Camera {
  return { ...camera, x: camera.x - deltaX, y: camera.y - deltaY };
}

export function zoomCameraByWheel(camera: Camera, cursor: ScreenPoint, deltaY: number): Camera {
  return zoomAtCursor(
    cursor,
    clampZoom(camera.k * Math.exp(-deltaY * WHEEL_ZOOM_SENSITIVITY)),
    camera,
  );
}
`;

const validWheelBurstCommitHelpers = `
export function isWheelBurstStart<TTimeout>(ref: WheelBurstCommitRef<TTimeout>): boolean {
  return ref.current === null;
}

export function scheduleWheelBurstCommit<TTimeout>(
  ref: WheelBurstCommitRef<TTimeout>,
  schedule: ScheduleTimeout<TTimeout>,
  clear: ClearTimeout<TTimeout>,
  onCommit: () => void,
  delay = WHEEL_COMMIT_DELAY,
): void {
  if (ref.current !== null) clear(ref.current);
  ref.current = schedule(() => {
    ref.current = null;
    onCommit();
  }, delay);
}

export function cancelWheelBurstCommit<TTimeout>(
  ref: WheelBurstCommitRef<TTimeout>,
  clear: ClearTimeout<TTimeout>,
  onCancel: () => void,
): boolean {
  if (ref.current === null) return false;
  clear(ref.current);
  ref.current = null;
  onCancel();
  return true;
}
`;

const validPanCameraHelpers = `
export function panStartMode(point: ClientPoint, camera: Camera): PanPointerMode {
  return {
    kind: 'pan',
    startSx: point.clientX,
    startSy: point.clientY,
    camStart: camera,
  };
}

export function panCameraForClient(mode: PanPointerMode, point: ClientPoint): Camera {
  return {
    ...mode.camStart,
    x: mode.camStart.x + (point.clientX - mode.startSx),
    y: mode.camStart.y + (point.clientY - mode.startSy),
  };
}
`;

const validPointerCommitHelpers = `
export function dragMoveCommit(mode: DragPointerMode, wx: number, wy: number): DragMoveCommit {
  const dx = wx - mode.startWx;
  const dy = wy - mode.startWy;
  return {
    dx,
    dy,
    command: isDragDeltaSignificant(dx, dy)
      ? { kind: 'moveObjects', ids: mode.ids, dx, dy }
      : null,
  };
}

export function lineEndpointCommit(mode: LineEndpointPointerMode, wx: number, wy: number): LineEndpointCommit {
  const geometry = lineEndpointGeometry(mode, wx - mode.startWx, wy - mode.startWy);
  if (!didLineEndpointMove(mode.endpoint, mode.start, geometry)) {
    return { geometry, command: null };
  }
  return {
    geometry,
    command: {
      kind: 'setLineEndpoint',
      id: mode.id,
      endpoint: mode.endpoint,
      x: mode.endpoint === 'start' ? geometry.x1 : geometry.x2,
      y: mode.endpoint === 'start' ? geometry.y1 : geometry.y2,
    },
  };
}

export function resizeCommit(mode: ResizePointerMode, wx: number, wy: number): ResizeCommit {
  const geometry = resizeGeometry(mode.start, mode.handle, wx - mode.startWx, wy - mode.startWy);
  return {
    geometry,
    command: didResizeBoxChange(mode.start, geometry)
      ? { kind: 'resizeObject', id: mode.id, ...geometry }
      : null,
  };
}
`;

const validPointerLiveUpdateHelper = `
export function applyMarqueeLiveUpdate(
  mode: MarqueePointerMode,
  el: HTMLElement | null,
  sx: number,
  sy: number,
): ReturnType<typeof marqueeViewportBox> {
  mode.curSx = sx;
  mode.curSy = sy;
  const box = marqueeViewportBox(mode.startSx, mode.startSy, sx, sy);
  if (el) {
    el.style.display = 'block';
    el.style.left = \`\${box.left}px\`;
    el.style.top = \`\${box.top}px\`;
    el.style.width = \`\${box.w}px\`;
    el.style.height = \`\${box.h}px\`;
  }
  return box;
}

export function applyDragLiveUpdate(mode: DragPointerMode, wx: number, wy: number): void {
  const dx = wx - mode.startWx;
  const dy = wy - mode.startWy;
  for (const target of mode.targets) {
    target.el.style.transform = dragTransformForPlan(target.transform, dx, dy);
  }
}

export function applyLineEndpointLiveUpdate(
  mode: LineEndpointPointerMode,
  wx: number,
  wy: number,
): LineGeometry {
  const geometry = lineEndpointGeometry(mode, wx - mode.startWx, wy - mode.startWy);
  applyLineGeometry(mode.el, mode.lineEls, geometry);
  moveLineEndpointHandle(mode.handleEl, mode.endpoint, geometry);
  return geometry;
}

export function applyResizeLiveUpdate(mode: ResizePointerMode, wx: number, wy: number): BoxGeometry {
  const geometry = resizeGeometry(mode.start, mode.handle, wx - mode.startWx, wy - mode.startWy);
  applyBoxGeometry(mode.el, geometry);
  applyResizeHandlesGeometry(mode.handleTargets, geometry);
  return geometry;
}
`;

const validPointerStartPlanHelper = `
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
`;

const validObjectDragStartHelper = `
export function objectDragStartIntent(
  selection: ReadonlySet<Id>,
  id: Id,
  shiftKey: boolean,
  obj: Obj | undefined,
): ObjectDragStartIntent {
  const intent = objectPointerIntent(selection, id, shiftKey);
  if (intent.kind === 'toggleSelection') return intent;

  return {
    kind: 'startDrag',
    ids: intent.ids,
    nextSelection: intent.nextSelection,
    hideAdornmentId: intent.freshSelectionId && obj && hasDragAdornments(obj)
      ? intent.freshSelectionId
      : null,
  };
}

export function hasDragAdornments(obj: Obj): boolean {
  return obj.type === 'line' || obj.type === 'arrow' || obj.type === 'rect' || obj.type === 'ellipse';
}
`;

const validCollectTargets = `
function collectDragTargets(world: HTMLElement | null, ids: Id[]): DragTarget[] {
  if (!world) return [];

  if (ids.length === 1) {
    const escaped = cssEscape(ids[0]);
    const targets: DragTarget[] = [];
    const el = world.querySelector(\`[data-id="\${escaped}"]\`);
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
  for (const el of world.querySelectorAll(\`[data-adornment-for="\${escapedId}"]\`)) {
    if (isTransformableElement(el)) targets.push(dragTargetForElement(el));
  }
}
`;

const validResizeHandleCollection = `
function collectResizeHandleTargets(world: HTMLElement | null, id: Id): ResizeTarget[] {
  if (!world) return [];
  const escapedId = cssEscape(id);
  const targets: ResizeTarget[] = [];
  for (const el of world.querySelectorAll(\`[data-adornment-for="\${escapedId}"][data-resize-handle]\`)) {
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
`;

const validDragTransformPlan = `
function dragTransformPlanForElement(
  el: { hasAttribute(name: string): boolean; getAttribute?(name: string): string | null },
): DragTransformPlan {
  const baseTransform = el.getAttribute?.('data-drag-transform');
  if (baseTransform) return { kind: 'base', baseTransform };
  if (el.hasAttribute('data-adornment-for')) return { kind: 'adornment' };
  return { kind: 'plain' };
}

function dragTransformForPlan(plan: DragTransformPlan, dx: number, dy: number): string {
  if (plan.kind === 'base') return \`\${plan.baseTransform} translate(\${dx}px, \${dy}px)\`;
  if (plan.kind === 'adornment') return \`translate(calc(-50% + \${dx}px), calc(-50% + \${dy}px))\`;
  return \`translate(\${dx}px, \${dy}px)\`;
}
`;

const validResizeHandleGeometry = `
function applyResizeHandlesGeometry(targets: readonly ResizeTarget[], g: BoxGeometry): void {
  for (const target of targets) {
    const point = resizeHandlePoint(g, target.handle);
    if (!point) continue;
    target.el.style.left = \`\${point.x}px\`;
    target.el.style.top = \`\${point.y}px\`;
  }
}
`;

test('interaction hot-path audit accepts a pointermove that only mutates refs and DOM', () => {
  const result = runAudit(sourceForPointerMove(validHotPath));

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok(result.stdout.includes('Interaction hot-path audit passed'));
});

test('interaction hot-path audit rejects command dispatch inside pointermove', () => {
  const result = runAudit(sourceForPointerMove(`${validHotPath}\ndispatcher.dispatch({ kind: 'removeObjects', ids: [] });`));
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('must not call the command dispatcher'));
});

test('interaction hot-path audit rejects DOM queries inside pointermove', () => {
  const result = runAudit(sourceForPointerMove(`${validHotPath}\nworldRef.current.querySelectorAll('line');`));
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('must not query DOM per pointermove'));
});

test('interaction hot-path audit rejects viewport rect refreshes inside pointermove', () => {
  const result = runAudit(sourceForPointerMove(`${validHotPath}\nreadViewportRect();\nviewportRef.current.getBoundingClientRect();`));
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('must not refresh viewport rect per pointermove'));
  assert.ok(output.includes('must not read layout per pointermove'));
});

test('interaction hot-path audit rejects pointermove coordinate helpers without cached rects', () => {
  const result = runAudit(sourceForPointerMove(`${validHotPath}\nviewportPointAt(clientSx, clientSy);\nscreenToWorldAt(clientSx, clientSy);`));
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('must use the cached mode viewport rect for pointermove screen coordinates'));
  assert.ok(output.includes('must use the cached mode viewport rect for pointermove world coordinates'));
});

test('interaction hot-path audit rejects will-change toggles inside pointermove', () => {
  const result = runAudit(sourceForPointerMove(`${validHotPath}\nsetLineEndpointWillChange(mode.el, mode.handleEl, true);`));
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('must toggle will-change at interaction boundaries, not per pointermove'));
});

test('interaction hot-path audit rejects live update helpers that read layout', () => {
  const badLiveUpdate = validPointerLiveUpdateHelper.replace(
    'const dx = wx - mode.startWx;',
    'mode.targets[0].el.getBoundingClientRect();\n  const dx = wx - mode.startWx;',
  );
  const source = sourceForPointerMove(validHotPath).replace(validPointerLiveUpdateHelper, badLiveUpdate);
  const result = runAudit(source);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('pointerLiveUpdate'));
  assert.ok(output.includes('must not read layout'));
});

test('interaction hot-path audit rejects live update helpers that dispatch commands', () => {
  const badLiveUpdate = validPointerLiveUpdateHelper.replace(
    'applyBoxGeometry(mode.el, geometry);',
    "dispatcher.dispatch({ kind: 'removeObjects', ids: [] });\n  applyBoxGeometry(mode.el, geometry);",
  );
  const source = sourceForPointerMove(validHotPath).replace(validPointerLiveUpdateHelper, badLiveUpdate);
  const result = runAudit(source);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('pointerLiveUpdate'));
  assert.ok(output.includes('must not call the command dispatcher'));
});

test('interaction hot-path audit rejects missing line endpoint cleanup on pointerup', () => {
  const source = sourceForPointerMove(validHotPath).replace(
    '      clearLineEndpointWillChange(mode);\n',
    '',
  );
  const result = runAudit(source);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('onPointerUp is missing required hot-path token: clearLineEndpointWillChange(mode)'));
});

test('interaction hot-path audit rejects raw line endpoint will-change writes on pointerup', () => {
  const source = sourceForPointerMove(validHotPath).replace(
    '      clearLineEndpointWillChange(mode);\n',
    '      setLineEndpointWillChange(mode.el, mode.handleEl, false);\n',
  );
  const result = runAudit(source);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('must clear will-change through pointer rollback helpers'));
});

test('interaction hot-path audit rejects pointer commit helpers without drag thresholding', () => {
  const source = sourceForPointerMove(validHotPath).replace(
    'isDragDeltaSignificant(dx, dy)',
    'true',
  );
  const result = runAudit(source);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('pointerCommit is missing required hot-path token: isDragDeltaSignificant(dx, dy)'));
});

test('interaction hot-path audit rejects pointer start helpers without line/arrow type guards', () => {
  const source = sourceForPointerMove(validHotPath).replace(
    "obj.type !== 'line' && obj.type !== 'arrow'",
    'false',
  );
  const result = runAudit(source);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes("pointerStartPlan is missing required hot-path token: obj.type !== 'line' && obj.type !== 'arrow'"));
});

test('interaction hot-path audit rejects pointerdown without object drag start helper', () => {
  const source = sourceForPointerMove(validHotPath).replace(
    'const intent = objectDragStartIntent(selectionRef.current, id, e.shiftKey, obj);',
    'const intent = objectPointerIntent(selectionRef.current, id, e.shiftKey);',
  );
  const result = runAudit(source);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('onPointerDown is missing required hot-path token: const intent = objectDragStartIntent(selectionRef.current, id, e.shiftKey, obj)'));
});

test('interaction hot-path audit rejects object drag start helpers without adornment filtering', () => {
  const source = sourceForPointerMove(validHotPath).replace(
    'hideAdornmentId: intent.freshSelectionId && obj && hasDragAdornments(obj)',
    'hideAdornmentId: intent.freshSelectionId',
  );
  const result = runAudit(source);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('objectDragStart is missing required hot-path token: hideAdornmentId: intent.freshSelectionId && obj && hasDragAdornments(obj)'));
});

test('interaction hot-path audit rejects missing resize cleanup on pointercancel', () => {
  const source = sourceForPointerMove(validHotPath).replace(
    "    } else if (mode.kind === 'resize') {\n      restoreResizeDom(mode);\n",
    '',
  );
  const result = runAudit(source);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('onPointerCancel is missing required hot-path token: restoreResizeDom(mode)'));
});

test('interaction hot-path audit rejects missing required interaction modes', () => {
  const result = runAudit(sourceForPointerMove(validHotPath.replace("mode.kind === 'lineEndpoint'", "mode.kind === 'ignored'")));
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes("missing required hot-path token: mode.kind === 'lineEndpoint'"));
});

test('interaction hot-path audit rejects line endpoint DOM queries in the hook', () => {
  const source = sourceForPointerMove(validHotPath).replace(
    validStartLineEndpoint,
    `
const startLineEndpoint = useCallback(
  (e: React.PointerEvent<HTMLElement>, id: Id, endpoint: LineEndpoint): void => {
    const obj = snapshotRef.current.objects.get(id);
    if (!obj || (obj.type !== 'line' && obj.type !== 'arrow')) return;
    const el = worldRef.current?.querySelector(\`[data-id="\${id}"]\`);
    if (!(el instanceof SVGSVGElement)) return;
    modeRef.current = {
      kind: 'lineEndpoint',
      id,
      endpoint,
      start: { x1: obj.x1, y1: obj.y1, x2: obj.x2, y2: obj.y2 },
      el,
      lineEls: Array.from(el.querySelectorAll('line')),
    };
  },
  [],
);
`,
  );
  const result = runAudit(source);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('startLineEndpoint is missing required hot-path token: const targets = collectLineEndpointTargets(worldRef.current, id)'));
  assert.ok(output.includes('must collect line endpoint DOM targets through domTargets helpers'));
});

test('interaction hot-path audit rejects line endpoint resize without boundary will-change setup', () => {
  const badStartLineEndpoint = validStartLineEndpoint.replace(
    '    setLineEndpointWillChange(targets.el, handleEl, true);\n',
    '',
  );
  const source = sourceForPointerMove(validHotPath).replace(validStartLineEndpoint, badStartLineEndpoint);
  const result = runAudit(source);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(
    output.includes(
      'startLineEndpoint is missing required hot-path token: setLineEndpointWillChange(targets.el, handleEl, true)',
    ),
  );
});

test('interaction hot-path audit rejects resize DOM queries in the hook', () => {
  const source = sourceForPointerMove(validHotPath).replace(
    validStartResize,
    `
const startResize = useCallback(
  (e: React.PointerEvent<HTMLElement>, id: Id, handle: ResizeHandle): void => {
    const obj = snapshotRef.current.objects.get(id);
    if (!obj || (obj.type !== 'rect' && obj.type !== 'ellipse')) return;
    const el = worldRef.current?.querySelector(\`[data-id="\${id}"]\`);
    if (!(el instanceof HTMLElement)) return;
    const handleTargets = collectResizeHandleTargets(worldRef.current, id);
    setResizeWillChange([el, ...resizeTargetElements(handleTargets)], true);
    modeRef.current = {
      kind: 'resize',
      id,
      handle,
      start: { x: obj.x, y: obj.y, w: obj.w, h: obj.h },
      el,
      handleTargets,
    };
  },
  [],
);
`,
  );
  const result = runAudit(source);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('startResize is missing required hot-path token: const targets = collectBoxResizeTargets(worldRef.current, id)'));
  assert.ok(output.includes('must collect resize DOM targets through domTargets helpers'));
});

test('interaction hot-path audit rejects collecting drag elements without hiding fresh adornments', () => {
  const badPointerDown = `
const onPointerDown = useCallback(
  (e: React.PointerEvent<HTMLDivElement>) => {
    const id = objectAt(e.target);
    if (id) {
      const obj = snapshotRef.current.objects.get(id);
      const intent = objectDragStartIntent(selectionRef.current, id, e.shiftKey, obj);
      if (intent.kind === 'toggleSelection') {
        commitSelection(intent.nextSelection);
        return;
      }
      const targets = collectDragTargets(worldRef.current, intent.ids);
      if (intent.nextSelection) {
        const nextSelection = intent.nextSelection;
        commitSelection(nextSelection);
      }
      modeRef.current = { kind: 'drag', startWx: 0, startWy: 0, ids: intent.ids, targets };
    }
  },
  [],
);
`;
  const source = sourceForPointerMove(validHotPath).replace(validPointerDown, badPointerDown);
  const result = runAudit(source);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('onPointerDown is missing required hot-path token: intent.hideAdornmentId'));
  assert.ok(output.includes('onPointerDown is missing required hot-path token: hideDragAdornments(intent.hideAdornmentId)'));
  assert.ok(
    output.includes(
      'onPointerDown is missing required hot-path token: setAdornmentVisibility(worldRef.current, intent.hideAdornmentId, false)',
    ),
  );
  assert.ok(output.includes('must commit the new solo selection before collecting drag targets'));
});

test('interaction hot-path audit rejects wheel React commits before the burst timeout', () => {
  const badWheelHotPath = validWheelHotPath.replace(
    'scheduleWheelBurstCommit(',
    'commitCamera(cameraRef.current);\nscheduleWheelBurstCommit(',
  );
  const result = runAudit(sourceForPointerMove(`${validHotPath}`, badWheelHotPath));
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('must commit React state only inside the wheel burst timeout'));
});

test('interaction hot-path audit rejects wheel React commits after the burst timeout', () => {
  const result = runAudit(sourceForPointerMove(`${validHotPath}`, `${validWheelHotPath}\ncommitCamera(cameraRef.current);`));
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('must call commitCamera exactly once in the wheel region'));
  assert.ok(output.includes('must commit React state only inside the wheel burst timeout'));
});

test('interaction hot-path audit rejects React state setters inside wheel handling', () => {
  const result = runAudit(sourceForPointerMove(`${validHotPath}`, `${validWheelHotPath}\nsetCamera(cameraRef.current);`));
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('must not call React state setters'));
});

test('interaction hot-path audit rejects wheel will-change writes outside burst start', () => {
  const badWheelHotPath = validWheelHotPath.replace(
    'applyCameraToDom(worldRef.current, next);',
    'setWorldWillChange(worldRef.current, true);\napplyCameraToDom(worldRef.current, next);',
  );
  const result = runAudit(sourceForPointerMove(`${validHotPath}`, badWheelHotPath));
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('must call setWorldWillChange(worldRef.current, true) exactly once in the wheel region'));
  assert.ok(output.includes('must enable wheel will-change only when a wheel burst starts'));
});

test('interaction hot-path audit rejects DOM reads in wheel camera math helpers', () => {
  const badWheelCameraHelpers = validWheelCameraHelpers.replace(
    'return zoomAtCursor(',
    'document.body.getBoundingClientRect();\n  return zoomAtCursor(',
  );
  const source = sourceForPointerMove(validHotPath).replace(validWheelCameraHelpers, badWheelCameraHelpers);
  const result = runAudit(source);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('wheelCamera'));
  assert.ok(output.includes('must stay DOM-free'));
  assert.ok(output.includes('must not read layout'));
});

test('interaction hot-path audit rejects per-selected-id DOM queries at drag start', () => {
  const source = sourceForPointerMove(validHotPath).replace(
    validCollectTargets,
    `
function collectDragTargets(world: HTMLElement | null, ids: Id[]): DragTarget[] {
  if (!world) return [];
  const targets: DragTarget[] = [];
  for (const id of ids) {
    const el = world.querySelector(\`[data-id="\${cssEscape(id)}"]\`);
    if (el && isTransformableElement(el)) targets.push(dragTargetForElement(el));
  }
  return targets;
}

function collectAdornmentEls(world: HTMLElement, escapedId: string, targets: DragTarget[]): void {}
`,
  );
  const result = runAudit(source);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('collectDragTargets is missing required hot-path token: if (ids.length === 1)'));
  assert.ok(output.includes('must not query DOM once per selected id'));
});

test('interaction hot-path audit rejects drag collection without adornments', () => {
  const source = sourceForPointerMove(validHotPath).replace(
    validCollectTargets,
    `
function collectDragTargets(world: HTMLElement | null, ids: Id[]): DragTarget[] {
  if (!world) return [];

  if (ids.length === 1) {
    const el = world.querySelector(\`[data-id="\${cssEscape(ids[0])}"]\`);
    return el && isTransformableElement(el) ? [dragTargetForElement(el)] : [];
  }

  const wanted = new Set(ids);
  const byId = new Map<Id, DragTarget>();
  for (const el of world.querySelectorAll('[data-id]')) {
    const id = el.getAttribute('data-id');
    if (!id || !wanted.has(id) || !isTransformableElement(el)) continue;
    byId.set(id, dragTargetForElement(el));
  }

  const targets: DragTarget[] = [];
  for (const id of ids) {
    const target = byId.get(id);
    if (target) targets.push(target);
  }
  return targets;
}

function collectAdornmentEls(world: HTMLElement, escapedId: string, targets: DragTarget[]): void {}
`,
  );
  const result = runAudit(source);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes("collectDragTargets is missing required hot-path token: world.querySelectorAll('[data-adornment-for]')"));
  assert.ok(output.includes('collectDragTargets is missing required hot-path token: collectAdornmentEls(world, escaped, targets)'));
});

test('interaction hot-path audit rejects adornment drag transforms that drop center offset', () => {
  const badDragTransform = validDragTransformPlan.replace(
    "return `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;",
    "return `translate(${dx}px, ${dy}px)`;",
  );
  const source = sourceForPointerMove(validHotPath).replace(validDragTransformPlan, badDragTransform);
  const result = runAudit(source);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(
    output.includes(
      'dragTransformForPlan is missing required hot-path token: translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))',
    ),
  );
});

test('interaction hot-path audit rejects resize handle geometry that rereads handle attributes', () => {
  const badResizeHandleGeometry = `
function applyResizeHandlesGeometry(targets: readonly ResizeTarget[], g: BoxGeometry): void {
  for (const target of targets) {
    const handle = target.el.getAttribute('data-resize-handle');
    const point = resizeHandlePoint(g, handle);
    if (!point) continue;
    target.el.style.left = \`\${point.x}px\`;
    target.el.style.top = \`\${point.y}px\`;
  }
}
`;
  const source = sourceForPointerMove(validHotPath).replace(validResizeHandleGeometry, badResizeHandleGeometry);
  const result = runAudit(source);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('must use cached resize handle targets per pointermove'));
  assert.ok(output.includes('getAttribute('));
});
