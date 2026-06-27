import { generateJSON } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Math } from './math/math';
import type { TextContent } from '../model/types';
import { parseMarkdownDoc } from '../model/markdown';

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
  return { kind: 'text', content: parseMarkdownDoc(text) };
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
