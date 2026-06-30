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
- Adornment follow body drag:
  - selected arrow handle data attributes:
    `handleDataFor=[n_yyZK89hgL5SOopszkDb, n_yyZK89hgL5SOopszkDb]`
  - during body drag by `(70, 35)`: line
    `lineTransform=translate(70px, 35px)` and handles followed with
    `handleTransforms=[translate(70px, 35px), translate(70px, 35px)]`.
  - Current centered-adornment regression gate:
    `codex/phase1-line-arrow-regression-gate` preserves the handle center
    offset in the selected-body-drag hot path with
    `handleTransforms=[translate(calc(-50% + 70px), calc(-50% + 35px)), translate(calc(-50% + 70px), calc(-50% + 35px))]`.
    This slice is covered by `npm run interaction:hotpath`, unit tests, and
    the checked smoke artifact/source gates; fresh Playwright re-smoke was not
    rerun on this slice because browser automation escalation was rejected by
    the usage-limit gate.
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
body dragging, endpoint resizing, transform-only body-drag hot paths, endpoint
handle adornments that follow body-drag transforms, and one-step undo for endpoint edits.

### Fresh Direct Body Drag Re-check

- Branch: `codex/phase1-line-arrow-live-hardening`.
- Runtime: Vite dev server at `http://127.0.0.1:5174/` after restart, with
  IndexedDB cleared before the scenario.
- Fresh direct body drag:
  - seed arrow before: `left=260px`, `top=280px`, no endpoint handles rendered.
  - seed arrow during first drag by `(70, 35)`: `transform=translate(70px, 35px)`,
    handles hidden or absent during fresh drag: `handles=[]`.
  - seed arrow after pointerup: `left=330px`, `top=315px`, handles visible at
    the moved endpoints.
  - toolbar-created line during first drag by `(35, 25)`:
    `transform=translate(35px, 25px)`, handles hidden or absent during fresh
    drag: `handles=[]`.
  - toolbar-created line after pointerup: `left=285px`, `top=315px`, handles
    visible at the moved endpoints.
- Selected body drag still follows with adornments:
  - selected seed arrow during body drag by `(20, 10)`:
    `lineTransform=translate(20px, 10px)` and
    `handleTransforms=[translate(20px, 10px), translate(20px, 10px)]`.
- Endpoint resize still works after the fresh-drag path:
  - seed arrow end handle resize by `(72, -36)` grew from `width=170`,
    `height=80` to `width=242`, `height=116`; Undo restored `width=170`,
    `height=80`.
  - toolbar-created line end handle resize by `(-30, 45)` changed from
    `width=170`, `height=40` to `width=140`, `height=5`; Undo restored
    `width=170`, `height=40`.

## Text, Formula, And Object Clipboard

- Tool: Playwright CLI.
- Scenario: clear IndexedDB before each sub-scenario, reload seed scene, then
  verify static inline math, standalone formula editing, and object clipboard
  copy/paste/cut behavior.

### Inline Math Static Render

- Before selection: seed text had `1` `.katex` render at `left=120px`,
  `top=70px`.
- Selected state: seed text outline became `solid`, `.katex` count stayed `1`,
  and `window.getSelection()` stayed empty.
- During drag by `(25, 15)`: `.katex` count stayed `1`, and the text object used
  `transform=translate(25px, 15px)`.
- After pointerup: `.katex` count stayed `1`, text moved to `left=145px`,
  `top=85px`, and transform cleared.

### Standalone Formula Edit

- Before edit: seed formula had `1` `.katex` render and there was still only
  one text object in the scene.
- Single-click then double-click on the formula opened exactly one textarea and
  one `.obj.formula.editing` surface; text object count stayed `1`, so no
  accidental text block was created.
- After editing the LaTeX to `x^2 + 1` and committing by clicking empty space,
  the editor unmounted, formula `.katex` count was `1`, text object count stayed
  `1`, and static formula text rendered as `x2+1`.

### Object Clipboard

- Selected rect + text: selected object count was `2`, and
  `window.getSelection()` stayed empty.
- Copy event:
  - prevented browser default: `true`
  - Topos object MIME payload length: `688`
  - plain text fallback length: `150`
  - browser selection text stayed empty.
- Paste event:
  - prevented browser default: `true`
  - object count changed from `4` to `6`
  - pasted selected count was `2`
  - pasted selected text retained `1` `.katex` render
  - browser selection text stayed empty.
- Cut event:
  - prevented browser default: `true`
  - Topos object MIME payload length: `703`
  - object count changed from `6` to `4`
  - browser selection text stayed empty.
- Undo after cut restored object count to `6`.

### Text Floating Format Menu Removed

- Runtime: Vite dev server at `http://127.0.0.1:5174/` after restart, with
  IndexedDB cleared before the scenario.
- Before edit: text object count was `1`, editing count was `0`, TipTap editor
  count was `0`, floating format menu count stayed `0`, and browser selection
  stayed empty.
