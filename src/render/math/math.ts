import { Extension, Node, mergeAttributes } from '@tiptap/core';
import type { Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import katex from 'katex';

// Obsidian-style inline math for the text editor.
//
// Authoring model (matches Obsidian "live preview"):
//   - While editing, math lives in the document as plain `$…$` / `$$…$$` TEXT.
//   - The MathLivePreview plugin renders each run with KaTeX and HIDES the `$`
//     delimiters whenever the cursor is NOT on that run; moving the cursor onto
//     it (click / arrow) reveals the raw source again for editing. While the
//     cursor is inside display math, TextObjectEditor renders a separate live
//     preview below the source line without inserting a widget into ProseMirror.
//   - On commit (blur / Esc), mathifyDoc converts any remaining `$…$` text into
//     `math` atom nodes, which is the STORED form (serialized to Yjs). The static
//     (non-editing) renderer hydrates those nodes back into KaTeX (see textHtml).
//   - On entering an editor, demathifyDoc does the reverse: stored `math` atoms
//     become `$…$` text so they participate in live preview.

// Render LaTeX into an element via KaTeX. throwOnError:false so malformed input
// shows fallback text (in red) instead of throwing on the canvas.
export function renderKatex(el: HTMLElement, latex: string, displayMode: boolean): void {
  try {
    katex.render(latex, el, { displayMode, throwOnError: false, output: 'html' });
  } catch {
    el.textContent = latex;
  }
}

// Iterate the `$$…$$` / `$…$` runs in a string. `$$…$$` is matched first (it wins
// over the inline form on the same input). Shared by the live-preview decorations
// and mathifyDoc so both agree on what counts as math.
export interface MathRun {
  from: number;
  to: number;
  latex: string;
  display: boolean;
}

export function findMathRuns(text: string): MathRun[] {
  const re = /\$\$([^$\n]+)\$\$|\$([^$\n]+)\$/g;
  const runs: MathRun[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const display = m[1] != null;
    runs.push({
      from: m.index,
      to: m.index + m[0].length,
      latex: (display ? m[1] : m[2]) ?? '',
      display,
    });
  }
  return runs;
}

function forEachMath(
  text: string,
  cb: (start: number, end: number, latex: string, display: boolean) => void,
): void {
  for (const run of findMathRuns(text)) cb(run.from, run.to, run.latex, run.display);
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    math: {
      /** Insert an inline math atom with the given LaTeX. */
      insertMath: (latex: string, display?: boolean) => ReturnType;
    };
  }
}

// The STORED math node: an inline atom carrying the LaTeX + a display flag. It is
// only ever present in serialized content (and briefly in the editor right before
// commit / imported content) — the editor surfaces math as live-previewed `$…$` text,
// not as this node. Serialization emits a `<span class="math" data-latex>`
// placeholder that the static renderer hydrates into KaTeX (see textHtml).
export const Math = Node.create({
  name: 'math',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return {
      latex: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-latex') ?? '',
        renderHTML: (attrs) => ({ 'data-latex': String(attrs.latex ?? '') }),
      },
      display: {
        default: false,
        parseHTML: (el) => el.getAttribute('data-display') === 'true',
        renderHTML: (attrs) => ({ 'data-display': attrs.display ? 'true' : 'false' }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span.math' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { class: 'math' })];
  },

  addCommands() {
    return {
      insertMath:
        (latex: string, display = false) =>
        ({ commands }) =>
          commands.insertContent({ type: 'math', attrs: { latex, display } }),
    };
  },
});

// Live-preview plugin: renders `$…$` / `$$…$$` runs sitting in plain text as KaTeX
// and hides the `$` delimiters, EXCEPT when the cursor/selection is on the run (so
// the user can edit the source). Recomputed on every doc/selection change — cheap
// for the small single-text-box docs here. This is what makes the `$` "disappear
// when the typing cursor is not on the formula".
export const MathLivePreview = Extension.create({
  name: 'mathLivePreview',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('mathLivePreview'),
        props: {
          decorations: (state) => buildMathDecorations(state),
        },
      }),
    ];
  },
});

function buildMathDecorations(state: EditorState): DecorationSet {
  const { doc, selection } = state;
  const decos: Decoration[] = [];
  doc.descendants((node, pos, parent) => {
    if (!node.isText || !node.text) return;
    // Don't treat `$` inside code blocks / inline code as math.
    if (parent?.type.name === 'codeBlock') return;
    if (node.marks.some((mk) => mk.type.name === 'code')) return;
    for (const run of findMathRuns(node.text)) {
      const from = pos + run.from;
      const to = pos + run.to;
      // Cursor inside the formula source -> leave raw `$...$` visible so it can
      // be edited. The edit-time display preview is rendered outside the
      // ProseMirror content tree by TextObjectEditor so it cannot steal the
      // caret or break End/Arrow navigation.
      // Keep the cursor position immediately after the closing `$$` editable.
      // At a paragraph end ProseMirror can report that position one step past
      // the text range, so display math gets that trailing slot too; otherwise
      // End/ArrowRight hides a whole-line formula before the next typed
      // character has a real place to land.
      const editableTo = run.display ? to + 1 : to;
      if (selectionTouchesRange(selection.from, selection.to, from, editableTo)) continue;
      decos.push(
        Decoration.inline(from, to, { class: 'math-src-hidden' }),
        Decoration.widget(from, (view) => mathWidget(run.latex, run.display, view, from, to), {
          side: -1,
          ignoreSelection: true,
          key: `math-live:${from}:${to}:${run.latex}:${run.display ? 'display' : 'inline'}`,
        }),
      );
    }
  });
  return DecorationSet.create(doc, decos);
}

