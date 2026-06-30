import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { findMarkdownEmphasisRuns } from './markdownEmphasis';

export const MarkdownLivePreview = Extension.create({
  name: 'markdownLivePreview',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('markdownLivePreview'),
        props: {
          decorations: (state) => buildMarkdownLivePreviewDecorations(state),
        },
      }),
    ];
  },
});

export function buildMarkdownLivePreviewDecorations(state: EditorState): DecorationSet {
  const { doc, selection } = state;
  const decos: Decoration[] = [];

  doc.descendants((node, pos, parent) => {
    if (!node.isText || !node.text) return;
    if (parent?.type.name === 'codeBlock') return;
    if (node.marks.some((mark) => mark.type.name === 'code')) return;

    for (const run of findMarkdownEmphasisRuns(node.text)) {
      const from = pos + run.from;
      const to = pos + run.to;
      if (selectionTouchesRange(selection.from, selection.to, from, to)) continue;

      const openingTo = pos + run.innerFrom;
      const innerTo = pos + run.innerTo;
      decos.push(
        Decoration.inline(from, openingTo, { class: 'markdown-src-hidden' }),
        Decoration.inline(openingTo, innerTo, {
          class: run.kind === 'strong' ? 'markdown-live-strong' : 'markdown-live-em',
        }),
        Decoration.inline(innerTo, to, { class: 'markdown-src-hidden' }),
      );
    }
  });

  return DecorationSet.create(doc, decos);
}

function selectionTouchesRange(selectionFrom: number, selectionTo: number, from: number, to: number): boolean {
  return selectionFrom <= to && selectionTo >= from;
}