- During edit: double-clicking the seed text opened exactly one TipTap editor:
  `.obj.text.editing` count was `1`, `.tiptap-edit` count was `1`,
  `.fmt-toolbar` count was `0`, the active element stayed inside the editor,
  and browser selection stayed empty.
- After commit: typing `no floating menu` and clicking empty space unmounted the
  editor, `.obj.text.editing` count returned to `0`, `.tiptap-edit` count
  returned to `0`, committed text included `no floating menu`, floating format
  menu count stayed `0`, and browser selection stayed empty.

### Text Editing Transparent Background

- Runtime: Vite dev server at `http://127.0.0.1:5174/` after restart, with
  IndexedDB cleared before the scenario.
- Before edit: seed text had transparent static background, text object count
  was `1`, and browser selection stayed empty.
- During edit: double-clicking the seed text opened exactly one TipTap editor:
  `.obj.text.editing` count was `1`, `.tiptap-edit` count was `1`, editing
  background was transparent: `rgba(0, 0, 0, 0)`, the focus border stayed
  visible as `2px solid rgb(99, 102, 241)`, and browser selection stayed empty.
- After commit: typing `transparent edit` and clicking empty space unmounted the
  editor, committed text included `transparent edit`, static text background was
  still transparent, and browser selection stayed empty.

### Paired Delimiter Input

- Runtime: Vite dev server at `http://127.0.0.1:5174/` after restart, with
  IndexedDB cleared before the scenario.
- Empty cursor math input: pressing `$` produced `$$` with exactly one TipTap
  editor mounted; pressing `$` again upgraded it to `$$$$`; typing `x+1` then
  left editable source as `$$x+1$$`.
- Selected text math wrapping: after typing `alpha` and selecting it with
  Shift+ArrowLeft, selected text was `alpha`; pressing `$` produced `$alpha$`
  while keeping `alpha` selected; pressing `$` again upgraded it to
  `$$alpha$$` while keeping `alpha` selected.
- Markdown emphasis input: pressing `*` produced `**`; pressing `*` again
  upgraded it to `****`; typing `bold` then left editable source as `**bold**`.
- After commit: clicking empty space unmounted the editor, committed text
  included `**bold**`, and browser selection stayed empty.

### Text Content Hit Target

- Runtime: Vite dev server at `http://127.0.0.1:5173/` after restart on
  `codex/phase2-foundation-hardening`, with IndexedDB cleared before the scenario.
- Scenario: create a short text block through `+ Text`, type `short`, commit it,
  then compare the movable text object root with the visible content hit target.
- Geometry:
  - outer text object root: outer width `300`, `pointer-events: none`
  - visible content hit target: content hit width `49.640625`,
    `pointer-events: auto`
- Blank-area hit:
  - clicked inside the text object's right-side blank area at the same vertical
    center as the content.
  - elementAtBlank was `viewport`
  - blank click selected count stayed `0`
- Content hit:
  - clicking the visible content selected the text object:
    content click selected `short`
  - dragging from the visible content moved the text object root by exactly
    dragDelta was `(60,30)` and cleared the live transform after pointerup.

### Text Editor Live Preview And Camera

- Runtime: Vite dev server at `http://127.0.0.1:5174/` on
  `codex/tauri-scaffold-real-materialization`, with IndexedDB cleared before
  each scenario.
- Markdown emphasis live preview:
  - typed `**`, entered `first`, moved past the closing markers, and typed a
    following space.
  - after space visible text was `first `
  - hidden markdown marker spans were two `**` runs with `display: none`
  - markdown live strong text was `first`
  - moving the caret back near the word made hidden markdown marker count `0`
    and visible text returned to `**first** `
- Display math live preview:
  - typed `$$`, entered `x^2`, moved past the closing markers, and typed a
    following space.
  - display math live preview count was `1`
  - display math `.katex` count was `1`
  - hidden math source run count was `1`
- Obsidian-style display math edit re-check:
  - latest runtime: Vite dev server at `http://127.0.0.1:5173/` after restart,
    with IndexedDB cleared before the scenario.
  - typed `$$`; the editor produced `$$$$` and left the caret between markers.
  - entered `\sigma`; display math source stayed editable as `$$\sigma$$`,
    external draft preview count was `1`, ProseMirror draft preview count was
    `0`, and the draft preview rendered `σ`.
  - pressing End kept source visible at the closing marker; typing ` after`
    produced text containing `after` in the same text block.
  - after the caret moved away, hidden math source run count was `1`, display
    math live preview count was `1`, rendered display math pointer events were
    `auto`, and rendered display math text was `σ`.
  - clicking rendered display math once restored editable source
    `$$\sigma$$ after`, hidden math source run count `0`, and external draft
    preview count was `1`.
- Editing camera interaction:
  - before wheel, world transform was `translate3d(0px, 0px, 0px) scale(1)`
    and editor count stayed `1`
  - wheel pan while editing changed world transform to
    `translate3d(-80px, -40px, 0px) scale(1)` with editor count still `1`
  - cmd-wheel zoom while editing changed world transform to scale `1.47698`,
    toolbar zoom became `148%`, and editor count still `1`

