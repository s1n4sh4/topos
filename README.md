# Tessera

A focused, local-first, plugin-friendly note app built on a **DOM-based infinite
canvas**. Any object (text, shape, arrow) can be freely positioned and moved.

> Working name. Long-term roadmap lives in `PROJECT_PLAN.md`. This repo currently
> implements the **interaction-engine core** only (camera, selection, drag, undo).

## What's here

- A **DOM + inline-SVG** infinite canvas (no `<canvas>` / WebGL).
- **Camera**: pan + zoom with a world↔screen transform; zoom keeps the point
  under the cursor fixed. Wheel pan/zoom is imperative with a trailing commit.
- **Selection state machine**: click to select, Shift-click to toggle, drag on
  empty space for marquee (box) select.
- **Multi-object drag**: drag moves all selected objects together.
- **Text objects (TipTap)**: double-click to edit rich text; content is stored as
  deterministic TipTap JSON. Typing never touches Yjs — one `setObjectContent`
  command commits on blur/Esc (one undo step).
- **Formula objects (KaTeX)**: a block formula rendered from LaTeX; double-click
  to edit the raw LaTeX source manually.
- **Paste normalization**: pasting text on the canvas drops a new text object.
- **Documents from a template**: toolbar **+ Doc** embeds a wide (~720px),
  continuous **Obsidian-like markdown editor** in the canvas — one `text` object
  (`variant: 'doc'`) holding the whole parsed body (headings, lists, inline &
  display math). Drag it to move; **double-click to edit it like a note**.
- **Editor right-click menu**: while editing any text/doc, **right-click** for
  formatting (bold, italic, strike, code, headings, lists). In a doc the menu also
  has **⤴ Pop out selection**: *exactly* the selected text is moved onto the canvas
  as its own note/formula, dropped beside where it came from and auto-anti-stacked
  (the doc reflows; one undo step).
- **Inline multi-select**: hold **Cmd/Ctrl** and drag extra text spans to add them
  to a highlighted set, then **Pop out selection** moves all of them out at once.
- **Editing + canvas**: a text/doc being edited caps its height and scrolls
  vertically when the wheel is over it; the wheel over empty canvas still pans/zooms
  (the canvas isn't frozen while editing). See `SETTINGS_IDEAS.md` — this wheel
  behavior is a candidate user setting later.
- **Command layer + Yjs**: every mutation goes through `dispatch(cmd)`; undo/redo
  via `Y.UndoManager`. State persists to IndexedDB (`y-indexeddb`).

The hot path (`pointermove` during pan / marquee / drag, every wheel tick, and
every keystroke while editing) updates the DOM imperatively via refs — there is
**no React re-render per move/keystroke**. Commands are committed only at
boundaries (pointerup, the trailing edge of a wheel burst, blur/Esc).

## Run it

```bash
npm install
npm run dev        # dev server (default http://localhost:5173)
npm run build      # tsc --noEmit && vite build
npm run typecheck  # tsc --noEmit
npm run test       # focused engine tests
```

Open the dev URL. The canvas is seeded with a text box, a rectangle, and an
arrow so you can try the interactions immediately.

## What to click (manual verification)

- **Pan**: scroll (two-finger / wheel), or hold **Space** and drag, or drag with
  the middle mouse button.
- **Zoom**: hold **Ctrl/Cmd** and scroll. The point under the cursor stays put.
  Use the toolbar **Reset** button to return to 100%.
- **Select**: click an object. **Shift-click** to add/remove from the selection.
- **Marquee select**: drag on empty space — a box selects everything it
  intersects. **Shift-drag** to add to the current selection.
- **Move**: drag a selected object; all selected objects move together.
- **Add & type text**: **double-click empty space** (drops a box and starts
  typing), or toolbar **+ Text**. Click away / **Esc** to commit. An empty new
  box is discarded on commit.
- **Edit existing text/formula**: **double-click** the object. Edit-existing is
  never auto-deleted.
- **Edit a formula**: toolbar **+ Formula**, then edit the raw LaTeX
  (e.g. `\frac{a}{b}`). **Cmd/Ctrl+Enter** commits; **Esc** reverts.
- **Insert a document**: toolbar **+ Doc** drops a wide Obsidian-like markdown
  document (heading, paragraph with inline math, a display formula, a list) as one
  editor pane. Drag it to move; **double-click to edit** it like a note (right-click
  for formatting, `$…$`/`$$…$$` math, and Markdown shortcuts all work). **Undo**
  removes it in one step.
- **Format / pop out (right-click)**: while editing, **right-click** in the editor
  for the formatting menu. In a doc, select any part (within a block or across
  blocks) and choose **⤴ Pop out selection** — exactly that selection is *moved*
  onto the canvas beside it as its own note/formula and the doc reflows. One undo
  step restores it.
- **Multi-select spans**: while editing, hold **Cmd/Ctrl** and drag several text
  spans to highlight them, then right-click → **⤴ Pop out selection** to move them
  all out into one note.
- **Scroll a long note / pan while editing**: scroll (wheel) over a text/doc block
  to scroll its content; scroll over empty canvas to pan/zoom — the canvas stays
  live while you edit.
- **Paste**: copy text or Tessera objects, move the mouse over the canvas, then
  paste (**⌘/Ctrl+V**) — the new content appears at the cursor position.
- **Delete**: select, then **Del/Backspace** or the toolbar **Delete** button.
- **Add shape**: toolbar **+ Rect**.
- **Undo / Redo**: **⌘/Ctrl+Z** and **⌘/Ctrl+Shift+Z** (or toolbar buttons). Each
  create / move / delete / text edit / formula edit is one undo step.

## Architecture

```
src/
  model/        # scene-graph types, Yjs doc, IndexedDB persistence, seed, text-content helpers
  commands/     # Command type + dispatcher — the ONLY way to mutate the model
  camera/       # world↔screen transform, zoom-at-cursor (pure functions)
  interaction/  # pointer state machine (select / marquee / drag / pan / editing) + hook
  render/       # render(snapshot, selection) -> DOM/SVG (pure), + TipTap/KaTeX editor surfaces
  ui/           # App shell, toolbar, snapshot binding
```

Invariants (see `AGENTS.md` for the full list):

- Every mutation goes through `dispatch(cmd)` — UI handlers never touch the model.
- The model (Yjs) is the source of truth; the DOM is an export-only snapshot.
- Positions are stored in **world** units; screen↔world conversion goes through
  the camera.
- **Selection is UI state**, kept outside Yjs (a `Set<Id>`), so undo doesn't
  churn on selection changes.
