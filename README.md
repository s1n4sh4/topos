# Topos

A focused, local-first, plugin-friendly note app built on a **DOM-based infinite
canvas**. Any object (text, shape, arrow) can be freely positioned and moved.

> Working name. Long-term roadmap lives in `PROJECT_PLAN.md`. This branch contains
> the **interaction-engine core** plus the Phase 2 text/formula core.

## What's here

- A **DOM + inline-SVG** infinite canvas (no `<canvas>` / WebGL).
- **Camera**: pan + zoom with a world↔screen transform; zoom keeps the point
  under the cursor fixed. Wheel pan/zoom is imperative with a trailing commit.
- **Selection state machine**: click to select, Shift-click to toggle, drag on
  empty space for marquee (box) select.
- **Multi-object drag**: drag moves all selected objects together.
- **Text/formula core**: TipTap-backed text objects, KaTeX standalone formulas,
  and inline `$...$` / `$$...$$` math in text.
- **Canvas paste**: Cmd/Ctrl+V on the canvas creates a text object at the last
  cursor position; editors keep their native paste behavior.
- **Command layer + Yjs**: every mutation goes through `dispatch(cmd)`; undo/redo
  via `Y.UndoManager`. State persists to IndexedDB (`y-indexeddb`).

The hot path (`pointermove` during pan / marquee / drag) updates the DOM
imperatively via refs — there is **no React re-render per move**. A single
command is committed on `pointerup`.

## Run it

```bash
npm install
npm run dev        # dev server (default http://localhost:5173)
npm run build      # tsc --noEmit && vite build
npm run typecheck  # tsc --noEmit
npm run test       # focused engine tests
npm run browser:smoke:manifest  # checks the Phase 1/2 browser smoke manifest
npm run browser:smoke:template  # prints a pending smoke-result template
npm run browser:smoke:results -- --result smoke-results.json  # validates runner output
npm run browser:smoke:verified  # validates the committed observed smoke result
npm run foundation:gate          # runs the full Phase 1/2 + Tauri readiness gate
npm run tauri:scaffold:plan     # dry-run check for the planned Tauri scaffold
npm run tauri:scaffold:template # validates the scaffold templates
npm run tauri:scaffold:materialize # dry-runs scaffold file and package changes
```

Open the dev URL. The canvas is seeded with a text box, a rectangle, a formula,
and an arrow so you can try the interactions immediately.

`browser:smoke:template` prints a pending JSON skeleton for the required
Phase 1/2 smoke scenarios after checking that each manifest source document still
contains the required evidence tokens. `browser:smoke:results` does not run a
browser by itself; it validates the JSON output from a Playwright/Chrome/manual
smoke runner against `BROWSER_SMOKE_MANIFEST.json`, so a result cannot claim
success unless every required scenario is present, passed, and covers the
manifest evidence tokens. `foundation:gate` runs the no-result `--list-required`
contract check and `browser:smoke:verified` so the committed observed result
stays wired to the manifest before a real browser runner is added. Smoke result
entries also name their source document; validation checks that the named source
matches the manifest and still contains the required evidence tokens.

`tauri:scaffold:materialize` is dry-run by default. It lists the scaffold files
that would be copied from `templates/tauri-scaffold/` and the `package.json`
changes from `TAURI_SCAFFOLD_PLAN.json`; actual writes require
`--apply --approval-token APPLY_TAURI_SCAFFOLD`.

## What to click (manual verification)

- **Choose workspace**: use the startup **Doc** / **Canvas** entry. **Doc**
  shows a document-width page guide; **Canvas** keeps the open infinite canvas.
- **New workspace**: **File → New Doc** or **File → New Canvas** starts a clean,
  untitled session and clears undo history. These entries are disabled while the
  current document is dirty or an editor is active.
- **Pan**: scroll (two-finger / wheel), or hold **Space** and drag, or drag with
  the middle mouse button.
- **Zoom**: hold **Ctrl/Cmd** and scroll. The point under the cursor stays put.
  Use **View → Reset Zoom** to return to 100%.
- **Select**: click an object. **Shift-click** to add/remove from the selection.
- **Marquee select**: drag on empty space — a box selects everything it
  intersects. **Shift-drag** to add to the current selection.
- **Move**: drag a selected object; all selected objects move together.
- **Resize line/arrow**: select a line or arrow, then drag either endpoint
  handle to change its length.
- **Add & type text**: **Insert → Text**, or double-click empty space. Click
  away / **Esc** to commit. An empty new text box is discarded on commit.
- **Paste text**: move the cursor over the canvas and press **Cmd/Ctrl+V**.
  The pasted text object appears at that cursor position, with `$...$` inline
  math rendered after commit.
- **Copy/paste objects**: select one or more objects, then **Cmd/Ctrl+C** and
  **Cmd/Ctrl+V**. Topos copies the objects, not browser text selection.
- **Edit text/formula**: double-click a text or formula object, or select one and
  press **Enter/F2**.
- **Split text block**: select a multi-paragraph text object, then
  **Edit → Split Text Block**. It becomes two ordinary text objects; **Undo**
  restores the original block.
- **Edit formula**: **Insert → Formula** creates a KaTeX formula and opens its
  LaTeX editor. **Cmd/Ctrl+Enter** commits; **Esc** reverts.
- **Delete**: select, then **Del/Backspace** or **Edit → Delete**.
- **Add shape**: **Insert → Rectangle**, **Insert → Line**, or
  **Insert → Arrow** drops a new
  shape/connector.
- **Undo / Redo**: **⌘/Ctrl+Z** and **⌘/Ctrl+Shift+Z** (or **Edit → Undo/Redo**).
  Each create / move / line-endpoint edit / text edit / formula edit / object
  paste / delete is one undo step.

## Architecture

```
src/
  model/        # scene-graph types, Yjs doc, IndexedDB persistence, seed objects
  commands/     # Command type + dispatcher — the ONLY way to mutate the model
  camera/       # world↔screen transform, zoom-at-cursor (pure functions)
  interaction/  # pointer state machine (select / marquee / drag / pan) + hook
  render/       # render(snapshot, selection) -> DOM/SVG (pure)
  ui/           # App shell, toolbar, snapshot binding
```

Invariants (see `AGENTS.md` for the full list):

- Every mutation goes through `dispatch(cmd)` — UI handlers never touch the model.
- The model (Yjs) is the source of truth; the DOM is an export-only snapshot.
- Positions are stored in **world** units; screen↔world conversion goes through
  the camera.
- **Selection is UI state**, kept outside Yjs (a `Set<Id>`), so undo doesn't
  churn on selection changes.
