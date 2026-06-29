import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  applyDragLiveUpdate,
  applyLineEndpointLiveUpdate,
  applyMarqueeLiveUpdate,
  applyResizeLiveUpdate,
} from '../src/interaction/pointerLiveUpdate';
import type { DragPointerMode, LineEndpointPointerMode, ResizePointerMode } from '../src/interaction/pointerCommit';
import type { MarqueePointerMode } from '../src/interaction/pointerLiveUpdate';

interface FakeStyle {
  display?: string;
  transform?: string;
  left?: string;
  top?: string;
  width?: string;
  height?: string;
}

interface FakeElement {
  style: FakeStyle;
}

interface FakeSvgElement extends FakeElement {
  attributes: Map<string, string>;
  setAttribute(name: string, value: string): void;
}

function fakeElement(): FakeElement {
  return { style: {} };
}

function fakeSvgElement(): FakeSvgElement {
  return {
    style: {},
    attributes: new Map(),
    setAttribute(name: string, value: string): void {
      this.attributes.set(name, value);
    },
  };
}

function dragMode(targets: DragPointerMode['targets']): DragPointerMode {
  return {
    kind: 'drag',
    startWx: 10,
    startWy: 20,
    viewportRect: { left: 0, top: 0, width: 100, height: 100 },
    ids: ['a'],
    targets,
  };
}

function marqueeMode(): MarqueePointerMode {
  return {
    kind: 'marquee',
    startSx: 80,
    startSy: 120,
    curSx: 80,
    curSy: 120,
    viewportRect: { left: 0, top: 0, width: 300, height: 200 },
    additive: false,
    base: new Set(),
  };
}

function lineMode(
  el: SVGSVGElement,
  lineEls: SVGLineElement[],
  handleEl: HTMLElement | null,
): LineEndpointPointerMode {
  return {
    kind: 'lineEndpoint',
    id: 'line-1',
    endpoint: 'end',
    startWx: 10,
    startWy: 20,
    viewportRect: { left: 0, top: 0, width: 100, height: 100 },
    start: { x1: 100, y1: 110, x2: 200, y2: 210 },
    el,
    lineEls,
    handleEl,
  };
}

function resizeMode(el: HTMLElement, handleTargets: ResizePointerMode['handleTargets']): ResizePointerMode {
  return {
    kind: 'resize',
    id: 'box-1',
    handle: 'nw',
    startWx: 10,
    startWy: 20,
    viewportRect: { left: 0, top: 0, width: 100, height: 100 },
    start: { x: 100, y: 120, w: 80, h: 60 },
    el,
    handleTargets,
  };
}

test('applyMarqueeLiveUpdate writes the viewport box and keeps mode coordinates current', () => {
  const mode = marqueeMode();
  const marquee = fakeElement();

  const box = applyMarqueeLiveUpdate(mode, marquee as HTMLElement, 35, 160);

  assert.deepEqual(box, { left: 35, top: 120, w: 45, h: 40 });
  assert.equal(mode.curSx, 35);
  assert.equal(mode.curSy, 160);
  assert.deepEqual(marquee.style, {
    display: 'block',
    left: '35px',
    top: '120px',
    width: '45px',
    height: '40px',
  });
});

test('applyDragLiveUpdate writes cached drag transforms to every target', () => {
  const object = fakeElement();
  const adornment = fakeElement();

  applyDragLiveUpdate(
    dragMode([
      { el: object as HTMLElement, transform: { kind: 'plain' } },
      { el: adornment as HTMLElement, transform: { kind: 'adornment' } },
    ]),
    17,
    29,
  );

  assert.equal(object.style.transform, 'translate(7px, 9px)');
  assert.equal(adornment.style.transform, 'translate(calc(-50% + 7px), calc(-50% + 9px))');
});

test('applyLineEndpointLiveUpdate updates SVG box, local line coordinates, and endpoint handle', () => {
  const svg = fakeSvgElement();
  const line = fakeSvgElement();
  const handle = fakeElement();

  const geometry = applyLineEndpointLiveUpdate(
    lineMode(svg as unknown as SVGSVGElement, [line as unknown as SVGLineElement], handle as HTMLElement),
    40,
    10,
  );

  assert.deepEqual(geometry, { x1: 100, y1: 110, x2: 230, y2: 200 });
  assert.deepEqual(svg.style, { left: '100px', top: '110px', width: '130px', height: '90px' });
  assert.equal(svg.attributes.get('width'), '130');
  assert.equal(svg.attributes.get('height'), '90');
  assert.equal(svg.attributes.get('viewBox'), '0 0 130 90');
  assert.equal(line.attributes.get('x1'), '0');
  assert.equal(line.attributes.get('y1'), '0');
  assert.equal(line.attributes.get('x2'), '130');
  assert.equal(line.attributes.get('y2'), '90');
  assert.deepEqual(handle.style, { left: '230px', top: '200px' });
});

test('applyResizeLiveUpdate updates object geometry and cached handle positions', () => {
  const box = fakeElement();
  const nw = fakeElement();
  const se = fakeElement();

  const geometry = applyResizeLiveUpdate(
    resizeMode(box as HTMLElement, [
      { el: nw as HTMLElement, handle: 'nw' },
      { el: se as HTMLElement, handle: 'se' },
    ]),
    25,
    45,
  );

  assert.deepEqual(geometry, { x: 115, y: 145, w: 65, h: 35 });
  assert.deepEqual(box.style, { left: '115px', top: '145px', width: '65px', height: '35px' });
  assert.deepEqual(nw.style, { left: '115px', top: '145px' });
  assert.deepEqual(se.style, { left: '180px', top: '180px' });
});
