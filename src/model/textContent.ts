import type { TextContent, TextNode } from './types';

// Pure helpers for the TextContent (TipTap JSON) stored on text objects. No
// editor dependency, no `any` — model/ stays clean and serializable.

/**
 * Build a deterministic TipTap doc from a plain string: each line becomes a
 * paragraph (empty lines become empty paragraphs), with Obsidian-style math
 * delimiters normalized into the stored math atom shape. Used by the seed, the
 * one-time migration of legacy string content, and text-object creation.
 */
export function textDocFromString(s: string): TextContent {
  const lines = s.split('\n');
  return normalizeInlineMath({
    type: 'doc',
    content: lines.map((line) =>
      line.length > 0
        ? { type: 'paragraph', content: [{ type: 'text', text: line }] }
        : { type: 'paragraph' },
    ),
  });
}

/**
 * Return a copy of a stored text doc where raw `$...$` / `$$...$$` text runs are
 * represented as `math` atom nodes. This is intentionally model-only (no TipTap
 * dependency) so static rendering can heal old/raw docs without mutating Yjs.
 */
export function normalizeInlineMath(doc: TextContent): TextContent {
  return {
    ...doc,
    content: (doc.content ?? []).flatMap((node) => normalizeInlineMathNode(node, false)),
  };
}

/**
 * Flatten a TextContent doc back to a plain display string (paragraphs joined by
 * `\n`, text runs concatenated). Used for the cheap static render of non-editing
 * text objects — no TipTap mount per object. Inline structure (marks) is ignored
 * for display; the editor round-trips the full JSON.
 */
export function textContentFromDoc(doc: TextContent): string {
  return (doc.content ?? [])
    .map((node) => textFromNode(node))
    .join('\n');
}

export function cloneTextContent(doc: TextContent): TextContent {
  return {
    type: 'doc',
    content: doc.content.map((node) => cloneTextNode(node)),
  };
}

export function splitTextContent(doc: TextContent): { first: TextContent; second: TextContent } | null {
  const structural = splitStructuredTextContent(doc);
  if (structural) return structural;
  const lines = textContentFromDoc(doc).split('\n');
  if (lines.length < 2) return null;
  const firstText = lines[0] ?? '';
  const secondText = lines.slice(1).join('\n');
  if (firstText.trim() === '' || secondText.trim() === '') return null;
  return {
    first: textDocFromString(firstText),
    second: textDocFromString(secondText),
  };
}

function splitStructuredTextContent(doc: TextContent): { first: TextContent; second: TextContent } | null {
  if (doc.content.length < 2) return null;
  const first = { type: 'doc' as const, content: [cloneTextNode(doc.content[0])] };
  const second = { type: 'doc' as const, content: doc.content.slice(1).map((node) => cloneTextNode(node)) };
  if (textContentFromDoc(first).trim() === '' || textContentFromDoc(second).trim() === '') return null;
  return { first, second };
}

function textFromNode(node: TextNode): string {
  if (node.type === 'math') {
    const latex = typeof node.attrs?.latex === 'string' ? node.attrs.latex : '';
    const delim = node.attrs?.display === true ? '$$' : '$';
    return `${delim}${latex}${delim}`;
  }
  if (node.text != null) return node.text;
  if (node.content) return node.content.map((child) => textFromNode(child)).join('');
  return '';
}

function cloneTextNode(node: TextNode): TextNode {
  return {
    type: node.type,
    ...(node.attrs ? { attrs: { ...node.attrs } } : {}),
    ...(node.content ? { content: node.content.map((child) => cloneTextNode(child)) } : {}),
    ...(node.text !== undefined ? { text: node.text } : {}),
    ...(node.marks
      ? {
          marks: node.marks.map((mark) => ({
            type: mark.type,
            ...(mark.attrs ? { attrs: { ...mark.attrs } } : {}),
          })),
        }
      : {}),
  };
}

const INLINE_MATH = /\$\$([^$\n]+)\$\$|\$([^$\n]+)\$/g;

function normalizeInlineMathNode(node: TextNode, inCodeBlock: boolean): TextNode[] {
  const skipMath = inCodeBlock || node.type === 'codeBlock';
  if (node.text != null) return splitTextMath(node, skipMath);
  if (!node.content) return [node];
  return [
    {
      ...node,
      content: node.content.flatMap((child) => normalizeInlineMathNode(child, skipMath)),
    },
  ];
}

function splitTextMath(node: TextNode, skipMath: boolean): TextNode[] {
  if (skipMath || !node.text || node.marks?.some((mark) => mark.type === 'code')) return [node];

  const out: TextNode[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;
  INLINE_MATH.lastIndex = 0;
  while ((match = INLINE_MATH.exec(node.text)) !== null) {
    if (match.index > cursor) out.push({ ...node, text: node.text.slice(cursor, match.index) });
    const display = match[1] != null;
    out.push({ type: 'math', attrs: { latex: (display ? match[1] : match[2]) ?? '', display } });
    cursor = match.index + match[0].length;
  }
  if (cursor === 0) return [node];
  if (cursor < node.text.length) out.push({ ...node, text: node.text.slice(cursor) });
  return out;
}

/** Type guard for the doc shape, used by the legacy-content migration. */
export function isTextContent(value: unknown): value is TextContent {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { type?: unknown }).type === 'doc' &&
    Array.isArray((value as { content?: unknown }).content)
  );
}
