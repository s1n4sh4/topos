import { Node, mergeAttributes, nodeInputRule } from '@tiptap/core';
import type { Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import katex from 'katex';

// Obsidian-style inline math for the text editor. A single inline atom node holds
// the LaTeX source plus a `display` flag ($$…$$ → block-style display math; $…$ →
// inline). It is rendered with KaTeX. Keeping it INLINE (even for display math)
// avoids block-in-paragraph schema headaches — the `display` flag only changes how
// it is laid out (centered block vs inline), via CSS + KaTeX displayMode.
//
// Authoring model (matches Obsidian):
//   - Type `$x$`  → renders inline as you type the closing `$`.
//   - Type `$$x$$` → renders as display math.
//   - Double-click a rendered formula → reveals its `$…$` source for editing.
//   - Click away / blur → any `$…$` source still in the text is rendered
//     (see mathifyDoc, called by the editor on commit).

// Render LaTeX into an element via KaTeX. throwOnError:false so malformed input
// shows fallback text (in red) instead of throwing on the canvas.
export function renderKatex(el: HTMLElement, latex: string, displayMode: boolean): void {
  try {
    katex.render(latex, el, { displayMode, throwOnError: false, output: 'html' });
  } catch {
    el.textContent = latex;
  }
}

// $$…$$ first (greedier) so it wins over the inline rule on the same input. The
// inline rule's lookbehind keeps it from firing on the inner `$` of a `$$` pair.
const BLOCK_RULE = /\$\$([^$\n]+)\$\$$/;
const INLINE_RULE = /(?<!\$)\$([^$\n]+)\$$/;

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    math: {
      /** Insert an inline math atom with the given LaTeX. */
      insertMath: (latex: string, display?: boolean) => ReturnType;
    };
  }
}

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

  // Static (non-editing) HTML: a placeholder span carrying the source, hydrated
  // into KaTeX by the render layer (see TextView). Keeps the serializer pure.
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { class: 'math' })];
  },

  addNodeView() {
    return ({ node, editor, getPos }) => {
      const dom = document.createElement('span');
      dom.className = 'math';
      dom.setAttribute('data-display', node.attrs.display ? 'true' : 'false');
      dom.title = 'Double-click to edit';
      renderKatex(dom, node.attrs.latex, Boolean(node.attrs.display));

      // Double-click reveals the raw source for editing. We replace the atom with
      // its `$…$` text and drop the cursor at the end; committing (blur/Esc) runs
      // mathifyDoc, which re-renders it.
      dom.addEventListener('dblclick', (e) => {
        e.preventDefault();
        if (typeof getPos !== 'function') return;
        const pos = getPos();
        const delim = node.attrs.display ? '$$' : '$';
        const src = `${delim}${node.attrs.latex}${delim}`;
        editor
          .chain()
          .focus()
          .command(({ tr, state }) => {
            tr.replaceWith(pos, pos + node.nodeSize, state.schema.text(src));
            return true;
          })
          .run();
      });

      return { dom };
    };
  },

  addCommands() {
    return {
      insertMath:
        (latex: string, display = false) =>
        ({ commands }) =>
          commands.insertContent({ type: 'math', attrs: { latex, display } }),
    };
  },

  addInputRules() {
    return [
      nodeInputRule({
        find: BLOCK_RULE,
        type: this.type,
        getAttributes: (match) => ({ latex: match[1], display: true }),
      }),
      nodeInputRule({
        find: INLINE_RULE,
        type: this.type,
        getAttributes: (match) => ({ latex: match[1], display: false }),
      }),
    ];
  },
});

// Scan the editor doc for `$…$` / `$$…$$` runs still sitting in plain text and
// replace them with math nodes (one transaction). Called on commit so leaving the
// editor renders any un-converted source — the click-away half of the authoring
// model above. Replacements are applied right-to-left so earlier positions stay
// valid as the doc shrinks.
export function mathifyDoc(editor: Editor): void {
  const { state } = editor;
  const mathType = state.schema.nodes.math;
  if (!mathType) return;

  const repl: { from: number; to: number; node: PMNode }[] = [];
  state.doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    const re = /\$\$([^$\n]+)\$\$|\$([^$\n]+)\$/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(node.text)) !== null) {
      const from = pos + m.index;
      const to = from + m[0].length;
      const display = m[1] != null;
      const latex = (display ? m[1] : m[2]) ?? '';
      repl.push({ from, to, node: mathType.create({ latex, display }) });
    }
  });
  if (repl.length === 0) return;

  repl.sort((a, b) => b.from - a.from);
  let tr = state.tr;
  for (const r of repl) tr = tr.replaceWith(r.from, r.to, r.node);
  editor.view.dispatch(tr);
}
