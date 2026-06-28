import { test } from 'node:test';
import { deepEqual, equal, ok } from 'node:assert/strict';
import { planArrangeNearbyTextBlocks } from '../src/model/arrangeTextBlocks';
import type { Id, Obj } from '../src/model/types';
import { textDocFromString } from '../src/model/textContent';

function text(id: string, x: number, y: number, w: number, value: string): Obj {
  return { id, type: 'text', x, y, w, content: textDocFromString(value) };
}

function objectsMap(objects: Obj[]): Map<Id, Obj> {
  return new Map(objects.map((obj) => [obj.id, obj]));
}

test('arrange nearby text blocks aligns selected text and nearby text only', () => {
  const objects = objectsMap([
    text('selected', 100, 100, 180, 'Alpha'),
    text('nearby', 260, 132, 210, 'Beta'),
    text('far', 900, 100, 190, 'Far away'),
    { id: 'shape', type: 'rect', x: 120, y: 180, w: 100, h: 80, stroke: '#111', fill: '#fff' },
    { id: 'formula', type: 'formula', x: 150, y: 180, w: 160, latex: 'x^2' },
  ]);

  const placements = planArrangeNearbyTextBlocks(objects, new Set(['selected']));

  deepEqual(placements.map((placement) => placement.id), ['selected', 'nearby']);
  equal(new Set(placements.map((placement) => placement.w)).size, 1);
  equal(placements[0]?.x, 100);
  equal(placements[0]?.y, 100);
  equal(placements[1]?.x, 100);
  ok((placements[1]?.y ?? 0) > (placements[0]?.y ?? 0));
});

test('arrange nearby text blocks requires a selected text block and a nearby peer', () => {
  const objects = objectsMap([
    text('selected', 100, 100, 240, 'Alpha'),
    text('far', 900, 100, 240, 'Far away'),
    { id: 'shape', type: 'rect', x: 120, y: 180, w: 100, h: 80, stroke: '#111', fill: '#fff' },
  ]);

  deepEqual(planArrangeNearbyTextBlocks(objects, new Set(['shape'])), []);
  deepEqual(planArrangeNearbyTextBlocks(objects, new Set(['selected'])), []);
});
