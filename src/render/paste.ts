import { generateJSON } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Math } from './math/math';
import type { TextContent, TextNode } from '../model/types';

// Paste normalization (Phase 2): turn clipboard content into the app's own schema
// rather than dumping raw text. Priority:
//   1. A clipboard that is wholly one LaTeX block ($$…$$, \[…\], $…$) → a formula.
//   2. Rich text/html (e.g. copied from a page or AI chat UI) → parsed by TipTap
//      into our schema, which drops unknown nodes/marks ("apply current style").
//   3. Plain text → a lightweight markdown pass (headings / lists / bold / italic /
//      code) with inline `$…$` / `$$…$$` rendered as math nodes.
export type PasteResult =
  | { kind: 'formula'; latex: string }
  | { kind: 'text'; content: TextContent };

export function normalizePaste(text: string, html: string): PasteResult {
  const latex = detectPureMath(text);
  if (latex) return { kind: 'formula', latex };

  if (html.trim()) {
    try {
      const json = generateJSON(html, [StarterKit, Math]) as unknown as TextContent;
      if (json.content && json.content.length > 0) return { kind: 'text', content: json };
    } catch {
      // Malformed HTML — fall through to the plain-text path.
    }
  }
  return { kind: 'text', content: parseMarkdown(text) };
}

// Whole-clipboard math: $$…$$, \[…\], or a single $…$.
function detectPureMath(text: string): string | null {
  const t = text.trim();
  let m: RegExpExecArray | null;
  if ((m = /^\$\$([\s\S]+)\$\$$/.exec(t))) return m[1].trim();
  if ((m = /^\\\[([\s\S]+)\\\]$/.exec(t))) return m[1].trim();
  if ((m = /^\$([^$]+)\$$/.exec(t))) return m[1].trim();
  return null;
}

const HEADING = /^(#{1,6})\s+(.*)$/;
const BULLET = /^[-*]\s+(.*)$/;
const ORDERED = /^\d+\.\s+(.*)$/;

function parseMarkdown(text: string): TextContent {
  const lines = text.split('\n');
  const content: TextNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    const h = HEADING.exec(line);
    if (h) {
      content.push({ type: 'heading', attrs: { level: h[1].length }, content: parseInline(h[2]) });
      i++;
      continue;
    }

    if (BULLET.test(line)) {
      const items: TextNode[] = [];
      while (i < lines.length) {
        const m = BULLET.exec(lines[i]);
        if (!m) break;
        items.push(listItem(m[1]));
        i++;
      }
      content.push({ type: 'bulletList', content: items });
      continue;
    }

    if (ORDERED.test(line)) {
      const items: TextNode[] = [];
      while (i < lines.length) {
        const m = ORDERED.exec(lines[i]);
        if (!m) break;
        items.push(listItem(m[1]));
        i++;
      }
      content.push({ type: 'orderedList', content: items });
      continue;
    }

    const inline = parseInline(line);
    content.push(inline.length > 0 ? { type: 'paragraph', content: inline } : { type: 'paragraph' });
    i++;
  }
  if (content.length === 0) content.push({ type: 'paragraph' });
  return { type: 'doc', content };
}

function listItem(text: string): TextNode {
  const inline = parseInline(text);
  return {
    type: 'listItem',
    content: [inline.length > 0 ? { type: 'paragraph', content: inline } : { type: 'paragraph' }],
  };
}

// Earliest of: $$math$$, $math$, **bold**, *italic*, _italic_, `code`.
const INLINE_TOKEN =
  /\$\$([^$\n]+)\$\$|\$([^$\n]+)\$|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|_([^_\n]+)_|`([^`\n]+)`/;

function parseInline(text: string): TextNode[] {
  const nodes: TextNode[] = [];
  let rest = text;
  for (;;) {
    const m = INLINE_TOKEN.exec(rest);
    if (!m) {
      pushText(nodes, rest);
      break;
    }
    if (m.index > 0) pushText(nodes, rest.slice(0, m.index));
    if (m[1] != null) nodes.push({ type: 'math', attrs: { latex: m[1], display: true } });
    else if (m[2] != null) nodes.push({ type: 'math', attrs: { latex: m[2], display: false } });
    else if (m[3] != null) nodes.push({ type: 'text', text: m[3], marks: [{ type: 'bold' }] });
    else if (m[4] != null) nodes.push({ type: 'text', text: m[4], marks: [{ type: 'italic' }] });
    else if (m[5] != null) nodes.push({ type: 'text', text: m[5], marks: [{ type: 'italic' }] });
    else if (m[6] != null) nodes.push({ type: 'text', text: m[6], marks: [{ type: 'code' }] });
    rest = rest.slice(m.index + m[0].length);
  }
  return nodes;
}

function pushText(nodes: TextNode[], s: string): void {
  if (s) nodes.push({ type: 'text', text: s });
}
