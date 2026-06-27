import { generateHTML } from '@tiptap/core';
import type { JSONContent } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import type { TextContent } from '../model/types';
import { normalizeInlineMath } from '../model/textContent';
import { Math, renderKatex } from './math/math';

// Serialize a text object's stored TipTap JSON to HTML for the STATIC (non-
// editing) render, so formatting (bold/italic/headings/lists) is visible without
// mounting an editor per object. Uses the same schema as the editor (StarterKit +
// Math), so the static view matches what was typed. ProseMirror's serializer only
// emits known nodes/marks and escapes text, so the output is safe to inject. Math
// nodes serialize to a `<span class="math" data-latex>` placeholder, hydrated into
// KaTeX by hydrateMath after the HTML is in the DOM.
export function textContentToHtml(doc: TextContent): string {
  return generateHTML(normalizeInlineMath(doc) as unknown as JSONContent, [StarterKit, Math]);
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
