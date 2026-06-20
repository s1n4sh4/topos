# Tessera Phase Integration Plan

This document tracks how Phase 2/3 prototype work should be split before it is
merged back toward `master`. `PROJECT_PLAN.md` stays as the roadmap; `ISSUES.md`
tracks concrete bugs. This file is only about branch slicing and merge gates.

## Current State

- Baseline branch: `master`
- Integration branch under test: `codex/phase2-3-master-integration`
- Archive branch for prototype work: `codex/phase2-3-archive`
- Current integration status: builds and tests pass, but the diff is still too
  broad to merge as one unit.

The integration branch contains Phase 2 content work plus Phase 3 interaction
polish. The goal is to extract small branches that are easy to review and easy
to revert independently.

## Merge Rules

- Branch from `master` or from the latest accepted Phase 2 branch, not from the
  full Phase 2/3 integration branch unless explicitly stated.
- One user-visible capability per branch.
- Every model mutation must still go through `dispatch(cmd)`.
- Any new command must have undo/redo coverage.
- Pointer hot paths may update DOM imperatively, but must not dispatch or
  trigger framework renders per `pointermove`.
- Each branch must update `README.md` only for behavior that actually ships.
- Each closed regression must be recorded in `ISSUES.md` with the verification
  used to close it.

## Candidate Branches

### 1. `codex/phase2-line-arrow-core`

Scope:

- Make `line` and `arrow` objects selectable by their SVG DOM nodes.
- Allow whole-object drag for line/arrow.
- Add endpoint handles for length adjustment.
- Commit endpoint edits through `setLineEndpoint`.

Keep out:

- Rotation handles.
- Snap guides.
- Grouping and z-order changes.

Required gates:

- `npm run test`
- `npm run build`
- strict `any` scan over `src/model src/commands src/camera src/interaction`
- Browser smoke: create line and arrow, drag body, drag endpoint, undo endpoint,
  undo move, undo create.

### 2. `codex/phase2-text-formula-core`

Scope:

- TipTap-backed text object content.
- KaTeX standalone formula object.
- Static inline math rendering for `$...$` / `$$...$$`.
- Legacy text-content migration in `ModelStore`.
- Text/formula edit commit through command layer.

Keep out:

- Object clipboard.
- Paste-at-cursor.
- Rotation, snap, grouping, touch polish.

Required gates:

- `npm run test`
- `npm run build`
- strict `any` scan over `src/model src/commands src/camera src/interaction`
- Browser smoke: edit text, edit formula, inline math visible when unselected,
  selected, after edit exit, and after drag release.

### 3. `codex/phase2-paste-normalization`

Scope:

- Clipboard text/html normalization into Tessera text/formula objects.
- Cmd/Ctrl+V creates the paste target at the current canvas cursor position.
- Fallback to viewport center only when there is no known cursor over the canvas.

Depends on:

- `codex/phase2-text-formula-core`

Keep out:

- Object-level copy/cut/paste.
- Group-aware object paste.

Required gates:

- `npm run test`
- `npm run build`
- Browser smoke: paste plain text, paste inline math text, paste standalone
  formula-shaped LaTeX, verify targets appear at the cursor.

### 4. `codex/phase2-object-clipboard`

Scope:

- Prevent non-editing text selection from stealing object copy/cut.
- Copy/cut selected objects to `application/x-tessera-objects+json`.
- Paste cloned object groups centered at the current canvas cursor.
- Preserve group ids as new cloned group ids.
- Object paste is one `addObjects` command and one undo step.

Depends on:

- `codex/phase2-paste-normalization` if both paste paths share cursor-anchor
  logic.

Keep out:

- Rotation, snap, grouping UI changes beyond preserving cloned group ids.

Required gates:

- `npm run test`
- `npm run build`
- Browser smoke: copy selected rect, paste at cursor, undo paste, cut selected
  rect, undo cut, confirm `window.getSelection().toString()` stays empty while
  dragging over non-editing text.

### 5. Phase 3 Branches To Keep Separate

These should not be bundled into Phase 2 content branches:

- `codex/phase3-resize-rotate-handles`
- `codex/phase3-snap-guides`
- `codex/phase3-z-order-grouping`
- `codex/phase3-touch-pinch`
- `codex/phase3-tidy-organize`

Each Phase 3 branch should first prove that it does not regress the accepted
Phase 1/2 behavior.

## Shared Verification Gate

Run these for every candidate branch before considering it mergeable:

```bash
npm run test
npm run build
rg -n "\bas any\b|: any\b|<any>|Array<any>|Record<any" src/model src/commands src/camera src/interaction
```

Expected:

- Tests pass.
- Build passes.
- The strict `any` scan has no matches.
- Vite chunk-size warnings are allowed for now because KaTeX/TipTap are Phase 2
  dependencies; code splitting can be addressed separately.

## Current Regression Status

Closed regressions are tracked in `ISSUES.md`:

- `TESS-001`: selection handles no longer stay behind during object drag.
- `TESS-002`: inline math stays hydrated in static text, including after drag.
- `TESS-003`: standalone formula double-click hit detection is reliable.
- `TESS-004`: object clipboard no longer falls through to browser text
  selection.
- `TESS-005`: line/arrow drag and endpoint resizing work.
- `TESS-006`: paste creates content at the canvas cursor.

## Next Recommended Slice

Extract `codex/phase2-line-arrow-core` first. It is the smallest Phase 2 slice,
touches the interaction engine without pulling in TipTap/KaTeX, and directly
protects the seeded Phase 1 arrow object.
