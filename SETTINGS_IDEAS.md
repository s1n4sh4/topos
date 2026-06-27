# Settings ideas (future)

Behaviors that are currently hardcoded but are good candidates for **user settings**
later. Nothing here is wired to a settings UI yet — this file just records the intent
so we remember to make them configurable.

## Wheel / scrolling while editing

- **Current behavior:** while editing a text/doc block, the mouse wheel scrolls the
  editor when the pointer is over it, and pans/zooms the canvas when the pointer is
  over empty canvas. (Implemented in `interaction/useInteraction.ts` `onWheel` +
  `render/TextObjectEditor.tsx` `max-height` / `overflow-y`.)
- **Setting idea:** let the user choose the wheel behavior during editing —
  e.g. *context-sensitive* (current default), *always scroll the editor*, or
  *always pan the canvas*. Related knobs: the editor's `max-height` before scrolling
  kicks in, and whether a doc/text block should also scroll when **not** editing
  (today the canvas owns the wheel when not editing, so static blocks don't scroll).

## Markdown grammar typing (Obsidian-style)

- **Current behavior:** markdown markup auto-formats as you type inside text/doc
  blocks, like Obsidian. `**bold**`/`__bold__`, `*italic*`/`_italic_`, `~~strike~~`,
  `` `code` `` (marks), `#`–`######` headings, `-`/`*`/`+` bullets, `1.` ordered
  lists, `>` blockquotes, and `---`/`___`/`***` horizontal rules come from TipTap
  StarterKit's input rules. `$…$` / `$$…$$` math live-previews while editing and
  becomes a stored math atom on commit (the Math extension). On top of that,
  typing `$$` auto-pairs a closing `$$` with the cursor inside (opens a display-
  math block in one keystroke) — see `src/render/markdownShortcuts.ts`, gated by
  `MARKDOWN_SHORTCUTS_DEFAULT` (default `true`). Auto-pairing fires only on the
  second adjacent `$` and is skipped inside code, so inline `$x$` and literal `$$`
  in code are untouched.
- **Setting idea:** a user toggle for markdown grammar typing (on/off), and
  finer-grained knobs — e.g. turn the `$$` auto-pair on/off independently, or add
  auto-pairing for other delimiters (`**`, `` ` ``) and more Obsidian shortcuts
  (`==highlight==`, `- [ ]` task lists) once those node/mark types exist. Today
  the behavior is hardcoded default-on; the flag is the single switch point.

## (add more candidates here as they come up)
