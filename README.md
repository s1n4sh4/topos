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
- **Resize handles**: a single selected rectangle or ellipse shows corner
  handles; dragging a handle resizes it as one undoable command.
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
- **Resize**: select one rectangle or ellipse, then drag a corner handle. The
  handles follow while dragging the selected object and disappear while switching
  selection by drag.
- **Delete**: select, then **Del/Backspace** or the toolbar **Delete** button.
- **Add**: toolbar **+ Rect** drops a new rectangle.
- **Undo / Redo**: **⌘/Ctrl+Z** and **⌘/Ctrl+Shift+Z** (or toolbar buttons). Each
  create / move / resize / delete is one undo step.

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
