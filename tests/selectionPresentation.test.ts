import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import type { Obj, Snapshot } from '../src/model/types';
import { textDocFromString } from '../src/model/textContent';
import { selectionPresentation } from '../src/ui/selectionPresentation';

const objects: Obj[] = [
  { id: 'text', type: 'text', x: 10, y: 20, w: 240, content: textDocFromString('note') },
  { id: 'rect', type: 'rect', x: 30, y: 40, w: 120, h: 80, stroke: '#111', fill: '#fff' },
  { id: 'ellipse', type: 'ellipse', x: 50, y: 60, w: 100, h: 70, stroke: '#111', fill: '#fff' },
  { id: 'line', type: 'line', x1: 0, y1: 0, x2: 80, y2: 40, stroke: '#111' },
  { id: 'arrow', type: 'arrow', x1: 5, y1: 5, x2: 90, y2: 45, stroke: '#111' },
  { id: 'formula', type: 'formula', x: 70, y: 80, w: 160, latex: 'x^2' },
];

function snapshot(): Snapshot {
  return {
    objects: new Map(objects.map((obj) => [obj.id, obj])),
    z: objects.map((obj) => obj.id),
  };
}

test('selection presentation exposes a single selected object', () => {
  const result = selectionPresentation(snapshot(), new Set(['text']), null, null);

  assert.equal(result.selectedObject?.id, 'text');
  assert.equal(result.lineEndpointObject, undefined);
  assert.equal(result.resizeObject, undefined);
  assert.equal(result.editingObject, undefined);
});

test('selection presentation suppresses selection-derived handles for multi-select and missing ids', () => {
  const multi = selectionPresentation(snapshot(), new Set(['rect', 'line']), null, null);
  const missing = selectionPresentation(snapshot(), new Set(['missing']), null, null);

  assert.equal(multi.selectedObject, undefined);
  assert.equal(multi.lineEndpointObject, undefined);
  assert.equal(multi.resizeObject, undefined);
  assert.equal(missing.selectedObject, undefined);
  assert.equal(missing.lineEndpointObject, undefined);
  assert.equal(missing.resizeObject, undefined);
});

test('selection presentation resolves line and arrow endpoint handle objects', () => {
  const line = selectionPresentation(snapshot(), new Set(['line']), null, null);
  const arrow = selectionPresentation(snapshot(), new Set(['arrow']), null, null);

  assert.equal(line.lineEndpointObject?.id, 'line');
  assert.equal(line.resizeObject, undefined);
  assert.equal(arrow.lineEndpointObject?.id, 'arrow');
  assert.equal(arrow.resizeObject, undefined);
});

test('selection presentation resolves rectangular resize handle objects', () => {
  const rect = selectionPresentation(snapshot(), new Set(['rect']), null, null);
  const ellipse = selectionPresentation(snapshot(), new Set(['ellipse']), null, null);

  assert.equal(rect.resizeObject?.id, 'rect');
  assert.equal(rect.lineEndpointObject, undefined);
  assert.equal(ellipse.resizeObject?.id, 'ellipse');
  assert.equal(ellipse.lineEndpointObject, undefined);
});

test('selection presentation hides adornments for the fresh direct-drag target', () => {
  const rect = selectionPresentation(snapshot(), new Set(['rect']), 'rect', null);
  const arrow = selectionPresentation(snapshot(), new Set(['arrow']), 'arrow', null);

  assert.equal(rect.selectedObject?.id, 'rect');
  assert.equal(rect.resizeObject, undefined);
  assert.equal(arrow.selectedObject?.id, 'arrow');
  assert.equal(arrow.lineEndpointObject, undefined);
});

test('selection presentation resolves editing object independently of selection', () => {
  const result = selectionPresentation(snapshot(), new Set(['rect']), null, 'formula');

  assert.equal(result.selectedObject?.id, 'rect');
  assert.equal(result.resizeObject?.id, 'rect');
  assert.equal(result.editingObject?.id, 'formula');
});
