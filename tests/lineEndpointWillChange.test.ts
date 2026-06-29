import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { setLineEndpointWillChange } from '../src/interaction/domTargets';

function read(path: string): string {
  return readFileSync(resolve(process.cwd(), path), 'utf8');
}

test('setLineEndpointWillChange toggles the SVG wrapper and active endpoint handle hints', () => {
  const svg = { style: { willChange: '' } } as unknown as SVGSVGElement;
  const handle = { style: { willChange: '' } } as unknown as HTMLElement;

  setLineEndpointWillChange(svg, handle, true);

  assert.equal(svg.style.willChange, 'left, top, width, height');
  assert.equal(handle.style.willChange, 'left, top');

  setLineEndpointWillChange(svg, handle, false);

  assert.equal(svg.style.willChange, '');
  assert.equal(handle.style.willChange, '');
});

test('setLineEndpointWillChange tolerates a missing active handle', () => {
  const svg = { style: { willChange: '' } } as unknown as SVGSVGElement;

  setLineEndpointWillChange(svg, null, true);

  assert.equal(svg.style.willChange, 'left, top, width, height');
});

test('line endpoint resize marks live SVG and handle as changing only for the interaction lifetime', () => {
  const domTargets = read('src/interaction/domTargets.ts');
  const pointerRollback = read('src/interaction/pointerRollback.ts');
  const useInteraction = read('src/interaction/useInteraction.ts');

  assert.ok(domTargets.includes('export function setLineEndpointWillChange'));
  assert.ok(domTargets.includes("el.style.willChange = active ? 'left, top, width, height' : ''"));
  assert.ok(domTargets.includes("handleEl.style.willChange = active ? 'left, top' : ''"));

  assert.ok(useInteraction.includes('setLineEndpointWillChange(targets.el, handleEl, true)'));
  assert.ok(useInteraction.includes('clearLineEndpointWillChange(mode);'));
  assert.ok(useInteraction.includes('restoreLineEndpointDom(mode);'));

  assert.ok(pointerRollback.includes('export function clearLineEndpointWillChange'));
  assert.ok(pointerRollback.includes('setLineEndpointWillChange(mode.el, mode.handleEl, false)'));
  assert.ok(pointerRollback.includes('clearLineEndpointWillChange(mode);'));
});
