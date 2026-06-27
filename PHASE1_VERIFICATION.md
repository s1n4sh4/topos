# Phase 1 Verification Log

This file records browser-level evidence for Phase 1 interaction-engine
acceptance criteria needed before the actual Tauri shell work.

## Branch

- Branch: `codex/phase1-tauri-gate-verification`
- Base: `codex/tauri-bootstrap-contract`
- Date: 2026-06-28
- Runtime: Vite dev server at `http://127.0.0.1:5173/`

## Marquee Multi-select + Group Drag

- Tool: Playwright CLI.
- Scenario: clear IndexedDB, reload seed scene, marquee from screen
  `(80, 55)` to `(455, 335)`, drag the selected rect by `(70, 40)`, then Undo.
- Selection result: text, rect, and arrow/line selected; formula stayed
  unselected because it was outside the marquee bounds.
- Hot path result during drag:
  - text: `left=120px`, `top=70px`, `transform=translate(70px, 40px)`
  - rect: `left=160px`, `top=200px`, `transform=translate(70px, 40px)`
  - arrow/line: `left=260px`, `top=280px`, `transform=translate(70px, 40px)`
  - Undo button remained disabled.
- Commit result after pointerup:
  - text moved to `left=190px`, `top=110px`, transform cleared.
  - rect moved to `left=230px`, `top=240px`, transform cleared.
  - arrow/line moved to `left=330px`, `top=320px`, transform cleared.
  - Undo button became enabled.
- Undo result: text, rect, and arrow/line returned to their original positions
  with transforms cleared; Undo button became disabled again.

Conclusion: marquee selection, multi-object drag, pointermove transform-only hot
path, one-shot pointerup commit, and one-step Yjs undo all pass.

## Camera Zoom Anchor

- Tool: Playwright CLI.
- Scenario: clear IndexedDB, reload seed scene, place cursor at screen
  `(520, 420)`, then trigger `Control+wheel` zoom.
- Before zoom:
  - `.world` transform: `translate3d(0px, 0px, 0px) scale(1)`
  - toolbar zoom: `100%`
  - world point under cursor: `(520, 420)`
- Immediate wheel hot path:
  - `.world` transform:
    `translate3d(-372.324px, -300.723px, 0px) scale(1.71601)`
  - `.world` `will-change`: `transform`
  - toolbar zoom still: `100%`
  - world point under cursor: `(519.999301, 419.999301)`
- After the wheel burst commit:
  - `.world` transform remained:
    `translate3d(-372.324px, -300.723px, 0px) scale(1.71601)`
  - `.world` `will-change` cleared.
  - toolbar zoom updated to `172%`.
  - world point under cursor remained `(519.999301, 419.999301)`.
- Anchor drift: `(-0.000699, -0.000699)` world units, attributable to CSS matrix
  serialization rounding.

Conclusion: cursor-anchored zoom passes. The wheel hot path imperatively updates
the `.world` transform before the delayed React commit updates toolbar state.

## Command Undo Granularity

- Tooling:
  - `npm run test`: 38/38 passed.
  - Playwright CLI.
- Test coverage observed:
  - Back-to-back commands undo one command at a time.
  - `addObjects` undoes a pasted batch as one command.
  - `moveObjects` is applied and undone as one command.
  - `moveObjects` moves arrows by both endpoints.
  - `setLineEndpoint` is undone separately from object creation.
  - Text and formula content commands undo independently.
- Browser scenario: clear IndexedDB, reload seed scene, add a rect from the
  toolbar, drag it by `(45, 30)`, Undo the move, Delete it, Undo the delete,
  then Undo the original create.
- Object counts:
  - before: `4`
  - after create: `5`
  - after move: `5`
  - after Undo move: `5`
  - after delete: `4`
  - after Undo delete: `5`
  - after Undo create: `4`
- Rect state:
  - after create: `left=240px`, `top=240px`, `transform=`
  - during move: `left=240px`, `top=240px`,
    `transform=translate(45px, 30px)`
  - after move: `left=285px`, `top=270px`, `transform=`
  - after Undo move: `left=240px`, `top=240px`, `transform=`
  - after delete: object absent.
  - after Undo delete: restored at `left=240px`, `top=240px`.
  - after Undo create: object absent.

Conclusion: create, move, and delete are separate command-layer undo steps in
both unit tests and the browser UI flow.
