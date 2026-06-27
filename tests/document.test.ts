import { test } from 'node:test';
import { equal, ok } from 'node:assert/strict';
import type { TextNode } from '../src/model/types';
import { blocksToObject, buildDocumentObject, DEFAULT_DOC_TEMPLATE, DOC_WIDTH } from '../src/model/document';

const SOURCE = [
  '# Title',
  'A paragraph with inline math $a^2 + b^2$ here.',
  '$$\\int_0^1 x\\,dx$$',
  '- one',
  '- two',
].join('\n');

// Recursively find the first node of a given type.
function findNode(node: TextNode, type: string): TextNode | null {
  if (node.type === type) return node;
  for (const child of node.content ?? []) {
    const hit = findNode(child, type);
    if (hit) return hit;
  }
  return null;
}

test('builds a single wide doc-variant text object at the origin', () => {
  const obj = buildDocumentObject(SOURCE, { x: 100, y: 50 });
  equal(obj.type, 'text');
  if (obj.type !== 'text') return;
  equal(obj.variant, 'doc');
  equal(obj.w, DOC_WIDTH);
  equal(obj.x, 100);
  equal(obj.y, 50);
});

test('the whole source is one flowing doc, not separate objects', () => {
  const obj = buildDocumentObject(SOURCE, { x: 0, y: 0 });
  if (obj.type !== 'text') throw new Error('expected a text object');
  equal(obj.content.type, 'doc');
  const kinds = obj.content.content.map((b) => b.type);
  // Heading + paragraph + display-math paragraph + bullet list.
  ok(kinds.includes('heading'));
  ok(kinds.includes('bulletList'));
  ok(kinds.length >= 4);
});

test('inline and display math survive as math atoms inside the doc', () => {
  const obj = buildDocumentObject(SOURCE, { x: 0, y: 0 });
  if (obj.type !== 'text') throw new Error('expected a text object');
  const root: TextNode = { type: 'doc', content: obj.content.content };
  const inline = findNode(root, 'math');
  ok(inline);
  // Both an inline ($…$, display:false) and a display ($$…$$, display:true) atom exist.
  const displays = collectMathDisplay(root);
  ok(displays.includes(false), 'expected an inline math atom');
  ok(displays.includes(true), 'expected a display math atom');
});

test('the default template parses into a multi-block doc', () => {
  const obj = buildDocumentObject(DEFAULT_DOC_TEMPLATE, { x: 0, y: 0 });
  if (obj.type !== 'text') throw new Error('expected a text object');
  ok(obj.content.content.length >= 4);
  ok(obj.content.content.some((b) => b.type === 'heading'));
});

function collectMathDisplay(node: TextNode, out: boolean[] = []): boolean[] {
  if (node.type === 'math') out.push(node.attrs?.display === true);
  for (const child of node.content ?? []) collectMathDisplay(child, out);
  return out;
}

test('blocksToObject pops a lone display-math block out as a formula', () => {
  const block: TextNode = { type: 'paragraph', content: [{ type: 'text', text: '$$x^2$$' }] };
  const obj = blocksToObject([block], { x: 0, y: 0 });
  equal(obj.type, 'formula');
  if (obj.type === 'formula') equal(obj.latex, 'x^2');
});

test('blocksToObject pops a normal block out as a text object at the placement', () => {
  const block: TextNode = { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Hi' }] };
  const obj = blocksToObject([block], { x: 5, y: 6 });
  equal(obj.type, 'text');
  if (obj.type !== 'text') return;
  equal(obj.x, 5);
  equal(obj.y, 6);
  equal(obj.content.content[0].type, 'heading');
});

test('blocksToObject keeps a multi-block selection as one text note', () => {
  const blocks: TextNode[] = [
    { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Part' }] },
    { type: 'paragraph', content: [{ type: 'text', text: '$$x^2$$' }] },
  ];
  const obj = blocksToObject(blocks, { x: 0, y: 0 });
  equal(obj.type, 'text'); // not a formula — selection spans more than one block
  if (obj.type !== 'text') return;
  equal(obj.content.content.length, 2);
});
