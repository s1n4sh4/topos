# Tessera Phase Integration Plan

This document tracks how Phase 2/3 prototype work is being split before it is
merged back toward `master`. `PROJECT_PLAN.md` remains the roadmap; `ISSUES.md`
tracks concrete bugs; this file records branch slicing, gates, and merge order.

## Current State

- Baseline branch: `master`
- Archive branch for broad prototype work: `codex/phase2-3-archive`
- Integration planning branch: `codex/phase2-3-master-integration`
- Current policy: do not merge the broad archive branch. Merge only small,
  independently verified branches.

`master` is still the Phase 1 baseline plus the issue list. The Phase 2/3
prototype has been split into smaller branches listed below.

## Merge Rules

- Branch from `master` unless a dependency is explicitly listed.
- Keep one user-visible capability per branch.
- Every model mutation must go through `dispatch(cmd)`.
- Any new command must have undo/redo coverage.
- Pointer hot paths may update DOM imperatively, but must not dispatch or
  trigger framework renders per `pointermove`.
- Each branch must update `README.md` only for behavior that actually ships.
- Each closed regression must be recorded in that branch's `ISSUES.md` with the
  verification used to close it.

## Extracted Branches

| Branch | Head | Status | Closes | Notes |
| --- | --- | --- | --- | --- |
| `codex/phase2-line-arrow-core` | `03079d1` | verified | `TESS-005` | Master-based. Adds line/arrow hit targets, body drag, endpoint handles, and `setLineEndpoint`. |
| `codex/phase2-text-formula-core` | `4d3e77a` | verified | `TESS-002`, `TESS-003` | Master-based. Adds TipTap text, KaTeX formula, inline math hydration, edit commands, and plain text paste at cursor. |
| `codex/phase2-object-clipboard-core` | `8823fe3` | verified | `TESS-004` | Master-based v0 object clipboard. If merged after text/formula, rebase and adapt cloning/plain-text extraction for structured `TextContent` and formula objects. |
| `codex/phase2-3-paste-formula-stability` | `dc249fe` | verified | `TESS-006` | Integration-based follow-up. Aligns Cmd/Ctrl+V paste targets to the canvas cursor and hardens static math hydration after drag-release re-renders. |
| `codex/phase3-selection-handles-core` | `1d323f6` | verified | `TESS-001` | Master-based Phase 3 slice. Adds rect/ellipse resize handles and keeps/suppresses handles correctly during object drag. |
| `codex/phase2-document-template` | working | verified | — | Based on `codex/phase2-3-paste-formula-stability` (needs the Phase 2 text/formula + markdown parser). New capability: `+ Doc` embeds a wide (~720px) Obsidian-like markdown editor — one `text` object (`variant: 'doc'`). The editor formats via a **right-click menu** (the floating toolbar was migrated into it); in a doc the menu's **⤴ Pop out selection** moves the selected block(s) onto the canvas as their own object (`extractBlock`). |

## Branch Details

### `codex/phase2-line-arrow-core`

Scope:

- Make `line` and `arrow` objects reliably targetable by adding a transparent
  thick SVG hit stroke.
- Allow whole-object drag for line/arrow.
- Add endpoint handles for line/arrow length adjustment.
- Commit endpoint edits through `setLineEndpoint` as one undoable command.

Verification already run:

- `npm run typecheck`
- `npm run test`
- `npm run build`
- strict `any` scan over `src/model src/commands src/camera src/interaction`
- Playwright smoke: seed arrow body drag and endpoint resize; browser console
  error count was zero.

### `codex/phase2-text-formula-core`

Scope:

- TipTap-backed text object content.
- KaTeX standalone formula object.
- Static inline math rendering for `$...$` / `$$...$$`.
- Legacy text-content migration in `ModelStore`.
- Text/formula edit commit through command layer.
- Canvas-level plain text paste at last cursor position.

Verification already run:

- `npm run typecheck`
- `npm run test`
- `npm run build`
- strict `any` scan over `src/model src/commands src/camera src/interaction`
- Playwright smoke: seed inline math, edited inline math, drag-release inline
  math, toolbar formula editing, paste-at-cursor; browser console error count was
  zero except for unrelated favicon noise before reload.

Keep out of this branch:

- Object-level copy/cut/paste.
- Rich paste normalization from HTML/Markdown.
- Rotation, snap, grouping, touch/pinch, and organize/tidy.

### `codex/phase2-object-clipboard-core`

Scope:

- Disable browser text selection for non-editing canvas objects.
- Copy/cut selected objects to an internal
  `application/x-tessera-objects+json` payload.
- Paste cloned objects at the last canvas cursor position.
- Preserve relative geometry and assign fresh ids.
- Paste multiple objects via one `addObjects` command and one undo step.

