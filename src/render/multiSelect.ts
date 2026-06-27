import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

// Inline disjoint multi-selection for the text editor: hold Cmd/Ctrl and drag
// extra text spans to add them to a highlighted set (on top of the native
// selection). A plain left mousedown clears the set. The set drives "Pop out
// selection" so several separate spans can be popped out at once. ProseMirror has
// no native multi-range selection, so we track the ranges in plugin state +
// decorations and map them through edits.

export interface MarkedRange {
  from: number;
  to: number;
}
interface MultiSelectState {
  ranges: MarkedRange[];
}
type MultiSelectMeta = { type: 'set'; ranges: MarkedRange[] } | { type: 'clear' };

export const multiSelectKey = new PluginKey<MultiSelectState>('multiSelect');

export function getMarkedRanges(state: EditorState): MarkedRange[] {
  return multiSelectKey.getState(state)?.ranges ?? [];
}

// Append a range (ignoring empty/duplicate ones).
function addRange(ranges: MarkedRange[], r: MarkedRange): MarkedRange[] {
  if (r.to <= r.from) return ranges;
  if (ranges.some((x) => x.from === r.from && x.to === r.to)) return ranges;
  return [...ranges, r];
}

export const MultiSelect = Extension.create({
  name: 'multiSelect',
  addProseMirrorPlugins() {
    return [
      new Plugin<MultiSelectState>({
        key: multiSelectKey,
        state: {
          init: () => ({ ranges: [] }),
          apply(tr: Transaction, value: MultiSelectState): MultiSelectState {
            const meta = tr.getMeta(multiSelectKey) as MultiSelectMeta | undefined;
            if (meta?.type === 'set') return { ranges: meta.ranges };
            if (meta?.type === 'clear') return { ranges: [] };
            // Keep marked ranges valid as the doc changes.
            if (tr.docChanged && value.ranges.length > 0) {
              const mapped = value.ranges
                .map((r) => ({ from: tr.mapping.map(r.from), to: tr.mapping.map(r.to) }))
                .filter((r) => r.to > r.from);
              return { ranges: mapped };
            }
            return value;
          },
        },
        props: {
          decorations(state) {
            const ranges = multiSelectKey.getState(state)?.ranges ?? [];
            if (ranges.length === 0) return null;
            return DecorationSet.create(
              state.doc,
              ranges.map((r) => Decoration.inline(r.from, r.to, { class: 'multi-selected' })),
            );
          },
          handleDOMEvents: {
            mousedown: (view, event) => {
              const e = event as MouseEvent;
              if (e.button !== 0) return false; // ignore right/middle (context menu, pan)
              const cur = multiSelectKey.getState(view.state)?.ranges ?? [];
              if (e.metaKey || e.ctrlKey) {
                // Snapshot the existing selection so the primary span survives when
                // this modifier-drag replaces the native selection.
                const { from, to } = view.state.selection;
                if (to > from) {
                  view.dispatch(
                    view.state.tr.setMeta(multiSelectKey, { type: 'set', ranges: addRange(cur, { from, to }) }),
                  );
                }
              } else if (cur.length > 0) {
                view.dispatch(view.state.tr.setMeta(multiSelectKey, { type: 'clear' }));
              }
              return false;
            },
            mouseup: (view, event) => {
              const e = event as MouseEvent;
              if (!(e.metaKey || e.ctrlKey)) return false;
              const { from, to } = view.state.selection;
              if (to <= from) return false;
              const cur = multiSelectKey.getState(view.state)?.ranges ?? [];
              view.dispatch(
                view.state.tr.setMeta(multiSelectKey, { type: 'set', ranges: addRange(cur, { from, to }) }),
              );
              return false;
            },
          },
        },
      }),
    ];
  },
});
