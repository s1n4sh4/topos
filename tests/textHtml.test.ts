import { test } from 'node:test';
import { deepEqual, equal } from 'node:assert/strict';
import { textDocFromString } from '../src/model/textContent';
import { renderMarkdownEmphasis } from '../src/render/textHtml';
import { findMarkdownEmphasisRuns } from '../src/render/markdownEmphasis';

test('renderMarkdownEmphasis converts source markers to TipTap marks for static text', () => {
  const rendered = renderMarkdownEmphasis(textDocFromString('plain **bold** and *italic* text'));

  deepEqual(rendered.content?.[0]?.content, [
    { type: 'text', text: 'plain ' },
    { type: 'text', text: 'bold', marks: [{ type: 'bold' }] },
    { type: 'text', text: ' and ' },
    { type: 'text', text: 'italic', marks: [{ type: 'italic' }] },
    { type: 'text', text: ' text' },
  ]);
});

test('renderMarkdownEmphasis keeps unmatched or empty emphasis markers visible', () => {
  const rendered = renderMarkdownEmphasis(textDocFromString('empty **** and open *marker'));
  const nodes = rendered.content?.[0]?.content ?? [];

  equal(nodes.map((node) => node.text ?? '').join(''), 'empty **** and open *marker');
  deepEqual(nodes.map((node) => node.marks ?? []), [[]]);
});

test('renderMarkdownEmphasis leaves editable source content unchanged', () => {
  const content = textDocFromString('keep **source**');
  renderMarkdownEmphasis(content);

  equal(content.content[0]?.content?.[0]?.text, 'keep **source**');
});

test('findMarkdownEmphasisRuns locates non-empty bold and italic source ranges', () => {
  deepEqual(findMarkdownEmphasisRuns('plain **bold** and *italic*'), [
    { from: 6, to: 14, innerFrom: 8, innerTo: 12, delimiter: '**', kind: 'strong' },
    { from: 19, to: 27, innerFrom: 20, innerTo: 26, delimiter: '*', kind: 'em' },
  ]);

  deepEqual(findMarkdownEmphasisRuns('empty **** and open *marker'), []);
});
