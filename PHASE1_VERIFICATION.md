# Phase 1 Verification Log

This file records browser-level evidence for Phase 1 interaction-engine
acceptance criteria. Keep each entry tied to the branch that produced it.

## `codex/phase1-camera-zoom-verification`

- Date: 2026-06-28
- Tool: Playwright CLI against `http://127.0.0.1:5173/`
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
