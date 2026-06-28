import { deepEqual } from 'node:assert/strict';
import { test } from 'node:test';
import { applyPairedDelimiter } from '../src/render/pairedDelimiters';

test('paired delimiter input inserts an empty math pair with cursor between delimiters', () => {
  deepEqual(applyPairedDelimiter('', { from: 0, to: 0 }, '$'), {
    text: '$$',
    selection: { from: 1, to: 1 },
  });
});

test('second delimiter input upgrades an empty pair to display math or bold source markers', () => {
  deepEqual(applyPairedDelimiter('$$', { from: 1, to: 1 }, '$'), {
    text: '$$$$',
    selection: { from: 2, to: 2 },
  });

  deepEqual(applyPairedDelimiter('**', { from: 1, to: 1 }, '*'), {
    text: '****',
    selection: { from: 2, to: 2 },
  });
});

test('delimiter input wraps selected source text and preserves the inner selection', () => {
  deepEqual(applyPairedDelimiter('E = mc^2', { from: 0, to: 8 }, '$'), {
    text: '$E = mc^2$',
    selection: { from: 1, to: 9 },
  });

  deepEqual(applyPairedDelimiter('bold', { from: 0, to: 4 }, '*'), {
    text: '*bold*',
    selection: { from: 1, to: 5 },
  });
});

test('second delimiter input upgrades a selected single-wrapped range', () => {
  deepEqual(applyPairedDelimiter('$E = mc^2$', { from: 1, to: 9 }, '$'), {
    text: '$$E = mc^2$$',
    selection: { from: 2, to: 10 },
  });

  deepEqual(applyPairedDelimiter('*bold*', { from: 1, to: 5 }, '*'), {
    text: '**bold**',
    selection: { from: 2, to: 6 },
  });
});

test('delimiter input skips over an existing closing delimiter', () => {
  deepEqual(applyPairedDelimiter('$x$', { from: 2, to: 2 }, '$'), {
    text: '$x$',
    selection: { from: 3, to: 3 },
  });

  deepEqual(applyPairedDelimiter('*x*', { from: 2, to: 2 }, '*'), {
    text: '*x*',
    selection: { from: 3, to: 3 },
  });
});
