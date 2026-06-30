import { generateHTML } from '@tiptap/core';
import type { JSONContent } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import type { TextContent } from '../model/types';
import { normalizeInlineMath } from '../model/textContent';
import { Math, renderKatex } from './math/math';
import { findMarkdownEmphasisRuns } from './markdownEmphasis';

// Serialize a text object's stored TipTap JSON to HTML for the STATIC (non-
// editing) render, so formatting (bold/italic/headings/lists) is visible without
// mounting an editor per object. Uses the same schema as the editor (StarterKit +
// Math), so the static view matches what was typed. ProseMirror's serializer only
// emits known nodes/marks and escapes text, so the output is safe to inject. Math
// nodes serialize to a `<span class="math" data-latex>` placeholder, hydrated into
// KaTeX by hydrateMath after the HTML is in the DOM.
export function textContentToHtml(doc: TextContent): string {
  const normalized = normalizeInlineMath(doc) as unknown as JSONContent;
  return generateHTML(renderMarkdownEmphasis(normalized), [StarterKit, Math]);
}

export function renderMarkdownEmphasis(node: JSONContent): JSONContent {
  const content = node.content?.flatMap((child) => renderMarkdownEmphasisNodes(child));
  return {
    ...node,
    ...(content ? { content } : {}),
  };
}

function renderMarkdownEmphasisNodes(node: JSONContent): JSONContent[] {
  if (node.type === 'text' && typeof node.text === 'string') {
    return splitMarkdownEmphasisText(node);
  }

  if (!node.content) return [node];
  return [
    {
      ...node,
      content: node.content.flatMap((child) => renderMarkdownEmphasisNodes(child)),
    },
  ];
}

function splitMarkdownEmphasisText(node: JSONContent): JSONContent[] {
  const text = node.text ?? '';
  const marks = node.marks ?? [];
  const out: JSONContent[] = [];
  let cursor = 0;

  for (const run of findMarkdownEmphasisRuns(text)) {
    pushTextNode(out, text.slice(cursor, run.from), marks);
    pushTextNode(out, text.slice(run.innerFrom, run.innerTo), addMark(marks, run.kind === 'strong' ? 'bold' : 'italic'));
    cursor = run.to;
  }
  pushTextNode(out, text.slice(cursor), marks);

  return out.length > 0 ? out : [node];
}

function pushTextNode(out: JSONContent[], text: string, marks: JSONContent['marks']): void {
  if (text.length === 0) return;
  out.push({
    type: 'text',
    text,
    ...(marks && marks.length > 0 ? { marks } : {}),
  });
}

function addMark(marks: JSONContent['marks'], type: 'bold' | 'italic'): JSONContent['marks'] {
  const current = marks ?? [];
  if (current.some((mark) => mark.type === type)) return current;
  return [...current, { type }];
}

// Render the `.math` placeholders inside a freshly-injected text element into
// KaTeX. Called from the static text view's layout effect (the HTML is set via
// dangerouslySetInnerHTML, so KaTeX runs after the spans exist).
export function hydrateMath(root: HTMLElement): void {
  const spans = root.querySelectorAll<HTMLElement>('span.math');
  for (const span of spans) {
    const latex = span.getAttribute('data-latex') ?? '';
    const display = span.dataset.display === 'true';
    const renderKey = `${display ? 'display' : 'inline'}:${latex}`;
    if (span.dataset.katexKey === renderKey && span.firstChild) continue;
    span.dataset.katexKey = renderKey;
    span.textContent = '';
    renderKatex(span, latex, display);
  }
}
