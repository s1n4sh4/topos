import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';

// Obsidian-style "grammar typing": type markdown markup and it formats as you go.
//
// Most of it is already provided by the editor's other extensions:
//   - StarterKit input rules: **bold** / __bold__, *italic* / _italic_, ~~strike~~,
//     `code` (marks); #..###### headings; - / * / + bullets; 1. ordered lists;
//     > blockquotes; --- / ___ / *** horizontal rules.
//   - The Math extension: $…$ / $$…$$ live-preview while editing and convert to a
//     stored math atom on commit.
// This extension adds the Obsidian-style extras StarterKit does NOT: auto-pairing
// $$ — at the start of a line or after a space, type `$$` and a closing `$$` is
// inserted with the cursor between them, so a display-math block opens in one
// keystroke (exactly like Obsidian). It composes with the Math live preview: type
// the LaTeX and `$$…$$` live-previews; on commit mathifyDoc turns it into an atom.
// (An abandoned empty `$$$$` is stripped on commit by stripEmptyMath in math.ts so
// it can't persist as literal delimiters.)
//
// Default ON. Recorded in SETTINGS_IDEAS.md as a future user setting; today it is
// hardcoded via MARKDOWN_SHORTCUTS_DEFAULT.
export const MARKDOWN_SHORTCUTS_DEFAULT = true;

export const MarkdownShortcuts = Extension.create({
  name: 'markdownShortcuts',
  addProseMirrorPlugins() {
    // The whole feature is gated by the flag so a future settings UI can flip it.
    if (!MARKDOWN_SHORTCUTS_DEFAULT) return [];
    return [
      new Plugin({
        key: new PluginKey('markdownShortcuts'),
        props: {
          // Fires for each typed character, BEFORE it is inserted. We auto-pair
          // only when this '$' completes an OPENING `$$` (start of line / after a
          // space) — so `$$` opens a display block, but a closing '$' of inline
          // `$x$`, a third '$', and `$$` inside code are all left alone.
          handleTextInput: (view, from, to, text) => {
            if (text !== '$' || from !== to) return false;
            const { state } = view;
            const $from = state.doc.resolve(from);
            if ($from.parent.type.name === 'codeBlock') return false;
            if ($from.marks().some((m) => m.type.name === 'code')) return false;
            const prev = from > 0 ? state.doc.textBetween(from - 1, from) : '';
            const prevPrev = from > 1 ? state.doc.textBetween(from - 2, from - 1) : '';
            // Fire only on the 2nd '$' of an OPENING pair: prev is the 1st '$' and
            // prev-prev (the char before the pair) is a line/space boundary. This
            // avoids firing on the CLOSING '$' of a completed inline math (`$x$`),
            // where prev-prev is the math content rather than a boundary — which
            // would strand a literal `$$$` and block typing adjacent inline maths.
            // It also naturally skips a 3rd+ '$' (prev-prev would be '$').
            const isOpening = prev === '$' && (prevPrev === '' || /\s/.test(prevPrev));
            if (!isOpening) return false;
            // `from` sits right after the first '$'. Insert the typed '$' plus a
            // closing '$$', then drop the cursor between the two pairs.
            const tr = state.tr.insertText('$$$', from, to);
            tr.setSelection(TextSelection.create(tr.doc, from + 1));
            view.dispatch(tr);
            return true;
          },
        },
      }),
    ];
  },
});
