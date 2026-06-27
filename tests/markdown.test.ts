import { test } from 'node:test';
import { deepEqual, equal } from 'node:assert/strict';
import { parseMarkdownBlocks, parseMarkdownDoc } from '../src/model/markdown';

test('parseMarkdownBlocks splits top-level blocks by kind', () => {
  const blocks = parseMarkdownBlocks(['# Heading', 'A paragraph.', '- a', '- b', '1. one'].join('\n'));
  deepEqual(
    blocks.map((b) => b.type),
    ['heading', 'paragraph', 'bulletList', 'orderedList'],
  );
  equal(blocks[0].attrs?.level, 1);
  // The two bullet lines collapse into one list with two items.
  equal(blocks[2].content?.length, 2);
});

test('parseMarkdownDoc wraps the blocks in a doc node', () => {
  const doc = parseMarkdownDoc('hello $x$');
  equal(doc.type, 'doc');
  equal(doc.content[0].type, 'paragraph');
});
