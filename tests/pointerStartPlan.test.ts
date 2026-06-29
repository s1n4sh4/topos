import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { lineEndpointStartMode, resizeStartMode } from '../src/interaction/pointerStartPlan';
import type { Obj } from '../src/model/types';
import type { BoxResizeTargets, LineEndpointTargets } from '../src/interaction/domTargets';

const viewportRect = { left: 10, top: 20, width: 300, height: 200 };

function lineObj(type: 'line' | 'arrow'): Obj {
  return { id: `${type}-1`, type, x1: 100, y1: 120, x2: 180, y2: 220, stroke: '#111' };
}

function boxObj(type: 'rect' | 'ellipse'): Obj {
  return { id: `${type}-1`, type, x: 40, y: 50, w: 80, h: 60, stroke: '#111', fill: '#eee' };
}

function textObj(): Obj {
  return { id: 'text-1', type: 'text', x: 0, y: 0, w: 200, content: { type: 'doc', content: [] } };
}

test('lineEndpointStartMode creates a line endpoint mode from line-like objects', () => {
  const svg = {} as SVGSVGElement;
  const lineEl = {} as SVGLineElement;
  const handleEl = {} as HTMLElement;
  const targets: LineEndpointTargets = { el: svg, lineEls: [lineEl] };

  const line = lineEndpointStartMode(lineObj('line'), {
    id: 'line-1',
    endpoint: 'start',
    wx: 12,
    wy: 18,
    viewportRect,
    targets,
    handleEl,
  });
  const arrow = lineEndpointStartMode(lineObj('arrow'), {
    id: 'arrow-1',
    endpoint: 'end',
    wx: 20,
    wy: 28,
    viewportRect,
    targets,
    handleEl,
  });

  assert.deepEqual(line, {
    kind: 'lineEndpoint',
    id: 'line-1',
    endpoint: 'start',
    startWx: 12,
    startWy: 18,
    viewportRect,
    start: { x1: 100, y1: 120, x2: 180, y2: 220 },
    el: svg,
    lineEls: [lineEl],
    handleEl,
  });
  assert.equal(arrow?.kind, 'lineEndpoint');
  assert.equal(arrow?.endpoint, 'end');
});

test('lineEndpointStartMode rejects stale or non-line objects', () => {
  const targets: LineEndpointTargets = { el: {} as SVGSVGElement, lineEls: [] };

  assert.equal(lineEndpointStartMode(undefined, {
    id: 'missing',
    endpoint: 'start',
    wx: 0,
    wy: 0,
    viewportRect,
    targets,
    handleEl: null,
  }), null);
  assert.equal(lineEndpointStartMode(textObj(), {
    id: 'text-1',
    endpoint: 'end',
    wx: 0,
    wy: 0,
    viewportRect,
    targets,
    handleEl: null,
  }), null);
});

test('resizeStartMode creates resize modes from box-like objects', () => {
  const el = {} as HTMLElement;
  const handleTarget = { el: {} as HTMLElement, handle: 'se' as const };
  const targets: BoxResizeTargets = { el, handleTargets: [handleTarget] };

  const rect = resizeStartMode(boxObj('rect'), {
    id: 'rect-1',
    handle: 'nw',
    wx: 14,
    wy: 24,
    viewportRect,
    targets,
  });
  const ellipse = resizeStartMode(boxObj('ellipse'), {
    id: 'ellipse-1',
    handle: 'se',
    wx: 22,
    wy: 32,
    viewportRect,
    targets,
  });

  assert.deepEqual(rect, {
    kind: 'resize',
    id: 'rect-1',
    handle: 'nw',
    startWx: 14,
    startWy: 24,
    viewportRect,
    start: { x: 40, y: 50, w: 80, h: 60 },
    el,
    handleTargets: [handleTarget],
  });
  assert.equal(ellipse?.kind, 'resize');
  assert.equal(ellipse?.handle, 'se');
});

test('resizeStartMode rejects stale or non-box objects', () => {
  const targets: BoxResizeTargets = { el: {} as HTMLElement, handleTargets: [] };

  assert.equal(resizeStartMode(undefined, {
    id: 'missing',
    handle: 'nw',
    wx: 0,
    wy: 0,
    viewportRect,
    targets,
  }), null);
  assert.equal(resizeStartMode(lineObj('line'), {
    id: 'line-1',
    handle: 'se',
    wx: 0,
    wy: 0,
    viewportRect,
    targets,
  }), null);
});
