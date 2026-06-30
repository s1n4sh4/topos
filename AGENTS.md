# AGENTS.md — Topos

This file is the source of truth for how to build this project. Read it fully before writing code. If a decision is ambiguous, would add a dependency, or conflicts with these rules, **stop and ask** instead of guessing.

## What we are building

Topos is a **focused, local-first, plugin-friendly note app** built on a **DOM-based infinite canvas**. Any object (text, formula, shape, embed) can be freely positioned and moved. The mental model: *Obsidian-grade ownership and plugin-friendliness, but the host surface is a free 2D canvas instead of a top-to-bottom document.*

It is **NOT** a mindmap or kanban tool, and **NOT** a `<canvas>`/WebGL pixel app. Rendering is plain DOM.

Long-term roadmap lives in `PROJECT_PLAN.md`. Stay on the current goal below.

## CURRENT GOAL (build this, nothing more)

Advance the scaffolded **Tauri desktop shell** toward a distributable desktop
MVP while preserving the latest verified web canvas behavior.

1. **Preserve the web baseline** — keep the current Phase 1/2/3 behavior working
   on the Tauri branch: camera/pan/zoom, selection/marquee/group drag,
   line/arrow body drag and endpoint resize, text/formula rendering/editing,
   object clipboard, resize handles, and the current toolbar/workspace flows.
2. **Keep the native file bridge stable** — Open / Save As / Save must continue
   to go through `DocumentRepository` / `NativeDocumentRepository`; Tauri still
   provides only the native file bridge and must not own the scene model.
3. **Add build/bundle gates for the desktop MVP** — make the macOS `.app`
   bundle build reproducibly with `npm run tauri:bundle:gate`, keep bundle
   metadata aligned with Topos naming, and record DMG/signing/notarization as a
   later distribution slice if it is not deterministic locally.
4. **Verify desktop behavior with existing gates and smoke contracts** — keep
   `npm run tauri:gate`, `npm run tauri:smoke:verified`, and
   `npm run browser:smoke:verified` green while adding desktop delivery checks.

All model mutations still go through the **command layer** (see below). **Yjs**
provides undo/redo. Phase work is now a regression baseline, not the main line
unless it blocks Tauri or loses an already verified behavior.

### Acceptance criteria (definition of done for this goal)
- [ ] The Tauri branch contains the latest verified web functionality; no known
      Phase 1/2/3 regression is introduced while moving toward desktop delivery.
- [ ] Native Open / Save As / Save continue to use the existing document
      repository bridge, preserve undo/session semantics, and handle picker
      cancellation without corrupting the current document.
- [ ] `npm run tauri:bundle:gate` produces and validates the macOS `Topos.app`
      bundle metadata and executable from the scaffolded Tauri shell.
- [ ] `npm run tauri:gate`, `npm run tauri:smoke:verified`, and
      `npm run browser:smoke:verified` pass after bundle-gate changes.
- [ ] Strict TypeScript and the interaction hot-path rules remain enforced by
      the existing gates.

## Tech stack — use these; do NOT introduce alternatives without asking

- **Language / build:** TypeScript + Vite.
- **Framework:** React (chosen for ecosystem + agent reliability). *Solid is the performance alternative; do not switch unless instructed.*
- **Model state + undo + future sync:** Yjs (+ `y-indexeddb` for local persistence).
- **Rendering:** plain DOM + inline SVG + CSS transforms. **NO `<canvas>` / WebGL / pixel rendering.**
- **Input:** native **Pointer Events API** (`pointerdown/move/up`, `setPointerCapture`). **Do NOT add any drag/pan/zoom/gesture library.**
- **Spatial queries (only when object counts get large):** `rbush`.
- **Current desktop milestone:** Tauri.
- **Already present web baseline:** TipTap (ProseMirror) for text and KaTeX for math.
- **Later milestones (do not pull in yet):** typst.ts, DOMPurify + sandboxed iframe + CSP for embeds/plugins.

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
- Do not keep expanding Phase 1/2/3 unless it prevents a regression or blocks
  Tauri. The main implementation track is now the Tauri desktop shell.

## Commands

```
npm install
npm run dev        # dev server
npm run build      # production build
npm run typecheck  # tsc --noEmit
npm run test       # focused engine tests
npm run tauri:gate # Tauri/web promotion gate
npm run tauri:bundle:gate # production macOS .app bundle gate
```

(Adjust if the actual scaffold differs; keep this file updated when you do.)
