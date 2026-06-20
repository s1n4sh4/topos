# AGENTS.md — Tessera (working name; rename me)

This file is the source of truth for how to build this project. Read it fully before writing code. If a decision is ambiguous, would add a dependency, or conflicts with these rules, **stop and ask** instead of guessing.

## What we are building

Tessera is a **focused, local-first, plugin-friendly note app** built on a **DOM-based infinite canvas**. Any object (text, formula, shape, embed) can be freely positioned and moved. The mental model: *Obsidian-grade ownership and plugin-friendliness, but the host surface is a free 2D canvas instead of a top-to-bottom document.*

It is **NOT** a mindmap or kanban tool, and **NOT** a `<canvas>`/WebGL pixel app. Rendering is plain DOM.

Long-term roadmap lives in `PROJECT_PLAN.md`. **Do not build future milestones early.** Stay on the current goal below.

## CURRENT GOAL (build this, nothing more)

Implement the **interaction engine core** on a DOM-based surface:

1. **Camera / coordinates** — a world↔screen transform; pan (drag empty space or Space+drag) and zoom (wheel/ctrl-wheel) that keeps the point under the cursor fixed.
2. **Selection state machine** — click to select; Shift to add/remove; drag on empty space draws a marquee (box) that selects intersecting objects.
3. **Drag** — dragging a selected object moves all selected objects together.

All model mutations go through the **command layer** (see below). **Yjs** provides undo/redo.

### Acceptance criteria (definition of done for this goal)
- [ ] An infinite, pannable + zoomable surface renders objects from the model.
- [ ] Box-select multiple objects and drag them together, smoothly.
- [ ] Zoom keeps the point under the cursor fixed.
- [ ] Undo/redo works for create / move / delete, driven by the command layer + Yjs.
- [ ] During drag/pan/zoom there is **no framework re-render per `pointermove`** (hot path is imperative; commit once on `pointerup`).
- [ ] Strict TypeScript; no `any` in `model/`, `commands/`, `camera/`, `interaction/`.
- [ ] `npm run dev` works; a short README says how to try it.

Seed the canvas with a few hardcoded objects (a text box, a rect, an arrow) so selection/drag can be tested before content types exist.

## Tech stack — use these; do NOT introduce alternatives without asking

- **Language / build:** TypeScript + Vite.
- **Framework:** React (chosen for ecosystem + agent reliability). *Solid is the performance alternative; do not switch unless instructed.*
- **Model state + undo + future sync:** Yjs (+ `y-indexeddb` for local persistence).
- **Rendering:** plain DOM + inline SVG + CSS transforms. **NO `<canvas>` / WebGL / pixel rendering.**
- **Input:** native **Pointer Events API** (`pointerdown/move/up`, `setPointerCapture`). **Do NOT add any drag/pan/zoom/gesture library.**
- **Spatial queries (only when object counts get large):** `rbush`.
- **Later milestones (do not pull in yet):** TipTap (ProseMirror) for text, KaTeX + typst.ts for math, DOMPurify + sandboxed iframe + CSP for embeds/plugins, Tauri for the desktop shell.

## Architecture invariants (ALWAYS / NEVER)

- **ALWAYS** route every mutation through the command layer: `dispatch(cmd)`. UI handlers compute a command and dispatch it — they **never** mutate model state directly. (This is what makes undo, tests, serialization, and future plugins work. Eat our own dogfood.)
- **NEVER** make the rendered DOM the source of truth. Source of truth = the **clean object model (scene graph)** held in Yjs. HTML/SVG output is **export-only** (one-way snapshot), never the working format.
- **NEVER** store layout as HTML with absolute positioning. Positions live as numbers in the model.
- **NEVER** edit raw `contentEditable`. (Relevant from Phase 2 on: text objects use TipTap with deterministic serialization.)
- The **render layer is a pure function of the model**: `render(model, camera) → DOM/SVG`. No business logic, no mutation in render.
- **Hot path** (`pointermove` during drag/pan/zoom): update `transform` imperatively via refs / `element.style.transform`. Do **not** trigger React re-renders per move. Dispatch **one** command on `pointerup`.
- **Coordinates:** store all objects in **world** units. Convert screen↔world through the camera. Never bake screen pixels into the model.
- **Selection is UI state**, not model state. Keep it outside Yjs (a `Set<string>`), so undo doesn't churn on selection changes.
- **Stay focused:** do not add features not in `PROJECT_PLAN.md`.

## Data model (scene graph) — v0

A document is held in a Yjs doc:

```ts
type Id = string;

type Obj =
  | { id: Id; type: 'text';    x: number; y: number; w: number; content: string } // content: plain string now; TipTap JSON later
  | { id: Id; type: 'rect';    x: number; y: number; w: number; h: number; stroke: string; fill: string }
  | { id: Id; type: 'ellipse'; x: number; y: number; w: number; h: number; stroke: string; fill: string }
  | { id: Id; type: 'line';    x1: number; y1: number; x2: number; y2: number; stroke: string }
  | { id: Id; type: 'arrow';   x1: number; y1: number; x2: number; y2: number; stroke: string };

interface Doc {
  objects: Map<Id, Obj>; // Y.Map
  z: Id[];               // Y.Array — paint order, bottom→top
}
```

All positions/sizes are world units. Ids are stable strings (e.g. nanoid). Export later = serialize this model to a self-contained `.html` / `.svg`.

## Command layer — contract

- `dispatch(cmd)` applies a command to the Yjs doc inside **one** `Y.transaction` (so undo groups correctly).
- Minimum command set for the current goal:
  - `addObject(obj)`
  - `removeObjects(ids)`
  - `moveObjects(ids, dx, dy)`
  - `updateObject(id, patch)`
  - `reorder(id, toIndex)`
- Undo/redo = a Yjs `UndoManager` tracking the objects map and `z` array.
- Commands are the ONLY mutation entry point. If you need a new kind of change, add a command — don't reach into the model.

## Suggested structure

```
src/
  model/        # scene-graph types, Yjs doc setup, persistence (y-indexeddb)
  commands/     # command types + dispatch (the ONLY way to mutate the model)
  camera/       # world↔screen transform, pan, zoom
  interaction/  # pointer state machine: select, marquee, drag
  render/       # render(model, camera) -> DOM/SVG (pure)
  ui/           # toolbar, shell, app root
  main.tsx
PROJECT_PLAN.md
```

## How to work

- Start each module from its **types**. `tsconfig` with `"strict": true`.
- Small, verifiable steps. After each, the app must still run (`npm run dev`).
- Prefer clarity over cleverness — this is a long-lived codebase, not a demo.
- In each change, note **what to click to verify it** (manual test).
- Keep the hot-path performance rule above in mind for every interaction you add.
- Don't implement Phase 2+ content types, Tauri, plugins, or export yet.

## Commands

```
npm install
npm run dev        # dev server
npm run build      # production build
npm run typecheck  # tsc --noEmit
npm run test       # focused engine tests
```

(Adjust if the actual scaffold differs; keep this file updated when you do.)