Verification already run:

- `npm run typecheck`
- `npm run test`
- `npm run build`
- strict `any` scan over `src/model src/commands src/camera src/interaction`
- Unit test: `addObjects` creates and undoes a pasted batch as one command.
- Playwright smoke: selected text+rect left browser text selection empty; copy
  wrote the internal MIME payload; paste at `(640,420)` created and selected two
  cloned objects; cut removed those objects; browser console error count was zero.

Integration caveat:

- This branch is intentionally master-based and uses the current v0 `text.content`
  string shape. If the text/formula branch lands first, rebase this branch and
  update object clipboard helpers for structured `TextContent` and `formula`
  objects before merging.

### `codex/phase2-3-paste-formula-stability`

Scope:

- Track the latest canvas cursor with a native pointer listener so Cmd/Ctrl+V
  paste placement does not fall back to stale center placement.
- Place new pasted text/formula objects at the cursor world coordinate and
  select the pasted object immediately.
- Translate pasted object groups so their AABB top-left lands on the cursor.
- Make static inline math hydration key off LaTeX/display mode and non-empty
  rendered content, so drag-release re-renders cannot leave empty math spans.

Verification already run:

- `npm run typecheck`
- `npm run test`
- `npm run build`
- `git diff --check`
- Playwright smoke: pasted text landed at `(820,460)`, was selected
  immediately, rendered inline math, and a dragged seed text box still had both
  KaTeX math nodes with non-empty HTML after pointerup. A fresh page load had
  no console/page errors.

Integration caveat:

- This branch is integration-based because it touches the seam between
  text/formula paste and object clipboard. If Phase 2 slices merge separately,
  rebase this after `codex/phase2-text-formula-core` and the adapted object
  clipboard branch.

### `codex/phase3-selection-handles-core`

Scope:

- Add paint-only rect/ellipse selection handles on a single selected object.
- Dragging a selected object moves its handle overlay with the same imperative
  transform, preserving the no-render-per-pointermove rule.
- Direct-dragging an unselected object temporarily suppresses stale handles until
  selection is committed at pointerup.
- Commit rect/ellipse resize through `resizeObject` as one undoable command.

Verification already run:

- `npm run typecheck`
- `npm run test`
- `npm run build`
- `git diff --check`
- strict `any` scan over `src/model src/commands src/camera src/interaction`
- Playwright smoke: rect selection showed four handles; dragging the selected
  rect moved handles in lockstep; SE resize committed new geometry; switching
  selection by drag hid stale handles during the drag; browser console error
  count was zero.

Keep out of this branch:

- Text/formula width handles.
- Line/arrow endpoint handles.
- Rotation handles.

### `codex/phase2-document-template`

Scope:

- Extract the pure (regex-only) markdown parser out of `render/paste.ts` into a
  dependency-free `model/markdown.ts` (`parseMarkdownBlocks` / `parseMarkdownDoc`),
  shared by paste normalization and the document builder.
- Add `model/document.ts`: `buildDocumentObject(source, origin)` turns a
  markdown/LaTeX-like template into ONE wide (`DOC_WIDTH = 720`) `text` object with
  `variant: 'doc'`, holding the whole parsed body — a continuous Obsidian-like
  editor embedded in the canvas. No new object type, no new command — created via
  the existing `addObject`.
- `text` gains an optional `variant?: 'doc'` field driving page styling in the
  static render (`render.tsx`) and the editor surface (`TextObjectEditor.tsx`); the
  same TipTap editor/content/math path is reused.
- `+ Doc` toolbar button + `App.addDocument()` (one undo step), selecting the doc.
- Editor right-click menu (`EditorContextMenu`, portaled into `#root` so React's
  delegated events fire and `position: fixed` lands on screen): the floating format
  toolbar was migrated here (bold/italic/strike/code, H1/H2, bullet/numbered lists).
  Menu pointerdown is `stopPropagation`'d so it doesn't reach the viewport handler
  (which would commit + exit the edit), and a `menuOpenRef` suppresses the
  focus-loss blur-commit while the menu is open.
- Block pop-out (doc only): the menu's **⤴ Pop out selection** takes the EXACT
  selected slice (`doc.slice(from, to)`; a collapsed cursor falls back to its
  block), removes exactly that range from the editor, and dispatches the new
  `extractBlock` command (set doc content with the range removed + add the extracted
  object, in ONE transaction / undo step). `blocksToObject` (model/document.ts)
  builds the object; a lone `$$…$$` selection pops out as a `formula`, anything else
  as a `text` note. The note lands beside the selection (vertically aligned via
  `coordsAtPos`) and is anti-stacked by App's `resolvePlacement` (snapshot-aware).
