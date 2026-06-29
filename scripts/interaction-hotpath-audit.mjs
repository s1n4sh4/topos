#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import process from 'node:process';

const explicitFile = argValue('--file');
const interactionFile = explicitFile ?? 'src/interaction/useInteraction.ts';
const transformFile = argValue('--transform-file') ?? (explicitFile ? interactionFile : 'src/interaction/transformGeometry.ts');
const domTargetsFile = argValue('--dom-targets-file') ?? (explicitFile ? interactionFile : 'src/interaction/domTargets.ts');
const wheelCameraFile = argValue('--wheel-camera-file') ?? (explicitFile ? interactionFile : 'src/interaction/wheelCamera.ts');
const wheelBurstFile = argValue('--wheel-burst-file') ?? (explicitFile ? interactionFile : 'src/interaction/wheelBurstCommit.ts');
const panCameraFile = argValue('--pan-camera-file') ?? (explicitFile ? interactionFile : 'src/interaction/panCamera.ts');
const pointerCommitFile = argValue('--pointer-commit-file') ?? (explicitFile ? interactionFile : 'src/interaction/pointerCommit.ts');
const pointerLiveUpdateFile = argValue('--pointer-live-update-file') ?? (explicitFile ? interactionFile : 'src/interaction/pointerLiveUpdate.ts');
const pointerStartFile = argValue('--pointer-start-file') ?? (explicitFile ? interactionFile : 'src/interaction/pointerStartPlan.ts');
const objectDragStartFile = argValue('--object-drag-start-file') ?? (explicitFile ? interactionFile : 'src/interaction/objectDragStart.ts');
const sources = new Map();