export function activeDisplayMathPreview(state: EditorState): string | null {
  const { doc, selection } = state;
  let activeLatex: string | null = null;
  doc.descendants((node, pos, parent) => {
    if (activeLatex !== null) return false;
    if (!node.isText || !node.text) return;
    if (parent?.type.name === 'codeBlock') return;
    if (node.marks.some((mk) => mk.type.name === 'code')) return;

    for (const run of findMathRuns(node.text)) {
      if (!run.display) continue;
      const from = pos + run.from;
      const to = pos + run.to;
      if (selectionTouchesRange(selection.from, selection.to, from, to + 1)) {
        activeLatex = run.latex;
        return false;
      }
    }
  });
  return activeLatex;
}

export function activeDisplayMathEndPosition(state: EditorState): number | null {
  const { doc, selection } = state;
  let activeEnd: number | null = null;
  doc.descendants((node, pos, parent) => {
    if (activeEnd !== null) return false;
    if (!node.isText || !node.text) return;
    if (parent?.type.name === 'codeBlock') return;
    if (node.marks.some((mk) => mk.type.name === 'code')) return;

    for (const run of findMathRuns(node.text)) {
      if (!run.display) continue;
      const from = pos + run.from;
      const to = pos + run.to;
      if (selectionTouchesRange(selection.from, selection.to, from, to + 1)) {
        activeEnd = to;
        return false;
      }
    }
  });
  return activeEnd;
}

function selectionTouchesRange(selectionFrom: number, selectionTo: number, from: number, to: number): boolean {
  return selectionFrom <= to && selectionTo >= from;
}

function mathWidget(latex: string, display: boolean, view: EditorView, sourceFrom: number, sourceTo: number): HTMLElement {
  const span = document.createElement('span');
  span.className = display ? 'math-live math-live-display' : 'math-live';
  span.contentEditable = 'false';
  span.addEventListener('mousedown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const openerWidth = display ? 2 : 1;
    const target = globalThis.Math.min(sourceTo, sourceFrom + openerWidth);
    const pos = globalThis.Math.max(0, globalThis.Math.min(target, view.state.doc.content.size));
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos)).scrollIntoView());
    view.focus();
  });
  renderKatex(span, latex, display);
  return span;
}

// Replace stored `math` atom nodes with their `$…$` / `$$…$$` text so they become
// editable source under live preview. Called once when an editor mounts. The
// transaction is NOT added to history, so it can't be undone into a half-state.
export function demathifyDoc(editor: Editor): void {
  const { state } = editor;
  const repl: { from: number; to: number; text: string }[] = [];
  state.doc.descendants((node, pos) => {
    if (node.type.name !== 'math') return;
    const delim = node.attrs.display ? '$$' : '$';
    repl.push({ from: pos, to: pos + node.nodeSize, text: `${delim}${String(node.attrs.latex ?? '')}${delim}` });
  });
  if (repl.length === 0) return;

  repl.sort((a, b) => b.from - a.from);
  let tr = state.tr;
  for (const r of repl) tr = tr.replaceWith(r.from, r.to, state.schema.text(r.text));
  tr.setMeta('addToHistory', false);
  editor.view.dispatch(tr);
}

// Scan the editor doc for `$…$` / `$$…$$` runs still sitting in plain text and
// replace them with math atom nodes (one transaction). Called on commit so the
// STORED form is always atoms. Replacements are applied right-to-left so earlier
// positions stay valid as the doc shrinks.
export function mathifyDoc(editor: Editor): void {
  const { state } = editor;
  const mathType = state.schema.nodes.math;
  if (!mathType) return;

  const repl: { from: number; to: number; node: PMNode }[] = [];
  state.doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    if (node.marks.some((mk) => mk.type.name === 'code')) return;
    forEachMath(node.text, (start, end, latex, display) => {
      repl.push({ from: pos + start, to: pos + end, node: mathType.create({ latex, display }) });
    });
  });
  if (repl.length === 0) return;

  repl.sort((a, b) => b.from - a.from);
  let tr = state.tr;
  for (const r of repl) tr = tr.replaceWith(r.from, r.to, r.node);
  editor.view.dispatch(tr);
}