- Inline multi-select (`render/multiSelect.ts`): a ProseMirror plugin tracks disjoint
  marked ranges (Cmd/Ctrl-drag adds a span; plain left mousedown clears) as state +
  decorations, mapped through edits. `getMarkedRanges` feeds pop-out, which merges
  overlaps, slices each range, and deletes them high→low in one transaction.
- Editing + canvas wheel: the editor caps its height (`maxHeight` + `overflow-y`);
  the viewport wheel handler scrolls the editor when the wheel is over it
  (`[data-editing]`) but still pans/zooms when over the canvas, so the canvas isn't
  frozen during editing. `SETTINGS_IDEAS.md` marks this as a future user setting.
- Drill-in (general group nicety, retained): double-clicking a grouped object
  singles it out unless it is already the sole selection, in which case it edits.
  Ungrouped objects (incl. the doc) still edit on the first double-click.

Verification already run:

- `npm run typecheck`
- `npm run test` (adds `tests/document.test.ts`, `tests/markdown.test.ts`)
- `npm run build`
- strict `any` scan over `src/model src/commands src/camera src/interaction`

Note: an earlier iteration of this branch built the document as a grouped column of
per-block objects (with double-click drill-in to single out a block). That was
reworked into the single wide-editor model above; block-extraction onto the canvas
is now a deferred follow-up.

Keep out of this branch:

- A reflowing frame/container object type and parent/child reparenting.
- Drag-handle (gutter) pop-out and a focused/full-screen editor view.
- Paste-as-document / source-dialog entry points (`buildDocumentObject` already
  accepts arbitrary markdown for a later add).

## Deferred Branches

These are not currently safe master-based branches:

- `codex/phase2-paste-normalization`: rich HTML/Markdown/LaTeX paste is partly
  covered by `codex/phase2-3-paste-formula-stability`, but still needs a clean
  master-based extraction after `codex/phase2-text-formula-core` lands.
- `codex/phase3-resize-rotate-handles`: rect/ellipse resize handles are covered
  by `codex/phase3-selection-handles-core`; text/formula width handles, line
  endpoint handles, and rotation handles still need separate extraction.
- `codex/phase3-snap-guides`: must be split from the broad archive and verified
  separately.
- `codex/phase3-z-order-grouping`: must be split from the broad archive and
  verified separately.
- `codex/phase3-touch-pinch`: must be split from the broad archive and verified
  separately.
- `codex/phase3-tidy-organize`: must be split from the broad archive and
  verified separately.

`TESS-001` is now represented by the standalone
`codex/phase3-selection-handles-core` Phase 3 slice. Remaining handle work is
tracked as deferred capability extraction, not as the original stale-handle
regression.

## Recommended Merge Order

1. `codex/phase2-line-arrow-core`
   - Smallest change and directly strengthens the seeded Phase 1 arrow object.
2. `codex/phase2-text-formula-core`
   - Establishes the Phase 2 content schema and commands.
3. Rebase `codex/phase2-object-clipboard-core` onto the accepted Phase 2 content
   baseline, then merge after adapting clipboard helpers to `TextContent` and
   `formula`.
4. Rebase `codex/phase2-3-paste-formula-stability` after the accepted text/formula
   and object clipboard baseline, then merge the cursor-paste + math hydration
   hardening.
5. Merge `codex/phase3-selection-handles-core` when Phase 3 object-resize UI is
   ready to land; it is independent of TipTap/KaTeX but should stay after Phase 1
   acceptance and Phase 2 content decisions.

If the immediate goal is only to improve current `master` without accepting
TipTap/KaTeX yet, `codex/phase2-object-clipboard-core` can also merge before
text/formula. That path will still require resolving clipboard helper conflicts
when text/formula is later integrated.

## Shared Verification Gate

Run these for every candidate branch before considering it mergeable:

```bash
npm run typecheck
npm run test
npm run build
rg -n "\bas any\b|: any\b|<any>|Array<any>|Record<any" src/model src/commands src/camera src/interaction
```

Expected:

- Typecheck passes.
- Tests pass.
- Build passes.
- The strict `any` scan has no matches.
- Browser smoke covers the branch's user-visible behavior.
- Vite chunk-size warnings are allowed for now when KaTeX/TipTap are included;
  code splitting can be addressed separately.

## Regression Status

Closed on extracted branches:

- `TESS-002`: `codex/phase2-text-formula-core`
- `TESS-003`: `codex/phase2-text-formula-core`
- `TESS-004`: `codex/phase2-object-clipboard-core`
- `TESS-005`: `codex/phase2-line-arrow-core`
- `TESS-006`: `codex/phase2-3-paste-formula-stability`
- `TESS-001`: `codex/phase3-selection-handles-core`

Still open / not yet standalone:

- None currently tracked.