const checks = [
  {
    name: 'onPointerDown',
    start: 'const onPointerDown = useCallback(',
    end: 'const onPointerMove = useCallback(',
    required: [
      'const obj = snapshotRef.current.objects.get(id)',
      'const intent = objectDragStartIntent(selectionRef.current, id, e.shiftKey, obj)',
      "intent.kind === 'toggleSelection'",
      'commitSelection(intent.nextSelection)',
      'intent.hideAdornmentId',
      'const nextSelection = intent.nextSelection',
      'hideDragAdornments(intent.hideAdornmentId)',
      'setAdornmentVisibility(worldRef.current, intent.hideAdornmentId, false)',
      'commitSelection(nextSelection)',
      'const viewportRect = readViewportRect()',
      'screenToWorldAt(clientSx, clientSy, viewportRect)',
      'const targets = collectDragTargets(worldRef.current, intent.ids)',
      'ids: intent.ids',
    ],
    forbidden: [],
    ordered: [
      {
        before: 'hideDragAdornments(intent.hideAdornmentId)',
        after: 'setAdornmentVisibility(worldRef.current, intent.hideAdornmentId, false)',
        message: 'must hide existing fresh line/arrow adornment DOM before collecting drag elements',
      },
      {
        before: 'setAdornmentVisibility(worldRef.current, intent.hideAdornmentId, false)',
        after: 'commitSelection(nextSelection)',
        message: 'must hide fresh line/arrow adornments before committing new solo selection',
      },
      {
        before: 'commitSelection(nextSelection)',
        after: 'const targets = collectDragTargets(worldRef.current, intent.ids)',
        message: 'must commit the new solo selection before collecting drag targets',
      },
    ],
  },
  {
    name: 'startLineEndpoint',
    start: 'const startLineEndpoint = useCallback(',
    end: 'const startResize = useCallback(',
    required: [
      'const targets = collectLineEndpointTargets(worldRef.current, id)',
      'if (!targets) return',
      'const handleEl = e.currentTarget instanceof HTMLElement ? e.currentTarget : null',
      'const mode = lineEndpointStartMode(obj, { id, endpoint, wx, wy, viewportRect, targets, handleEl })',
      'if (!mode) return',
      'setLineEndpointWillChange(targets.el, handleEl, true)',
      'modeRef.current = mode',
    ],
    forbidden: [
      { pattern: /\bquerySelector(All)?\s*\(/g, message: 'must collect line endpoint DOM targets through domTargets helpers' },
    ],
  },
  {
    name: 'startResize',
    start: 'const startResize = useCallback(',
    end: 'const onPointerDown = useCallback(',
    required: [
      'const targets = collectBoxResizeTargets(worldRef.current, id)',
      'if (!targets) return',
      'const mode = resizeStartMode(obj, { id, handle, wx, wy, viewportRect, targets })',
      'if (!mode) return',
      'setResizeWillChange([targets.el, ...resizeTargetElements(targets.handleTargets)], true)',
      'modeRef.current = mode',
    ],
    forbidden: [
      { pattern: /\bquerySelector(All)?\s*\(/g, message: 'must collect resize DOM targets through domTargets helpers' },
    ],
  },
  {
    name: 'onPointerMove',
    start: 'const onPointerMove = useCallback(',
    end: 'const onPointerUp = useCallback(',
    required: [
      "mode.kind === 'pan'",
      "mode.kind === 'marquee'",
      "mode.kind === 'drag'",
      "mode.kind === 'lineEndpoint'",
      "mode.kind === 'resize'",
      'applyCameraToDom',
      'applyMarqueeLiveUpdate(mode, marqueeRef.current, sx, sy)',
      'applyDragLiveUpdate(mode, wx, wy)',
      'applyLineEndpointLiveUpdate(mode, wx, wy)',
      'applyResizeLiveUpdate(mode, wx, wy)',
      'viewportPointAt(clientSx, clientSy, mode.viewportRect)',
      'screenToWorldAt(clientSx, clientSy, mode.viewportRect)',
      'panCameraForClient(mode, { clientX: clientSx, clientY: clientSy })',
    ],
    forbidden: [
      { pattern: /dispatcher\./g, message: 'must not call the command dispatcher' },
      { pattern: /\bflushSync\s*\(/g, message: 'must not force React commits' },
      { pattern: /\bset[A-Z][A-Za-z0-9_]*\s*\(/g, message: 'must not call React state setters' },
      { pattern: /\bcommit(Camera|Selection)\s*\(/g, message: 'must not commit React state' },
      { pattern: /\b(beginEdit|endEdit|handleExit)\s*\(/g, message: 'must not transition editor React state' },
      { pattern: /\bset(LineEndpoint|Resize)WillChange\s*\(/g, message: 'must toggle will-change at interaction boundaries, not per pointermove' },
      { pattern: /\bquerySelector(All)?\s*\(/g, message: 'must not query DOM per pointermove' },
      { pattern: /\bgetBoundingClientRect\s*\(/g, message: 'must not read layout per pointermove' },
      { pattern: /\b(get|has)Attribute\s*\(/g, message: 'must not read DOM attributes per pointermove' },
      { pattern: /\bdragTransform(ForElement|PlanForElement)\s*\(/g, message: 'must use cached drag transform plans per pointermove' },
      { pattern: /\breadViewportRect\s*\(/g, message: 'must not refresh viewport rect per pointermove' },
      {
        pattern: /\bviewportPointAt\s*\(\s*clientSx\s*,\s*clientSy\s*\)/g,
        message: 'must use the cached mode viewport rect for pointermove screen coordinates',
      },
      {
        pattern: /\bscreenToWorldAt\s*\(\s*clientSx\s*,\s*clientSy\s*\)/g,
        message: 'must use the cached mode viewport rect for pointermove world coordinates',
      },
    ],
  },
  {
    name: 'pointerLiveUpdate',
    file: pointerLiveUpdateFile,
    start: 'export function applyMarqueeLiveUpdate(',
    end: null,
    required: [
      'mode.curSx = sx',
      'mode.curSy = sy',
      'const box = marqueeViewportBox(mode.startSx, mode.startSy, sx, sy)',
      "el.style.display = 'block'",
      'el.style.left = `${box.left}px`',
      'el.style.top = `${box.top}px`',
      'el.style.width = `${box.w}px`',
      'el.style.height = `${box.h}px`',
      'export function applyDragLiveUpdate(',
      'const dx = wx - mode.startWx',
      'const dy = wy - mode.startWy',
      'for (const target of mode.targets)',
      'target.el.style.transform = dragTransformForPlan(target.transform, dx, dy)',
      'export function applyLineEndpointLiveUpdate(',
      'const geometry = lineEndpointGeometry(mode, wx - mode.startWx, wy - mode.startWy)',
      'applyLineGeometry(mode.el, mode.lineEls, geometry)',
      'moveLineEndpointHandle(mode.handleEl, mode.endpoint, geometry)',
      'return geometry',
      'export function applyResizeLiveUpdate(',
      'const geometry = resizeGeometry(mode.start, mode.handle, wx - mode.startWx, wy - mode.startWy)',
      'applyBoxGeometry(mode.el, geometry)',
      'applyResizeHandlesGeometry(mode.handleTargets, geometry)',
    ],
    forbidden: [
      { pattern: /dispatcher\./g, message: 'must not call the command dispatcher' },
      { pattern: /\bflushSync\s*\(/g, message: 'must not force React commits' },
      { pattern: /\bset[A-Z][A-Za-z0-9_]*\s*\(/g, message: 'must not call React state setters' },
      { pattern: /\b(window|document)\b/g, message: 'must stay DOM-global-free' },
      { pattern: /\bquerySelector(All)?\s*\(/g, message: 'must not query DOM' },
      { pattern: /\bgetBoundingClientRect\s*\(/g, message: 'must not read layout' },
      { pattern: /\b(get|has)Attribute\s*\(/g, message: 'must use cached drag/resize target metadata' },
    ],
  },
  {
    name: 'onPointerUp',
    start: 'const onPointerUp = useCallback(',
    end: 'const onPointerCancel = useCallback(',
    required: [
      "mode.kind === 'drag'",
      'const drag = dragMoveCommit(mode, wx, wy)',
      'if (!drag.command)',
      'const command = drag.command',
      "mode.kind === 'lineEndpoint'",
      'const line = lineEndpointCommit(mode, wx, wy)',
      'if (!line.command)',
      'restoreLineEndpointDom(mode)',
      'clearLineEndpointWillChange(mode)',
      'const command = line.command',
      "mode.kind === 'resize'",
      'const resize = resizeCommit(mode, wx, wy)',
      'if (!resize.command)',
      'restoreResizeDom(mode)',
      'clearResizeWillChange(mode)',
      'const command = resize.command',
    ],
    forbidden: [
      { pattern: /\bset(LineEndpoint|Resize)WillChange\s*\(/g, message: 'must clear will-change through pointer rollback helpers' },
    ],
    ordered: [
      {
        before: 'clearLineEndpointWillChange(mode)',
        after: 'const command = line.command',
        message: 'must clear line endpoint will-change before dispatching the endpoint command',
      },
      {
        before: 'clearResizeWillChange(mode)',
        after: 'const command = resize.command',
        message: 'must clear resize will-change before dispatching the resize command',
      },
    ],
  },
  {
    name: 'pointerCommit',
    file: pointerCommitFile,
    start: 'export function dragMoveCommit(',
    end: null,
    required: [
      'isDragDeltaSignificant(dx, dy)',
      "kind: 'moveObjects'",
      'ids: mode.ids',
      'lineEndpointGeometry(mode, wx - mode.startWx, wy - mode.startWy)',
      'didLineEndpointMove(mode.endpoint, mode.start, geometry)',
      "kind: 'setLineEndpoint'",
      "x: mode.endpoint === 'start' ? geometry.x1 : geometry.x2",
      "y: mode.endpoint === 'start' ? geometry.y1 : geometry.y2",
      'resizeGeometry(mode.start, mode.handle, wx - mode.startWx, wy - mode.startWy)',
      'didResizeBoxChange(mode.start, geometry)',
      "kind: 'resizeObject'",
    ],
    forbidden: [
      { pattern: /dispatcher\./g, message: 'must not call the command dispatcher' },
      { pattern: /\bflushSync\s*\(/g, message: 'must not force React commits' },
      { pattern: /\bset[A-Z][A-Za-z0-9_]*\s*\(/g, message: 'must not call React state setters' },
      { pattern: /\b(window|document)\b/g, message: 'must stay DOM-free' },
      { pattern: /\bquerySelector(All)?\s*\(/g, message: 'must not query DOM' },
      { pattern: /\bgetBoundingClientRect\s*\(/g, message: 'must not read layout' },
    ],
  },
  {
    name: 'pointerStartPlan',
    file: pointerStartFile,
    start: 'export function lineEndpointStartMode(',
    end: null,
    required: [
      "obj.type !== 'line' && obj.type !== 'arrow'",
      "kind: 'lineEndpoint'",
      'id: args.id',
      'endpoint: args.endpoint',
      'startWx: args.wx',
      'startWy: args.wy',
      'viewportRect: args.viewportRect',
      'start: { x1: obj.x1, y1: obj.y1, x2: obj.x2, y2: obj.y2 }',
      'el: args.targets.el',
      'lineEls: args.targets.lineEls',
      'handleEl: args.handleEl',
      "obj.type !== 'rect' && obj.type !== 'ellipse'",
      "kind: 'resize'",
      'handle: args.handle',
      'start: { x: obj.x, y: obj.y, w: obj.w, h: obj.h }',
      'handleTargets: args.targets.handleTargets',
    ],
    forbidden: [
      { pattern: /dispatcher\./g, message: 'must not call the command dispatcher' },
      { pattern: /\bflushSync\s*\(/g, message: 'must not force React commits' },
      { pattern: /\bset[A-Z][A-Za-z0-9_]*\s*\(/g, message: 'must not call React state setters' },
      { pattern: /\b(window|document)\b/g, message: 'must stay DOM-free' },
      { pattern: /\bquerySelector(All)?\s*\(/g, message: 'must not query DOM' },
      { pattern: /\bgetBoundingClientRect\s*\(/g, message: 'must not read layout' },
    ],
  },
  {
    name: 'objectDragStart',
    file: objectDragStartFile,
    start: 'export function objectDragStartIntent(',
    end: null,
    required: [
      'objectPointerIntent(selection, id, shiftKey)',
      "intent.kind === 'toggleSelection'",
      'ids: intent.ids',
      'nextSelection: intent.nextSelection',
      'hideAdornmentId: intent.freshSelectionId && obj && hasDragAdornments(obj)',
      'export function hasDragAdornments(obj: Obj): boolean',
      "obj.type === 'line' || obj.type === 'arrow' || obj.type === 'rect' || obj.type === 'ellipse'",
    ],
    forbidden: [
      { pattern: /dispatcher\./g, message: 'must not call the command dispatcher' },
      { pattern: /\bflushSync\s*\(/g, message: 'must not force React commits' },
      { pattern: /\bset[A-Z][A-Za-z0-9_]*\s*\(/g, message: 'must not call React state setters' },
      { pattern: /\b(window|document)\b/g, message: 'must stay DOM-free' },
      { pattern: /\bquerySelector(All)?\s*\(/g, message: 'must not query DOM' },
      { pattern: /\bgetBoundingClientRect\s*\(/g, message: 'must not read layout' },
    ],
  },
  {
    name: 'onPointerCancel',
    start: 'const onPointerCancel = useCallback(',
    end: '// --- Wheel: plain scroll pans, ctrl/cmd+scroll zooms at the cursor --------',
    required: [
      "mode.kind === 'pan'",
      'setWorldWillChange(worldRef.current, false)',
      "mode.kind === 'drag'",
      'clearDragTargets(mode.targets)',
      'showDragAdornments()',
      "mode.kind === 'lineEndpoint'",
      'restoreLineEndpointDom(mode)',
      "mode.kind === 'resize'",
      'restoreResizeDom(mode)',
    ],
    forbidden: [
      { pattern: /dispatcher\./g, message: 'must not call the command dispatcher on pointer cancel' },
      { pattern: /\bflushSync\s*\(/g, message: 'must not force React commits on pointer cancel' },
      { pattern: /\bset(LineEndpoint|Resize)WillChange\s*\(/g, message: 'must clear will-change through pointer rollback helpers' },
    ],
  },
  {
    name: 'wheel',
    start: '// --- Wheel: plain scroll pans, ctrl/cmd+scroll zooms at the cursor --------',
    end: '// --- Keyboard: space (pan), undo/redo, delete ---------------------------',
    required: [
      "addEventListener('wheel', native, { passive: false })",
      "removeEventListener('wheel', native)",
      'e.preventDefault()',
      'zoomCameraByWheel',
      'panCameraByWheel',
      'isWheelBurstStart(wheelCommitRef.current)',
      'readViewportRect()',
      'setWorldWillChange(worldRef.current, true)',
      'viewportPointAt(e.clientX, e.clientY, viewportRectRef.current)',
      'cameraRef.current = next',
      'applyCameraToDom',
      'scheduleWheelBurstCommit(',
      'setTimeout',
      'clearTimeout',
      'WHEEL_COMMIT_DELAY',
      'commitCamera(cameraRef.current)',
      'cancelWheelBurstCommit(wheelCommitRef.current, clearTimeout',
    ],
    forbidden: [
      { pattern: /dispatcher\./g, message: 'must not call the command dispatcher' },
      { pattern: /\bflushSync\s*\(/g, message: 'must not force React commits' },
      { pattern: /\bset(Camera|Selection|SpaceHeld|EditingId|EditingIsNew)\s*\(/g, message: 'must not call React state setters' },
      { pattern: /\b(beginEdit|endEdit|handleExit)\s*\(/g, message: 'must not transition editor React state' },
      { pattern: /\bquerySelector(All)?\s*\(/g, message: 'must not query DOM per wheel event' },
    ],
    scopedCommit: {
      pattern: /\bcommitCamera\s*\(/g,
      start: 'scheduleWheelBurstCommit(',
      end: 'WHEEL_COMMIT_DELAY,',
      message: 'must commit React state only inside the wheel burst timeout',
    },
    scopedCalls: [
      {
        pattern: /\bsetWorldWillChange\s*\(\s*worldRef\.current\s*,\s*true\s*\)/g,
        start: 'if (isWheelBurstStart(wheelCommitRef.current)) {',
        end: 'const cam = cameraRef.current;',
        message: 'must enable wheel will-change only when a wheel burst starts',
        countMessage: 'must call setWorldWillChange(worldRef.current, true) exactly once in the wheel region',
      },
    ],
  },
  {
    name: 'wheelBurstCommit',
    file: wheelBurstFile,
    start: 'export function isWheelBurstStart',
    end: null,
    required: [
      'return ref.current === null',
      'export function scheduleWheelBurstCommit',
      'if (ref.current !== null) clear(ref.current)',
      'ref.current = schedule(() =>',
      'ref.current = null',
      'onCommit()',
      'export function cancelWheelBurstCommit',
      'onCancel()',
    ],
    forbidden: [
      { pattern: /dispatcher\./g, message: 'must not call the command dispatcher' },
      { pattern: /\bset[A-Z][A-Za-z0-9_]*\s*\(/g, message: 'must not call React state setters' },
      { pattern: /\bcommit(Camera|Selection)\s*\(/g, message: 'must not commit React state directly' },
      { pattern: /\b(window|document)\b/g, message: 'must stay DOM-free' },
      { pattern: /\bquerySelector(All)?\s*\(/g, message: 'must not query DOM' },
      { pattern: /\bgetBoundingClientRect\s*\(/g, message: 'must not read layout' },
    ],
  },
  {
    name: 'panCamera',
    file: panCameraFile,
    start: 'export function panStartMode(',
    end: null,
    required: [
      "kind: 'pan'",
      'startSx: point.clientX',
      'startSy: point.clientY',
      'camStart: camera',
      'export function panCameraForClient(',
      'x: mode.camStart.x + (point.clientX - mode.startSx)',
      'y: mode.camStart.y + (point.clientY - mode.startSy)',
    ],
    forbidden: [
      { pattern: /dispatcher\./g, message: 'must not call the command dispatcher' },
      { pattern: /\bflushSync\s*\(/g, message: 'must not force React commits' },
      { pattern: /\bset[A-Z][A-Za-z0-9_]*\s*\(/g, message: 'must not call React state setters' },
      { pattern: /\b(window|document)\b/g, message: 'must stay DOM-free' },
      { pattern: /\bquerySelector(All)?\s*\(/g, message: 'must not query DOM' },
      { pattern: /\bgetBoundingClientRect\s*\(/g, message: 'must not read layout' },
    ],
  },
  {
    name: 'wheelCamera',
    file: wheelCameraFile,
    start: 'export function panCameraByWheel(',
    end: null,
    required: [
      'x: camera.x - deltaX',
      'y: camera.y - deltaY',
      'export function zoomCameraByWheel(',
      'zoomAtCursor(',
      'clampZoom(camera.k * Math.exp(-deltaY * WHEEL_ZOOM_SENSITIVITY))',
    ],
    forbidden: [
      { pattern: /dispatcher\./g, message: 'must not call the command dispatcher' },
      { pattern: /\bset[A-Z][A-Za-z0-9_]*\s*\(/g, message: 'must not call React state setters' },
      { pattern: /\b(window|document)\b/g, message: 'must stay DOM-free' },
      { pattern: /\bquerySelector(All)?\s*\(/g, message: 'must not query DOM' },
      { pattern: /\bgetBoundingClientRect\s*\(/g, message: 'must not read layout' },
    ],
  },
  {
    name: 'collectDragTargets',
    file: domTargetsFile,
    start: 'function collectDragTargets(world: HTMLElement | null, ids: Id[]): DragTarget[] {',
    end: 'function collectAdornmentEls(',
    required: [
      'if (ids.length === 1)',
      'const wanted = new Set(ids)',
      "world.querySelectorAll('[data-id]')",
      "world.querySelectorAll('[data-adornment-for]')",
      'dragTargetForElement(el)',
      'collectAdornmentEls(world, escaped, targets)',
      'add(id, el)',
      'byId.get(id)',
    ],
    forbidden: [
      {
        pattern: /for\s*\(\s*const\s+id\s+of\s+ids\s*\)\s*\{[\s\S]*?\bworld\.querySelector\s*\(/g,
        message: 'must not query DOM once per selected id',
      },
    ],
  },
  {
    name: 'dragTransformPlanForElement',
    file: transformFile,
    start: 'function dragTransformPlanForElement(',
    end: 'function dragTransformForPlan(',
    required: [
      "getAttribute?.('data-drag-transform')",
      "{ kind: 'base', baseTransform }",
      "hasAttribute('data-adornment-for')",
      "{ kind: 'adornment' }",
      "{ kind: 'plain' }",
    ],
    forbidden: [],
  },
  {
    name: 'collectResizeHandleTargets',
    file: domTargetsFile,
    start: 'function collectResizeHandleTargets(',
    end: 'function resizeHandleFromAttribute(',
    required: [
      '[data-resize-handle]',
      "getAttribute('data-resize-handle')",
      'resizeHandleFromAttribute',
      'targets.push({ el, handle })',
    ],
    forbidden: [],
  },
  {
    name: 'applyResizeHandlesGeometry',
    file: domTargetsFile,
    start: 'function applyResizeHandlesGeometry(',
    end: 'function isTransformableElement(',
    required: [
      'readonly ResizeTarget[]',
      'target.handle',
      'resizeHandlePoint(g, target.handle)',
      'target.el.style.left',
      'target.el.style.top',
    ],
    forbidden: [
      { pattern: /\b(get|has)Attribute\s*\(/g, message: 'must use cached resize handle targets per pointermove' },
    ],
  },
  {
    name: 'dragTransformForPlan',
    file: transformFile,
    start: 'function dragTransformForPlan(',
    end: explicitFile ? 'function setDragWillChange(' : 'export function lineEndpointGeometry(',
    required: [
      "plan.kind === 'base'",
      "plan.kind === 'adornment'",
      'translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))',
      'translate(${dx}px, ${dy}px)',
    ],
    forbidden: [],
  },
];

const failures = [];

for (const check of checks) {
  const region = extractRegion(check.start, check.end, check.file);

  for (const token of check.required) {
    if (!region.text.includes(token)) {
      failures.push(`${check.name} is missing required hot-path token: ${token}`);
    }
  }

  for (const forbidden of check.forbidden) {
    for (const match of region.text.matchAll(forbidden.pattern)) {
      failures.push(`${check.name}:${lineFor(region.source, region.offset + (match.index ?? 0))} ${forbidden.message}: ${match[0]}`);
    }
  }

  for (const order of check.ordered ?? []) {
    const beforeIndex = region.text.indexOf(order.before);
    const afterIndex = region.text.indexOf(order.after);
    if (beforeIndex === -1 || afterIndex === -1) continue;
    if (beforeIndex > afterIndex) {
      failures.push(`${check.name} ${order.message}: ${order.before} appears after ${order.after}`);
    }
  }

  if (check.scopedCommit) {
    const scopeStart = region.text.indexOf(check.scopedCommit.start);
    const scopeEnd = scopeStart === -1
      ? -1
      : region.text.indexOf(check.scopedCommit.end, scopeStart + check.scopedCommit.start.length);
    if (scopeStart === -1 || scopeEnd === -1) {
      failures.push(`${check.name} is missing wheel burst timeout boundary`);
    }

    const commits = [...region.text.matchAll(check.scopedCommit.pattern)];
    if (commits.length !== 1) {
      failures.push(`${check.name} must call commitCamera exactly once in the wheel region`);
    }
    for (const match of commits) {
      const index = match.index ?? 0;
      if (scopeStart === -1 || scopeEnd === -1 || index < scopeStart || index > scopeEnd) {
        failures.push(`${check.name}:${lineFor(region.source, region.offset + index)} ${check.scopedCommit.message}: ${match[0]}`);
      }
    }
  }

  for (const scopedCall of check.scopedCalls ?? []) {
    const scopeStart = region.text.indexOf(scopedCall.start);
    const scopeEnd = scopeStart === -1
      ? -1
      : region.text.indexOf(scopedCall.end, scopeStart + scopedCall.start.length);
    if (scopeStart === -1 || scopeEnd === -1) {
      failures.push(`${check.name} is missing scoped call boundary: ${scopedCall.start}`);
    }

    const calls = [...region.text.matchAll(scopedCall.pattern)];
    if (calls.length !== 1) {
      failures.push(`${check.name} ${scopedCall.countMessage}`);
    }
    for (const match of calls) {
      const index = match.index ?? 0;
      if (scopeStart === -1 || scopeEnd === -1 || index < scopeStart || index > scopeEnd) {
        failures.push(`${check.name}:${lineFor(region.source, region.offset + index)} ${scopedCall.message}: ${match[0]}`);
      }
    }
  }
}

if (failures.length > 0) {
  console.error('Interaction hot-path audit failed');
  for (const failure of failures) console.error(`fail ${failure}`);
  process.exit(1);
}

console.log('Interaction hot-path audit passed');
for (const check of checks) console.log(`ok ${check.name}`);

function extractRegion(startMarker, endMarker, checkFile = interactionFile) {
  const source = sourceFor(checkFile);
  const start = source.indexOf(startMarker);
  if (start === -1) {
    failures.push(`Missing marker in ${checkFile}: ${startMarker}`);
    return { text: '', offset: 0, source };
  }

  if (endMarker === null) {
    return { text: source.slice(start), offset: start, source };
  }

  const end = source.indexOf(endMarker, start + startMarker.length);
  if (end === -1) {
    failures.push(`Missing marker after ${startMarker} in ${checkFile}: ${endMarker}`);
    return { text: source.slice(start), offset: start, source };
  }

  return { text: source.slice(start, end), offset: start, source };
}

function sourceFor(file) {
  const cached = sources.get(file);
  if (cached) return cached;
  const source = readFileSync(file, 'utf8');
  sources.set(file, source);
  return source;
}

function lineFor(source, index) {
  return source.slice(0, index).split('\n').length;
}

function argValue(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return null;
  return process.argv[index + 1] ?? null;
}
