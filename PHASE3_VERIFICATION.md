# Phase 3 Verification

## Resize Handle Admission

Branch: `codex/phase3-resize-handle-admission`

Runtime: Playwright against `http://127.0.0.1:5173/` after clearing IndexedDB.

- Fresh rect body drag: dragging the seed rectangle before it was selected kept
  resize handle count `0` and visible resize handle count `0` during
  pointermove, while the rect used `rectTransform=translate(40px, 18px)`.
  Pointerup selected the rect, moved it by `(40,18)`, and restored four resize
  handles at the moved position.
- Selected rect body drag: the selected rect exposed `handleCount=4`; every
  handle carried `data-adornment-for` and its corner `data-drag-transform`.
  During body drag the object used `objectTransform=translate(24px, 12px)` and
  the handles followed with
  `handleTransforms=[translate(-50%, -50%) translate(24px, 12px), translate(50%, -50%) translate(24px, 12px), translate(-50%, 50%) translate(24px, 12px), translate(50%, 50%) translate(24px, 12px)]`.
- SE resize: dragging the southeast resize handle changed the rect from
  `180x110` to `260x150`; during pointermove the live geometry reported
  `inlineWidth=260px` and `inlineHeight=150px`, with handle points updated to
  `nw=(224px,230px)`, `ne=(484px,230px)`, `sw=(224px,380px)`, and
  `se=(484px,380px)`.
- Undo: pressing `Control+Z` after resize restored the rect to `180x110` and
  kept `handleCount=4`, proving resize commits as one command-layer undo step.
