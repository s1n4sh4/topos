# Phase 1 Verification Log

This file records browser-level evidence for Phase 1 interaction-engine
acceptance criteria. Keep each entry tied to the branch that produced it.

## `codex/phase1-marquee-group-drag-verification`

- Date: 2026-06-28
- Tool: Playwright CLI against `http://127.0.0.1:5173/`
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
path, one-shot pointerup commit, and one-step Yjs undo all pass for this slice.
