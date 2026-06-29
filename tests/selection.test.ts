import { test } from 'node:test';
import { deepEqual, equal } from 'node:assert/strict';
import type { Snapshot } from '../src/model/types';
import { hitTest, sameSelection, selectByMarquee } from '../src/interaction/selection';
import { textDocFromString } from '../src/model/textContent';

const snapshot: Snapshot = {
  objects: new Map([
    ['bottom', { id: 'bottom', type: 'rect', x: 0, y: 0, w: 100, h: 100, stroke: '#000', fill: '#fff' }],
    ['top', { id: 'top', type: 'rect', x: 40, y: 40, w: 100, h: 100, stroke: '#000', fill: '#fff' }],
    ['far', { id: 'far', type: 'text', x: 300, y: 300, w: 120, content: textDocFromString('outside') }],
  ]),
  z: ['bottom', 'top', 'far'],
};

test('hitTest returns the topmost intersecting object', () => {
  equal(hitTest(snapshot, 50, 50), 'top');
  equal(hitTest(snapshot, 10, 10), 'bottom');
  equal(hitTest(snapshot, 250, 250), null);
});

test('selectByMarquee returns every intersecting object', () => {
  const ids = [...selectByMarquee(snapshot, { x: -10, y: -10, w: 70, h: 70 })].sort();
  deepEqual(ids, ['bottom', 'top']);
});

test('sameSelection compares set membership without depending on insertion order', () => {
  equal(sameSelection(new Set(['a', 'b']), new Set(['b', 'a'])), true);
  equal(sameSelection(new Set(['a', 'b']), new Set(['a'])), false);
  equal(sameSelection(new Set(['a', 'b']), new Set(['a', 'c'])), false);
});
