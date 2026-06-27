# Phase 1 Verification Log

This file records browser-level evidence for Phase 1 interaction-engine
acceptance criteria. Keep each entry tied to the branch that produced it.

## `codex/phase1-command-undo-verification`

- Date: 2026-06-28
- Tooling:
  - `npm run test`: 38/38 passed.
  - Playwright CLI against `http://127.0.0.1:5173/`.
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
- Button state:
  - before: Undo disabled, Delete disabled.
  - after create: Undo enabled, Delete disabled.
  - after Undo move: Undo enabled, Delete enabled.
  - after delete: Undo enabled, Delete disabled.
  - after Undo create: Undo disabled, Delete disabled.

Conclusion: create, move, and delete are separate command-layer undo steps in
both unit tests and the browser UI flow.
