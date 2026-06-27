# Phase 2 Verification Log

This file records browser-level evidence for Phase 2 interaction regressions
that must stay green before promoting the Tauri desktop shell work.

## Branch

- Branch: `codex/phase2-interaction-regression-verification`
- Base: `codex/phase1-tauri-gate-verification`
- Date: 2026-06-28
- Runtime: Vite dev server at `http://127.0.0.1:5173/`

## Line + Arrow Body Drag And Endpoint Resize

- Tool: Playwright CLI.
- Scenario: clear IndexedDB, reload seed scene, verify the seed arrow, add a new
  line through the toolbar, then verify the new line.

### Seed Arrow

- Body drag:
  - before: `left=260px`, `top=280px`, `transform=`
  - during drag by `(60, 20)`: `left=260px`, `top=280px`,
    `transform=translate(60px, 20px)`
  - after pointerup: `left=320px`, `top=300px`, `transform=`
  - after Undo: `left=260px`, `top=280px`, `transform=`
- End handle resize:
  - before: `width=170`, `height=80`, visual line
    `{x1:0, y1:80, x2:170, y2:0}`
  - during drag: `width=215`, `height=50`, visual line
    `{x1:0, y1:50, x2:215, y2:0}`
  - after pointerup: `width=215`, `height=50`, visual line
    `{x1:0, y1:50, x2:215, y2:0}`
  - after Undo: `width=170`, `height=80`, visual line
    `{x1:0, y1:80, x2:170, y2:0}`

### Toolbar-created Line

- Body drag:
  - before: `left=250px`, `top=290px`, `transform=`
  - during drag by `(35, 25)`: `left=250px`, `top=290px`,
    `transform=translate(35px, 25px)`
  - after pointerup: `left=285px`, `top=315px`, `transform=`
- End handle resize:
  - before: `width=170`, `height=40`, visual line
    `{x1:0, y1:40, x2:170, y2:0}`
  - during drag: `width=140`, `height=5`, visual line
    `{x1:0, y1:0, x2:140, y2:5}`
  - after pointerup: `width=140`, `height=5`, visual line
    `{x1:0, y1:0, x2:140, y2:5}`
  - after Undo: `width=170`, `height=40`, visual line
    `{x1:0, y1:40, x2:170, y2:0}`

Conclusion: the current Tauri gate branch still supports reliable line/arrow
body dragging, endpoint resizing, transform-only body-drag hot paths, and
one-step undo for endpoint edits.
