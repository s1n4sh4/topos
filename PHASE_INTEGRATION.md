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

## Deferred Branches

These are not currently safe master-based branches:

- `codex/phase2-paste-normalization`: rich HTML/Markdown/LaTeX paste should be
  extracted after `codex/phase2-text-formula-core` lands, because it needs the
  TipTap and KaTeX schemas.
- `codex/phase3-resize-rotate-handles`: must be split from the broad archive and
  verified separately.
- `codex/phase3-snap-guides`: must be split from the broad archive and verified
  separately.
- `codex/phase3-z-order-grouping`: must be split from the broad archive and
  verified separately.
- `codex/phase3-touch-pinch`: must be split from the broad archive and verified
  separately.
- `codex/phase3-tidy-organize`: must be split from the broad archive and
  verified separately.

`TESS-001` remains open for now. The old
`codex/phase2-3-drag-handle-overlay` branch demonstrates a fix in the broad
prototype, but it is not yet a standalone master-based Phase 3 slice.

## Recommended Merge Order

1. `codex/phase2-line-arrow-core`
   - Smallest change and directly strengthens the seeded Phase 1 arrow object.
2. `codex/phase2-text-formula-core`
   - Establishes the Phase 2 content schema and commands.
3. Rebase `codex/phase2-object-clipboard-core` onto the accepted Phase 2 content
   baseline, then merge after adapting clipboard helpers to `TextContent` and
   `formula`.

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

Still open / not yet standalone:

- `TESS-001`: selection/resize handles during Phase 3 drag interactions.
