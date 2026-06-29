import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import type { ScreenRect } from '../src/camera/types';
import {
  hideMarqueeElement,
  restoreLineEndpointDom,
  restoreResizeDom,
  type LineEndpointPointerMode,
  type ResizePointerMode,
} from '../src/interaction/pointerRollback';

interface FakeStyle {
  display: string;
  height: string;
  left: string;
  top: string;
  viewBox: string;
  width: string;
  willChange: string;
}

interface FakeElement {
  attrs: Record<string, string>;
  style: FakeStyle;
  setAttribute(name: string, value: string): void;
}

const viewportRect: ScreenRect = { left: 0, top: 0, width: 800, height: 600 };

function fakeElement(): FakeElement {
  return {
    attrs: {},
    style: {
      display: '',
      height: '',
      left: '',
      top: '',
      viewBox: '',
      width: '',
      willChange: '',
    },
    setAttribute(name: string, value: string): void {
      this.attrs[name] = value;
    },
  };
}

test('hideMarqueeElement hides the marquee without requiring callers to branch', () => {
  const marquee = fakeElement() as unknown as FakeElement & HTMLElement;

  hideMarqueeElement(null);
  hideMarqueeElement(marquee);

  assert.equal(marquee.style.display, 'none');
});

test('restoreLineEndpointDom rolls endpoint edits back to the start geometry', () => {
  const svg = fakeElement() as unknown as FakeElement & SVGSVGElement;
  const hitLine = fakeElement() as unknown as FakeElement & SVGLineElement;
  const visibleLine = fakeElement() as unknown as FakeElement & SVGLineElement;
  const handle = fakeElement() as unknown as FakeElement & HTMLElement;
  const mode: LineEndpointPointerMode = {
    kind: 'lineEndpoint',
    id: 'arrow',
    endpoint: 'start',
    startWx: 0,
    startWy: 0,
    viewportRect,
    start: { x1: 80, y1: 90, x2: 20, y2: 30 },
    el: svg,
    lineEls: [hitLine, visibleLine],
    handleEl: handle,
  };

  restoreLineEndpointDom(mode);

  assert.equal(svg.style.left, '20px');
  assert.equal(svg.style.top, '30px');
  assert.equal(svg.style.width, '60px');
  assert.equal(svg.style.height, '60px');
  assert.equal(svg.attrs.width, '60');
  assert.equal(svg.attrs.height, '60');
  assert.equal(svg.attrs.viewBox, '0 0 60 60');
  for (const line of [hitLine, visibleLine]) {
    assert.equal(line.attrs.x1, '60');
    assert.equal(line.attrs.y1, '60');
    assert.equal(line.attrs.x2, '0');
    assert.equal(line.attrs.y2, '0');
  }
  assert.equal(handle.style.left, '80px');
  assert.equal(handle.style.top, '90px');
});

test('restoreResizeDom rolls box resize edits back and clears will-change', () => {
  const box = fakeElement() as unknown as FakeElement & HTMLElement;
  const nw = fakeElement() as unknown as FakeElement & HTMLElement;
  const se = fakeElement() as unknown as FakeElement & HTMLElement;
  box.style.willChange = 'left, top, width, height';
  nw.style.willChange = 'left, top, width, height';
  se.style.willChange = 'left, top, width, height';
  const mode: ResizePointerMode = {
    kind: 'resize',
    id: 'rect',
    handle: 'se',
    startWx: 0,
    startWy: 0,
    viewportRect,
    start: { x: 10, y: 20, w: 100, h: 80 },
    el: box,
    handleTargets: [
      { el: nw, handle: 'nw' },
      { el: se, handle: 'se' },
    ],
  };

  restoreResizeDom(mode);

  assert.equal(box.style.left, '10px');
  assert.equal(box.style.top, '20px');
  assert.equal(box.style.width, '100px');
  assert.equal(box.style.height, '80px');
  assert.equal(nw.style.left, '10px');
  assert.equal(nw.style.top, '20px');
  assert.equal(se.style.left, '110px');
  assert.equal(se.style.top, '100px');
  assert.equal(box.style.willChange, '');
  assert.equal(nw.style.willChange, '');
  assert.equal(se.style.willChange, '');
});
