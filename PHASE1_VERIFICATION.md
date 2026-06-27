# Tessera Phase 1 Verification

This file records focused evidence for the Phase 1 interaction-engine gates.
`PROJECT_PLAN.md` keeps the roadmap; this file keeps reproducible verification
notes for the current DOM interaction core.

## Verified Gates

### Drag Hot Path

- Branch: `codex/phase1-hotpath-verification`
- Date: 2026-06-28
- Tool: Playwright against `http://127.0.0.1:5173/`
- Scenario: clear IndexedDB, load seed scene, drag the seed rect by `80px, 50px`,
  then undo.

Observed:

- Before drag: rect at `left: 160px`, `top: 200px`; no transform; Undo disabled.
- During pointermove: rect model position styles still `left: 160px`,
  `top: 200px`; live DOM has `transform: translate(80px, 50px)` and
  `will-change: transform`; Undo still disabled.
- On pointerup: transform clears; rect model position updates to `left: 240px`,
  `top: 250px`; Undo becomes enabled.
- After Undo: rect returns to `left: 160px`, `top: 200px`; Undo becomes disabled.

Conclusion:

- Drag pointermove stays on the imperative DOM hot path.
- The model mutation is committed once on pointerup.
- The move is one undoable command.

## Re-run Notes

Use a fresh dev server for the current branch before running browser smoke:

```sh
npm run dev -- --host 127.0.0.1
```

The browser smoke should clear IndexedDB for `http://127.0.0.1:5173/` before
checking seed-object behavior, otherwise previous persisted scene data can change
object positions and counts.
