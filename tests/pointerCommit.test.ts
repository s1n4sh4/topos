import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { dragMoveCommit, lineEndpointCommit, resizeCommit } from '../src/interaction/pointerCommit';
import type { DragPointerMode, LineEndpointPointerMode, ResizePointerMode } from '../src/interaction/pointerCommit';

function dragMode(): DragPointerMode {
  return {
    kind: 'drag',
    startWx: 10,
    startWy: 20,
    viewportRect: { left: 0, top: 0, width: 100, height: 100 },
    ids: ['a', 'b'],
    targets: [],
  };
}

function lineMode(endpoint: 'start' | 'end'): LineEndpointPointerMode {
  return {
    kind: 'lineEndpoint',
    id: 'line-1',
    endpoint,
    startWx: 10,
    startWy: 20,
    viewportRect: { left: 0, top: 0, width: 100, height: 100 },
    start: { x1: 100, y1: 110, x2: 200, y2: 210 },
    el: {} as SVGSVGElement,
    lineEls: [],
    handleEl: null,
  };
}

function resizeMode(handle: 'nw' | 'ne' | 'sw' | 'se'): ResizePointerMode {
  return {
    kind: 'resize',
    id: 'box-1',
    handle,
    startWx: 10,
    startWy: 20,
    viewportRect: { left: 0, top: 0, width: 100, height: 100 },
    start: { x: 100, y: 120, w: 80, h: 60 },
    el: {} as HTMLElement,
    handleTargets: [],
  };
}

test('dragMoveCommit returns null command for click-sized movement', () => {
  const result = dragMoveCommit(dragMode(), 12.5, 20);

  assert.equal(result.dx, 2.5);
  assert.equal(result.dy, 0);
  assert.equal(result.command, null);
});

test('dragMoveCommit creates one moveObjects command above threshold', () => {
  const result = dragMoveCommit(dragMode(), 14, 26);

  assert.deepEqual(result.command, {
    kind: 'moveObjects',
    ids: ['a', 'b'],
    dx: 4,
    dy: 6,
  });
});

test('lineEndpointCommit updates only the active endpoint', () => {
  const start = lineEndpointCommit(lineMode('start'), 17, 29);
  const end = lineEndpointCommit(lineMode('end'), 17, 29);

  assert.deepEqual(start.geometry, { x1: 107, y1: 119, x2: 200, y2: 210 });
  assert.deepEqual(start.command, {
    kind: 'setLineEndpoint',
    id: 'line-1',
    endpoint: 'start',
    x: 107,
    y: 119,
  });
  assert.deepEqual(end.geometry, { x1: 100, y1: 110, x2: 207, y2: 219 });
  assert.deepEqual(end.command, {
    kind: 'setLineEndpoint',
    id: 'line-1',
    endpoint: 'end',
    x: 207,
    y: 219,
  });
});

test('lineEndpointCommit returns null command for sub-threshold active endpoint movement', () => {
  const result = lineEndpointCommit(lineMode('start'), 12.9, 20);

  assert.deepEqual(result.geometry, { x1: 102.9, y1: 110, x2: 200, y2: 210 });
  assert.equal(result.command, null);
});

test('resizeCommit returns null command for unchanged geometry', () => {
  const result = resizeCommit(resizeMode('se'), 10.49, 20);

  assert.deepEqual(result.geometry, { x: 100, y: 120, w: 80.49, h: 60 });
  assert.equal(result.command, null);
});

test('resizeCommit creates one resizeObject command from shared geometry', () => {
  const result = resizeCommit(resizeMode('nw'), 30, 50);

  assert.deepEqual(result.geometry, { x: 120, y: 150, w: 60, h: 30 });
  assert.deepEqual(result.command, {
    kind: 'resizeObject',
    id: 'box-1',
    x: 120,
    y: 150,
    w: 60,
    h: 30,
  });
});
