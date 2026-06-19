import type { TextContent, TextNode } from './types';

// Pure helpers for the TextContent (TipTap JSON) stored on text objects. No
// editor dependency, no `any` — model/ stays clean and serializable.

/**
 * Build a deterministic TipTap doc from a plain string: each line becomes a
 * paragraph (empty lines become empty paragraphs). Used by the seed, the
 * one-time migration of legacy string content, and paste normalization.
 */
export function textDocFromString(s: string): TextContent {
  const lines = s.split('\n');
  return {
    type: 'doc',
    content: lines.map((line) =>
      line.length > 0
        ? { type: 'paragraph', content: [{ type: 'text', text: line }] }
        : { type: 'paragraph' },
    ),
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

function textFromNode(node: TextNode): string {
  if (node.text != null) return node.text;
  if (node.content) return node.content.map((child) => textFromNode(child)).join('');
  return '';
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
