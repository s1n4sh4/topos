import type { TextContent, TextNode } from './types';

// Pure, dependency-free markdown → TipTap-JSON parser. No editor/DOM deps, so it
// stays in model/ (clean + unit-testable) and is shared by both clipboard paste
// normalization (render/paste.ts) and the document builder (model/document.ts).
//
// Supported block syntax: ATX headings (`#`..`######`), `-`/`*` bullet lists,
// `1.` ordered lists, and paragraphs. Inline: `$$…$$` / `$…$` math, `**bold**`,
// `*italic*` / `_italic_`, and `` `code` ``. Anything else is plain text.

const HEADING = /^(#{1,6})\s+(.*)$/;
const BULLET = /^[-*]\s+(.*)$/;
const ORDERED = /^\d+\.\s+(.*)$/;

// Earliest of: $$math$$, $math$, **bold**, *italic*, _italic_, `code`.
const INLINE_TOKEN =
  /\$\$([^$\n]+)\$\$|\$([^$\n]+)\$|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|_([^_\n]+)_|`([^`\n]+)`/;

// Parse markdown into the top-level block nodes (heading / list / paragraph). This
// is the unit the document builder turns into one object per block.
export function parseMarkdownBlocks(text: string): TextNode[] {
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
  return content;
}

// Parse markdown into a full TipTap doc. Used by paste normalization.
export function parseMarkdownDoc(text: string): TextContent {
  return { type: 'doc', content: parseMarkdownBlocks(text) };
}

function listItem(text: string): TextNode {
  const inline = parseInline(text);
  return {
    type: 'listItem',
    content: [inline.length > 0 ? { type: 'paragraph', content: inline } : { type: 'paragraph' }],
  };
}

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
