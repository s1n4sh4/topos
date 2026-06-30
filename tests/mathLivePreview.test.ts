import { test } from 'node:test';
import { deepEqual } from 'node:assert/strict';
import { findMathRuns } from '../src/render/math/math';

test('findMathRuns treats paired double dollars as display math source', () => {
  deepEqual(findMathRuns('before $$\\sigma$$ after'), [
    { from: 7, to: 17, latex: '\\sigma', display: true },
  ]);
});

test('findMathRuns keeps inline and display math ranges distinct', () => {
  deepEqual(findMathRuns('$x$ and $$y^2$$'), [
    { from: 0, to: 3, latex: 'x', display: false },
    { from: 8, to: 15, latex: 'y^2', display: true },
  ]);
});
