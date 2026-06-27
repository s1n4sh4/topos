import { nanoid } from 'nanoid';
import type { Obj, TextNode } from './types';
import { parseMarkdownDoc } from './markdown';
import { normalizeInlineMath } from './textContent';

// Build a "document" from a markdown/LaTeX-like source: a single, wide, continuous
// text object (variant 'doc') holding the whole parsed body — an Obsidian-like
// editor embedded in the canvas. It reuses the existing TipTap text object and
// editor; only the width + page styling (see render.tsx / index.css) differ.
//
// Pure data in -> object out: no DOM, no editor deps, so it lives in model/ and is
// unit-testable. A block can be "popped out" of a doc into its own canvas object
// (see blockToObject + the extractBlock command).

export const DOC_WIDTH = 720; // world px — a comfortable Obsidian-like reading column
const EXTRACT_TEXT_W = 320; // world px — width of a text block popped out as a note
const EXTRACT_FORMULA_W = 260; // world px — width of a popped-out formula

// A starter template shown by the "+ Doc" toolbar button. Markdown-like, with a
// heading, inline math, a display formula, and a list.
export const DEFAULT_DOC_TEMPLATE = [
  '# Document title',
  'A short paragraph with inline math like $E = mc^2$ and **bold** text. Keep',
  'writing and the document flows like a note.',
  '$$\\int_0^1 x^2 \\, dx = \\frac{1}{3}$$',
  '- First point',
  '- Second point',
  '- Third point',
].join('\n');

export function buildDocumentObject(source: string, origin: { x: number; y: number }): Obj {
  return {
    id: nanoid(),
    type: 'text',
    variant: 'doc',
    x: origin.x,
    y: origin.y,
    w: DOC_WIDTH,
    content: parseMarkdownDoc(source),
  };
}

// Turn the selected top-level doc blocks (TipTap JSON nodes) into one standalone
// canvas object, placed at `at`. A selection that is exactly one display-math
// formula ($$…$$) becomes a `formula` object; anything else (one or many blocks)
// becomes a `text` object holding those blocks. Raw `$…$` / `$$…$$` text is
// normalized to math atoms first. Used when a selection is popped out of a doc
// (see the extractBlock command).
export function blocksToObject(blocks: TextNode[], at: { x: number; y: number }): Obj {
  const content = normalizeInlineMath({ type: 'doc', content: blocks });
  if (content.content.length === 1) {
    const latex = soleDisplayMathLatex(content.content[0]);
    if (latex != null) {
      return { id: nanoid(), type: 'formula', x: at.x, y: at.y, w: EXTRACT_FORMULA_W, latex };
    }
  }
  return { id: nanoid(), type: 'text', x: at.x, y: at.y, w: EXTRACT_TEXT_W, content };
}

// If a block is a paragraph whose sole child is a display-math atom, return its
// LaTeX (so it pops out as a formula); otherwise null.
function soleDisplayMathLatex(block: TextNode | undefined): string | null {
  if (!block || block.type !== 'paragraph' || block.content?.length !== 1) return null;
  const child = block.content[0];
  if (child.type !== 'math' || child.attrs?.display !== true) return null;
  return typeof child.attrs.latex === 'string' ? child.attrs.latex : '';
}