### Text Block Popout Split

- Runtime: Vite dev server at `http://127.0.0.1:5173/` after restart on
  `codex/phase2-popout-split-text-blocks`, with IndexedDB cleared before the
  scenario.
- Split command:
  - selecting the seed text made `Edit -> Split Text Block` available:
    Split Text Block was enabled
  - after split text count was `2`
  - split produced a first block beginning `Topos` and a second block beginning
    `Inline math`
  - after split selected count was `1`, so immediate drag targets only one
    block instead of a group selection.
- Undo and repeat:
  - Edit menu Undo restored text count to `1`
  - selecting the restored text and splitting again succeeded; after re-split
    text count was `2`
- Independent object behavior:
  - dragging the selected second block moved only that block:
    first block drag delta stayed `(0,0)` and second block drag delta was
    `(60,24)`
  - double-clicking the moved second block opened exactly one editor:
    double-click opened exactly one TipTap editor
  - browser selection stayed empty

### Toolbar Menu Groups

- Runtime: Vite dev server at `http://127.0.0.1:5173/` after restart on
  `codex/phase2-toolbar-menus`, with IndexedDB cleared before the scenario.
- Initial toolbar state:
  - menu groups: File, Edit, Insert, View
  - File items: `Open`, `Save`
  - Edit items: `Undo`, `Redo`, `Delete`
  - Insert items: `Text`, `Formula`, `Rectangle`, `Line`, `Arrow`
  - View items: `Reset Zoom`
  - document title stayed `Untitled.topos`
  - zoom stayed visible at `100%`
- Insert command path:
  - opening Insert set `aria-expanded=true` and panel display to `flex`.
  - Insert menu created a rectangle: object count moved from `4` to `5`,
    rectangle count moved from `1` to `2`, and the title dirty marker appeared.
- Edit command path:
  - opening Edit set `aria-expanded=true`, panel display to `flex`, and Undo
    was enabled.
  - Edit menu Undo restored object count from `5` back to `4`, rectangle count
    from `2` back to `1`, and the title dirty marker cleared.
- View command path:
  - View menu Reset stayed discoverable: opening View set `aria-expanded=true`,
    panel display to `flex`, and the `Reset Zoom` item was present.
- Keyboard menu path:
  - keyboard focus opened File menu: after a clean page focus state, pressing
    Tab focused `File`, set `aria-expanded=true`, displayed the File panel, and
    exposed `Open` / `Save`.

### Doc And Canvas Workspace Entry

- Runtime: Vite dev server at `http://127.0.0.1:5173/` after restart on
  `codex/phase2-doc-canvas-entry`, with IndexedDB cleared before the scenario.
- Startup entry:
  - startup entry exposed `Doc` and `Canvas`
  - default mode was `Canvas`
  - initial toolbar title was `Untitled.topos`, dirty marker was absent, and
    object count was `4`
- Doc entry:
  - choosing `Doc` hid the startup entry and changed the toolbar mode to `Doc`
  - Doc entry switched viewport to `doc-mode`
  - doc page guide measured `720x960`
  - existing scene graph object count stayed `4`
  - Undo stayed disabled
- File menu new-document paths:
  - File menu exposed `New Doc` and `New Canvas`, both enabled while the
    document was clean.
  - New Canvas produced object count `0`, toolbar mode `Canvas`, viewport
    class `canvas-mode`, no doc page guide, no dirty marker, and undo stayed
    disabled.
  - New Doc returned mode `Doc` with object count `0`, viewport class
    `doc-mode`, a `720x960` doc page guide, no dirty marker, and new document
    undo stayed disabled.

Conclusion: inline math, formula double-click editing, and object clipboard
copy/paste/cut still pass on top of the current Tauri gate branch, and text
editing no longer renders a per-object floating format menu or forced opaque
editing background. Paired delimiter input now preserves editable source markers
for `$`, `$$`, `*`, and `**`, including selection wrapping. Text editing now
also live-previews markdown emphasis markers and display math source while
preserving editable source near the caret, and wheel pan / cmd-wheel zoom stay
available while a text block is being edited. Static text now
keeps the command-layer drag root separate from the visible content hit target,
so blank space inside a text block falls through to the canvas while visible
text remains selectable and draggable. Text block popout now splits one
multi-paragraph text object into two ordinary text objects through one command,
Undo restores the original object, and the split blocks can be independently
dragged and edited. The top toolbar now groups commands under
File/Edit/Insert/View while keeping the document title, dirty state, and zoom
visible, and menu commands still dispatch the existing create/undo/reset paths.
Doc/Canvas entries now exist at startup and in the File menu; new Doc and new
Canvas sessions replace the scene through `DocumentSession`, clear undo, and keep
the document clean while sharing the same scene graph and command layer.
