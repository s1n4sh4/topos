# Topos Issue List

这个文件是项目已知问题和后续改进的统一登记表。`PROJECT_PLAN.md` 只放长期路线图和架构决策；这里放可逐条关闭的问题、交互瑕疵、回归、命名清理和产品入口改进。

本次整合范围：已检索仓库内全部 Markdown 文件；当前真正维护已知问题的是本文件，`PHASE_INTEGRATION.md` 作为分支/验证登记表保留引用，不再另开问题清单。

## 规则

- 新问题用 `TESS-###` 编号，编号递增。
- `Status` 用 `open` / `in-progress` / `done` / `deferred`。
- `完成状态` 用 `[x] 已完成` / `[ ] 未完成`，给人工阅读用；`Status` 仍是机器检查字段。
- `Phase` 写问题所属阶段；跨阶段问题写最早应该解决的阶段。
- 如果问题来自实验分支或原型，记录 `Source`，方便回溯。
- 关闭问题时保留条目，把 `Status` 改成 `done`，并补充修复提交或验证方式。

## Done

### TESS-005 — 线/箭头无法拖动或改变长度

- Status: done
- 完成状态: [x] 已完成
- Phase: Phase 2
- Source: `codex/phase2-3-archive`
- Summary: 线和箭头对象虽然显示在画布上，但线身命中区域太窄/不可靠，导致无法像其它对象一样拖动；也没有端点编辑入口，无法改变长度。
- Expected: 线/箭头可以通过线身选中并整体拖动；选中单条线/箭头时显示端点 handle，拖动端点可以改变起点或终点，并作为一个命令层 undo step。
- Fix: `codex/phase2-line-arrow-core` adds a transparent thick SVG hit stroke for reliable pointer targeting, line/arrow endpoint handles, and a `setLineEndpoint` command that updates line geometry through Yjs undo.
- Verification: `npm run typecheck`, `npm run test`, `npm run build`, strict `any` scan, and Playwright verified arrow body drag plus endpoint resize. Follow-up Playwright verification also covered a newly created line: body drag, endpoint resize, and one-step undo of the endpoint edit.
- Current re-verification: `codex/phase2-interaction-regression-verification`
  re-smoked the current Tauri gate branch with Playwright: seed arrow body drag,
  seed arrow endpoint resize + Undo, toolbar-created line body drag, and
  toolbar-created line endpoint resize + Undo all passed.

### TESS-002 — inline math 静态渲染丢失

- Status: done
- 完成状态: [x] 已完成
- Phase: Phase 2
- Source: `codex/phase2-3-archive`
- Summary: inline 公式在未选中/选中状态下都不显示，进入编辑模式才显示，退出编辑后再次消失。
- Expected: inline math 在未选中、选中、编辑后退出三种状态都稳定显示。
- Fix: `codex/phase2-text-formula-core` stores text as deterministic TipTap JSON, normalizes `$...$` / `$$...$$` into math atoms for static render, and hydrates static math placeholders through KaTeX after React commits. Static text now only rewrites its DOM when text content changes, so move commits only update position and no longer reset inline formula DOM.
- Verification: `npm run typecheck`, `npm run test`, `npm run build`, strict `any` scan, and Playwright verified seed inline math, edited inline math, and drag-release inline math all keep KaTeX output. Re-verified after merging into `codex/phase2-integration-clean`.
- Current re-verification: `codex/phase2-interaction-regression-verification`
  re-smoked the current Tauri gate branch with Playwright: seed inline math kept
  one `.katex` render before selection, while selected, during transform-only
  drag, and after pointerup.

### TESS-003 — 独立公式 block double-click 命中不可靠

- Status: done
- 完成状态: [x] 已完成
- Phase: Phase 2
- Source: `codex/phase2-3-archive`
- Summary: 单击公式 block 后再双击不会进入编辑，反而在空白处创建新 text block；之后再双击才进入公式编辑。
- Expected: 公式 block 的 click/double-click 命中应可靠，single-click 后 double-click 不应误判为空白。
- Fix: `codex/phase2-text-formula-core` resolves double-click editing through the actual DOM object under `elementFromPoint(...).closest('[data-id]')`, then mounts the formula editor for formula objects.
- Verification: Playwright verified toolbar-created formulas can be edited and committed through the LaTeX editor, then render as static KaTeX without console errors. Re-verified after merging into `codex/phase2-integration-clean`: seed formula single-click + double-click entered the editor without creating a new text block, and commit returned to static KaTeX.
- Current re-verification: `codex/phase2-interaction-regression-verification`
  re-smoked the current Tauri gate branch with Playwright: seed formula
  single-click then double-click opened exactly one formula editor, kept text
  object count unchanged, committed `x^2 + 1`, and returned to static KaTeX.

### TESS-004 — 图形选中时浏览器文本 selection/clipboard 介入

- Status: done
- 完成状态: [x] 已完成
- Phase: Phase 2
- Source: `codex/phase2-3-archive`
- Summary: 选中图形时，text 也出现浏览器文本选区；复制粘贴只复制文字，不复制图形对象。
- Expected: 对象选中态不应触发浏览器文本 selection；复制/粘贴选中对象应走对象级 clipboard，而不是浏览器默认文字复制。
- Fix: `codex/phase2-integration-clean` adapts the `codex/phase2-object-clipboard-core` design to structured text/formula objects. Non-editing canvas objects use `user-select: none`; object copy/cut/paste writes and reads a Topos object MIME payload, with the legacy `application/x-tessera-objects+json` MIME kept as a compatibility fallback; pasted objects get new ids, preserve relative geometry, land at the last canvas cursor position, and are selected after paste. Plain text paste still creates a text object when no internal object payload is present.
- Verification: `npm run typecheck`, `npm run test`, `npm run build`, and Playwright verified text+rect multi-select leaves `window.getSelection()` empty, copy writes the Topos object MIME payload plus plain text fallback, paste clones selected objects with preserved text/math and selects the clones, cut removes the selected clones, undo restores them, formula copy/paste preserves static KaTeX, and plain text paste still works.
- Current re-verification: `codex/phase2-interaction-regression-verification`
  re-smoked the current Tauri gate branch with Playwright: rect+text
  multi-select left browser text selection empty, copy wrote the Topos object
  MIME payload, paste cloned both objects and preserved text math, cut removed
  the clones, and Undo restored them.

### TESS-007 — text block 顶部浮动格式菜单需要移除

- Status: done
- 完成状态: [x] 已完成
- Phase: Phase 2
- Source: User report 2026-06-28
- Summary: 选中或编辑 text block 时，block 顶部会出现一条浮动格式菜单；截图中该菜单遮挡画布并增加视觉噪音。
- Expected: 移除 text block 顶部浮动菜单。常用格式化能力应优先通过键盘快捷输入、简洁的全局/上下文命令入口或后续更克制的菜单承载，而不是每个 text block 顶部常驻一条工具条。
- Fix: `codex/phase2-remove-text-floating-menu` removes the per-object `FormatToolbar` from `TextObjectEditor`, deletes the `.fmt-toolbar` / `.fmt-btn` styling, and adds a source-level regression test so the floating menu is not reintroduced.
- Verification: Playwright on `http://127.0.0.1:5174/` verified the seed text enters TipTap editing without a floating format menu, keeps exactly one editor mounted, commits typed text on blur, and leaves browser text selection empty.
- Current re-verification: This branch records Text Floating Format Menu Removed
  evidence in `PHASE2_VERIFICATION.md`
  and covers it from `BROWSER_SMOKE_MANIFEST.json` / `BROWSER_SMOKE_RESULTS.json`.

### TESS-011 — text block 编辑态背景应保持透明

- Status: done
- 完成状态: [x] 已完成
- Phase: Phase 2
- Source: User report 2026-06-28
- Summary: 编辑 text block 时，block 背景不应被临时白底或其它编辑容器底色覆盖；如果画布背景有 grid，编辑态也应该透出 grid；如果背景没有 grid，就保持无底色。
- Expected: text block 的静态态、选中态和编辑态都遵守同一背景语义：文本自身可以有必要的光标/选区/焦点 affordance，但 block 容器不应强制填充背景色。编辑态应能看见底层 canvas/grid，并且不影响文字可读性。
- Fix: `codex/phase2-transparent-text-editing` removes the forced `background: '#fff'` from the text editing container while keeping the existing focus border and commit-on-blur editor behavior.
- Verification: Playwright on `http://127.0.0.1:5174/` verified text edit mode reports transparent background `rgba(0, 0, 0, 0)`, keeps a visible `2px solid rgb(99, 102, 241)` focus border, mounts exactly one TipTap editor, commits typed text on blur, and leaves browser selection empty.
- Current re-verification: This branch records Text Editing Transparent
  Background evidence in `PHASE2_VERIFICATION.md` and covers it from
  `BROWSER_SMOKE_MANIFEST.json` / `BROWSER_SMOKE_RESULTS.json`.

### TESS-006 — 公式和 Markdown 标记缺少成对快捷输入

- Status: done
- 完成状态: [x] 已完成
- Phase: Phase 2
- Source: User report 2026-06-28
- Summary: text block 编辑时，公式和语法标记还没有类似现代 Markdown 编辑器的成对输入行为。用户期望输入 `$` 自动补第二个 `$`，连续输入 `$$` 自动形成四个 `$`；`*` 也要同理支持 italic/bold 场景。
- Expected: 在 text block 编辑模式里，输入 `$`、`$$`、`*`、`**` 时自动插入配对标记并把光标放在中间；选中文本后输入这些 delimiter 应包裹选区；行为要保留可编辑源标记，不能只靠 toolbar 或 hover 格式化。
- Fix: `codex/phase2-paired-delimiters` adds a TipTap paired delimiter input
  adapter for `$` and `*`, with pure text transformation helpers and
  ProseMirror keyboard/text-input hooks. Empty cursor input creates paired
  markers, repeated input upgrades `$...$` to `$$...$$` and `*...*` to
  `**...**`, and selected text stays selected while being wrapped/upgraded.
- Verification: unit tests cover empty pair insertion, repeated delimiter
  upgrades, selection wrapping, wrapped-selection upgrades, and skipping closing
  delimiters. Playwright on `http://127.0.0.1:5174/` verified `$` -> `$$`,
  second `$` -> `$$$$`, `$$x+1$$` editable source, selected `alpha` wrapping to
  `$alpha$` then `$$alpha$$`, `*` -> `**`, second `*` -> `****`, `**bold**`
  editable source, commit on blur, and empty browser selection.
- Current re-verification: This branch records Paired Delimiter Input evidence
  in `PHASE2_VERIFICATION.md` and covers it from
  `BROWSER_SMOKE_MANIFEST.json` / `BROWSER_SMOKE_RESULTS.json`.

### TESS-001 — 选中框/缩放手柄拖动滞留

- Status: done
- 完成状态: [x] 已完成
- Phase: Phase 1/2 hardening
- Source: `codex/phase2-3-archive`
- Summary: 单击选中对象后直接拖动 block，四角/手柄标记会留在原地；当前 Phase 1/2 主线实际存在的可拖动 adornment 是 line/arrow endpoint handles。
- Expected: 当前主线的 line/arrow endpoint handles 在拖动期间要么隐藏，要么跟随对象一起做命令式 `transform`；未来 Phase 3 四角 resize handles 必须沿用同一 adornment 合同。
- Fix: `codex/phase1-adornment-drag-hotpath` tags current line/arrow endpoint
  handles with `data-adornment-for` and collects selected objects plus
  adornments once at drag start, so selected line/arrow body-drag applies the
  same imperative `transform` to the object and its handles.
  `codex/phase1-line-arrow-live-hardening` covers fresh direct body drag by
  hiding endpoint handles until pointerup when the object was not already
  selected. `codex/phase1-line-arrow-regression-gate` preserves each endpoint
  handle's center offset while it follows selected body-drag transforms.
  `codex/phase1-adornment-smoke-contract` and
  `codex/phase1-adornment-issue-closure` keep that behavior registered in the
  issue/smoke gates.
- Verification: `npm run interaction:hotpath` rejects drag collection without
  adornments. Playwright evidence in `PHASE2_VERIFICATION.md` verifies selected
  line/arrow handles follow body-drag transforms, while fresh direct line/arrow
  drags keep handles hidden or absent during drag and restore them at the moved
  endpoints after pointerup. `codex/phase1-line-arrow-regression-gate` further
  hardens the selected body-drag path so endpoint handles preserve their center
  offset with
  `handleTransforms=[translate(calc(-50% + 70px), calc(-50% + 35px)), translate(calc(-50% + 70px), calc(-50% + 35px))]`.
- Current re-verification: `BROWSER_SMOKE_MANIFEST.json` links TESS-001 to the
  line/arrow body-drag and endpoint-resize scenario, and
  `BROWSER_SMOKE_RESULTS.json` records the current passing evidence.

### TESS-013 — text block 选中命中应只落在文字内容上

- Status: done
- 完成状态: [x] 已完成
- Phase: Phase 2
- Source: User report 2026-06-28
- Summary: 为了能选中 embed 在一个 block 里的子 block，text block 不能再用整个矩形空白区域作为选中命中面；点击 text block 内部空白处不应选中外层 block。
- Expected: 普通选择 text block 时，只有点在文字、公式、可见内容或明确 handle 上才选中该 block；点在 block 空白处应穿透到 canvas 或内部/下层对象。拖动 text block 的交互也要相应调整：拖动应从文字内容、明确 drag affordance 或选中后的边框/handle 开始，而不是任意空白处。
- Fix: `codex/phase2-foundation-hardening` separates the static text object's
  movable root from its visible content hit target. The root keeps the stable
  `data-id` used by drag collection and command-layer movement, while the
  content layer uses `data-hit-id` and `pointer-events: auto`; the root uses
  `pointer-events: none`, so blank space inside the model width falls through to
  the canvas instead of selecting the text object.
- Verification: Playwright on `http://127.0.0.1:5173/` created a short text
  block, verified the outer root width was `300` while the content hit target
  width was `49.640625`, clicked the right-side blank area and saw
  `elementAtBlank was viewport` with selected count `0`, then clicked visible
  content to select `short` and dragged from content by `dragDelta was (60,30)`.
- Current re-verification: `BROWSER_SMOKE_MANIFEST.json` links TESS-013 to the
  text content hit-target scenario, and `BROWSER_SMOKE_RESULTS.json` records the
  current passing evidence.

### TESS-008 — 项目命名需要从 Tessera 统一改为 Topos

- Status: done
- 完成状态: [x] 已完成
- Phase: Project hygiene
- Source: User report 2026-06-28
- Summary: 代码、文档、UI、包名、文件扩展名、MIME 类型和 Tauri 命令中仍大量使用 Tessera/tessera；项目现在应统一命名为 Topos/topos。
- Expected: 用户可见文案、Markdown 文档、package metadata、保存文件类型、clipboard MIME、测试/验证输出、Tauri plan/contract 中的命名统一迁移到 Topos/topos，并保留必要的向后兼容读取路径。
- Notes: 这是跨代码、测试、文档和文件格式的迁移，不能用简单全局替换直接做完。需要先确认 `.tessera` 文件扩展名、`application/x-tessera-objects+json` MIME、Rust command 名和历史文档是否要同步重命名或保留兼容别名。
- Prior progress: `codex/topos-naming-boundary` makes Topos the
  user-facing package, README, seed text, toolbar tooltip, and planned Tauri
  desktop product name and establishes the compatibility boundary.
- Fix: `codex/topos-protocol-compatibility` promotes `.topos`,
  `topos.scene`, `application/x-topos-objects+json`, and `topos_*` Tauri file
  commands to the primary protocol while keeping `.tessera`, `tessera.scene`,
  the legacy object MIME, `tessera_*` commands, and old internal TS entry names
  as compatibility paths.
- Verification: `npm run typecheck` and `npm run test` verify Topos-primary
  document serialization, legacy Tessera document parsing, `.topos` save
  defaults with `.tessera` open compatibility, Topos clipboard MIME with legacy
  fallback, Topos Tauri command names with legacy command fallback, Topos
  bootstrap/root API names, and the naming-boundary registry.

### TESS-009 — 顶部菜单需要改成更直观简洁的多级菜单

- Status: done
- 完成状态: [x] 已完成
- Phase: Phase 2
- Source: User report 2026-06-28
- Summary: 当前顶部 toolbar 把 Open/Save、插入对象、Undo/Redo/Delete、缩放等操作平铺在一行，随着功能增加会变得拥挤且不够直观。
- Expected: 顶部入口改成更简洁的多级菜单模式，例如文件、编辑、插入、视图等分组；常用状态如文件名、dirty、zoom 仍清楚可见；鼠标和键盘操作都要容易发现。
- Notes: 菜单重构应保持当前命令层入口和 undo/redo 行为不变，并需要浏览器 smoke 覆盖常用创建、保存、撤销、缩放入口。
- Fix: `codex/phase2-toolbar-menus` replaces the flat one-row toolbar with
  File/Edit/Insert/View menu groups, keeps document title/dirty state and zoom
  visible outside menus, and closes menus after command execution so adjacent
  panels do not overlap or intercept clicks.
- Verification: Playwright on `http://127.0.0.1:5173/` verified menu groups
  File/Edit/Insert/View, visible `Untitled.topos` and `100%` zoom, Insert →
  Rectangle creating one command-layer object, Edit → Undo restoring the object
  count, View → Reset Zoom visibility, and keyboard Tab focus opening File.
- Current re-verification: `npm run typecheck`, `npm run test`,
  `npm run browser:smoke:manifest`, `npm run browser:smoke:verified`,
  `npm run issues:gate`, `npm run foundation:gate`, `npm run tauri:gate`,
  `npm run build`, and `git diff --check` all passed. `BROWSER_SMOKE_MANIFEST.json`
  and `BROWSER_SMOKE_RESULTS.json` include `phase2-toolbar-menu-groups`.

### TESS-010 — Doc 和空白 Canvas 需要成为两个清晰入口

- Status: done
- 完成状态: [x] 已完成
- Phase: Product direction
- Source: User report 2026-06-28
- Summary: 现在所有内容都进入同一个自由 canvas；用户希望有 Doc 和空白 Canvas 两种入口。Doc 底层仍可基于 canvas，但视觉和交互应更像 editor-like 文档；Canvas 入口则保持自由摆放。
- Expected: 启动/新建时提供 Doc 和 Canvas 两个入口。Doc 模式以文档编辑体验为主，有更明确的阅读宽度、文本流或页面感；Canvas 模式保留无限画布、自由对象、pan/zoom 和空间组织。
- Notes: 需要先定义同一 scene graph 下的 mode/session 表达方式，避免把 Doc 做成独立的非 canvas 文档系统；也要明确两种入口是否共享文件格式、命令层和对象模型。
- Fix: `codex/phase2-doc-canvas-entry` adds a session-level
  `workspaceMode` shared by Doc and Canvas, a startup Doc/Canvas entry,
  File-menu `New Doc` / `New Canvas` actions, a Doc-mode page guide, and a
  `DocumentSession.newUntitled(...)` path that replaces the same scene graph,
  clears undo, and starts clean without changing the `.topos` file schema.
- Verification: Playwright on `http://127.0.0.1:5173/` verified the startup
  entry exposed `Doc` and `Canvas`, default mode was `Canvas`, Doc entry switched
  the viewport to `doc-mode` with a `720x960` page guide, File menu exposed
  `New Doc` and `New Canvas`, New Canvas produced object count `0`, New Doc
  returned mode `Doc` with object count `0`, and new-document undo stayed
  disabled.
- Current re-verification: `npm run typecheck`, `npm run test`,
  `npm run browser:smoke:manifest`, `npm run browser:smoke:verified`,
  `npm run issues:gate`, `npm run foundation:gate`, `npm run tauri:gate`,
  `npm run build`, and `git diff --check` all passed.
  `BROWSER_SMOKE_MANIFEST.json` and `BROWSER_SMOKE_RESULTS.json` include
  `phase2-doc-canvas-workspace-entry`.

### TESS-012 — Popout 应拆分为原处两个可独立拖动编辑的 text block

- Status: done
- 完成状态: [x] 已完成
- Phase: Product direction
- Source: User report 2026-06-28
- Summary: 当前 popout 逻辑会把内容弹出到新的位置或新的浮层。用户期望 popout 后仍在原处表达结构变化：一个 block 变成两个 text block，二者都可以自由拖动和编辑。
- Expected: 触发 popout 后，在原位置附近生成两个独立 text block，保留可编辑内容和相对位置；两个 block 都进入普通 canvas 对象体系，可单独选中、拖动、编辑、复制/粘贴和 undo/redo。该变化必须通过命令层提交，不能直接改 DOM。
- Notes: 这会影响 text block 的点击命中和嵌套/内嵌 block 模型。建议不要把“内嵌 block”做成真实 DOM 嵌套的来源事实；更稳的方案是模型层表达 parent/anchor/flow relation，渲染时看起来嵌在一个 block 中，popout 时把 relation 拆成两个独立对象。
- Fix: `codex/phase2-popout-split-text-blocks` adds an Edit-menu
  `Split Text Block` command for selected multi-paragraph text. The UI computes
  two ordinary text objects near the original position and dispatches one
  `replaceObjectWithObjects` command, so Undo restores the original block as one
  command-layer step. Split results use new ids, and the second block is selected
  after split so immediate drag is independent rather than a group drag.
- Verification: Playwright on `http://127.0.0.1:5173/` verified Split Text Block
  was enabled for the seed text; after split text count was `2`; after split
  selected count was `1`; Undo restored text count to `1`; after re-split text
  count was `2`; dragging the second block left the first block at `(0,0)` delta
  and moved the second by `(60,24)`; double-click opened exactly one TipTap
  editor; browser selection stayed empty.
- Current re-verification: `npm run typecheck`, `npm run test`,
  `npm run browser:smoke:manifest`, `npm run browser:smoke:verified`,
  `npm run issues:gate`, `npm run foundation:gate`, `npm run tauri:gate`,
  `npm run build`, and `git diff --check` passed before commit;
  `BROWSER_SMOKE_MANIFEST.json` and `BROWSER_SMOKE_RESULTS.json` include
  `phase2-text-block-popout-split`.

### TESS-014 — Phase 3 四角 resize handles 必须复用 adornment hot path

- Status: done
- 完成状态: [x] 已完成
- Phase: Phase 3
- Source: Follow-up from `TESS-001`
- Summary: 当前 Phase 1/2 只存在 line/arrow endpoint handles；未来恢复或新增 Phase 3 四角 resize handles 时，不能重新引入“拖动对象但 handles 留在原地”的回归。
- Expected: 新的四角/边缘 resize handles 必须带稳定的 adornment 关联，例如 `data-adornment-for`，在对象 body-drag hot path 中要么跟随同一命令式 transform，要么在 fresh drag 期间隐藏并在 pointerup 后恢复到新位置；浏览器 smoke 必须覆盖选中后拖动、fresh 直接拖动、resize 和 undo 粒度。
- Fix: `codex/phase3-resize-handle-admission` adds rect/ellipse four-corner
  resize handles that carry `data-adornment-for`, `data-resize-handle`, and
  per-corner `data-drag-transform` metadata. Selected body-drag reuses the
  existing adornment collection hot path, fresh direct drags hide handles until
  pointerup, and resize commits through the command-layer `resizeObject`
  command as one Yjs undo step.
- Verification: Playwright on `http://127.0.0.1:5173/` verified fresh rect body
  drag kept resize handle count `0` and moved by `(40,18)`; pointerup restored
  `handleCount=4`; selected body drag moved handles with
  `handleTransforms=[translate(-50%, -50%) translate(24px, 12px), translate(50%, -50%) translate(24px, 12px), translate(-50%, 50%) translate(24px, 12px), translate(50%, 50%) translate(24px, 12px)]`;
  southeast resize changed the rect from `180x110` to `260x150`; Undo restored
  `180x110`. `PHASE3_VERIFICATION.md`, `BROWSER_SMOKE_MANIFEST.json`, and
  `BROWSER_SMOKE_RESULTS.json` record the smoke evidence.

### TESS-015 — 自动整理周围 text block

- Status: done
- 完成状态: [x] 已完成
- Phase: Product direction
- Source: User report 2026-06-28
- Summary: 用户希望增加自动整理周围 text block 的功能，让散落在附近的文字块看起来更规整。
- Expected: 选中一个或多个 text block 后，可触发“整理周围文本块”命令；系统只影响附近 text block，保持大致空间关系，把它们对齐到统一间距/列宽，避免明显重叠或歪斜，并通过命令层一次性提交，支持 undo/redo。
- Notes: 第一版不做持续自动整理，避免用户拖动或编辑后位置突然变化。建议入口放在顶部多级菜单中，例如 `Edit -> Arrange Nearby Text Blocks`。后续可再扩展为“整理当前视口”或“整理全部 text block”。默认整理范围是当前选中对象附近；默认整理方式是网格/列宽对齐，尽量保持相对位置，不做语义重排；默认触发方式是手动菜单命令；第一版只整理 `text` block，不移动公式、形状、线条、嵌入对象，除非以后单独扩展。
- Fix: `codex/phase2-arrange-text-blocks-core` adds a pure nearby-text arrangement planner, a command-layer `arrangeTextBlocks` mutation that updates multiple text placements in one Yjs undo step, and an `Edit -> Arrange Nearby Text Blocks` menu command that is enabled only when selected text has nearby text peers.
- Verification: `npm run typecheck`, `npm run test`, `npm run issues:gate`, `npm run foundation:gate`, `npm run tauri:gate`, and `git diff --check` cover planner scope, command-layer undo granularity, menu discoverability, issue registry consistency, and pre-scaffold Tauri boundary checks. Playwright on `http://127.0.0.1:5175/` verified selecting the seed text, using `Edit -> Split Text Block`, then `Edit -> Arrange Nearby Text Blocks`: the arrange item was enabled, the second text block moved from `top=148` to `top=156`, and Undo restored it to `top=148`. No Tauri dependencies or real `src-tauri/` are added.

### TESS-016 — 评估并采用 macOS Liquid Glass 风格的 Tauri 桌面视觉层

- Status: done
- 完成状态: [x] 已完成
- Phase: Post-Tauri polish
- Source: User report 2026-06-30; Apple Developer “Meet Liquid Glass” guidance
- Summary: 用户希望评估 Topos 的 Tauri 桌面软件是否可以采用 Apple Liquid Glass 设计风格。当前 web/Tauri UI 主要是普通白底 toolbar、menu、workspace entry 和 doc page guide；未来 macOS 桌面版可以考虑让 controls/navigation 层更贴近 Liquid Glass。
- Expected: 在 Tauri scaffold 和原生 Open/Save 稳定之后，设计并实现一个 macOS 桌面视觉 polish slice：将 toolbar、menu panel、workspace entry、可选 sidebar/inspector 等控制层改成克制的 glass-like floating chrome，并保留画布内容层的清晰度。实现必须保持 DOM 渲染、命令层、hot-path 交互、菜单可用性和现有 smoke 合同不退化；需要验证浅色/深色背景、Doc/Canvas 模式、菜单展开、文字可读性、Reduce Transparency / Increase Contrast / Reduce Motion 等辅助功能场景。
- Notes: 可行，但应列为后期代办，不应阻塞当前 Tauri scaffold。Liquid Glass 按 Apple 指南更适合 navigation/control layer，不适合铺满内容层；Topos 的无限画布、text block、公式和形状应继续以内容为中心，避免 glass-on-glass、过度透明、低对比度和动画干扰。第一版应使用 CSS `backdrop-filter` / 半透明填充 / shadow / border 的渐进增强方案；在不支持或用户开启降低透明度时回退到高对比实体背景。不要引入新的 UI 框架或 WebGL；如果需要原生 vibrancy/material APIs，必须单独评估 Tauri/macOS 支持并新增后续 issue。
- Fix: Tauri bootstrap now marks the native runtime with `data-topos-runtime="tauri"` before React mounts. `src/index.css` adds a Tauri-scoped glass-like control chrome for toolbar, menu panel, and workspace entry only, with solid-background fallbacks for unsupported backdrop filters, Reduce Transparency, Increase Contrast, and Reduce Motion. The content layer, world transform, object renderers, command layer, and pointer hot path are unchanged.
- Verification: `npm run typecheck` and `npm run test` passed. New `desktopChrome` tests verify the Tauri runtime marker is set before mount, glass styling is scoped to control chrome, content-layer classes do not receive `backdrop-filter`, and accessibility fallback media queries are present.

### TESS-017 — 重新设计 Topos 桌面 app icon

- Status: done
- 完成状态: [x] 已完成
- Phase: Post-Tauri polish
- Source: User report 2026-06-30
- Summary: 用户希望将重新设计 Topos app icon 加入后期代办。当前 Tauri scaffold 计划只要求 `src-tauri/icons/icon.png` 存在以满足 Tauri context generation，尚未定义正式品牌图标系统。
- Expected: 在 Tauri scaffold 稳定之后，设计并落地一套正式 Topos 桌面 app icon，覆盖 macOS dock/app switcher、Tauri bundle 图标和需要的多尺寸导出。图标应体现 Topos 的本地优先、自由 canvas、文本/公式/空间整理气质，并与未来 Liquid Glass 风格的桌面 chrome 协调，但不能牺牲小尺寸识别度。
- Notes: 第一版可以先产出一个可交付 icon set 和替换流程，不需要同时重做整套品牌系统。验收应包括浅/深背景可读性、小尺寸辨识度、macOS 圆角/安全边距适配、Tauri build 图标路径更新、以及不会影响 web baseline 或 document 文件格式。若使用 AI 生成或外部素材，必须确认授权和可复现导出流程。
- Fix: Added `scripts/generate-app-icon.mjs` and `npm run icons:generate` to produce the app icon from repo-owned procedural drawing code without external assets. The generated desktop icon set is written to both `src-tauri/icons/` and the scaffold template: `32x32.png`, `128x128.png`, `128x128@2x.png`, `icon.icns`, and the 1024 source `icon.png`. `public/favicon.svg` uses the same spatial document icon system, and both real and template Tauri configs now declare the desktop `bundle.icon` set including `icons/icon.icns`. Readiness and bundle checks now reject missing bundle icon configuration, and bundle check also verifies the source PNG header and macOS app bundle icon metadata.
- Verification: `npm run icons:generate`, `npm run typecheck`, `npm run test`, and `npm run tauri:bundle:gate` passed. New `appIcon` tests verify PNG dimensions, RGBA header, source/template byte equality, favicon provenance marker, Tauri config wiring, and the reusable generator script. New readiness and bundle-check tests cover missing icon config failures and the generated macOS bundle icon metadata.

### TESS-018 — macOS release .app bundle 启动时 SIGABRT

- Status: done
- 完成状态: [x] 已完成
- Phase: Tauri Desktop MVP
- Source: `npm run tauri:bundle:gate` regression during TESS-017 verification
- Summary: `tauri build --bundles app --no-sign` 可以生成 `Topos.app`，但 release bundle smoke 直接执行 `.app/Contents/MacOS/topos` 时在 macOS 应用注册阶段 `SIGABRT`，导致 native bridge smoke 无法写出结果。
- Expected: 生成的 `Topos.app` release bundle 可以启动并完成 native bridge startup smoke；bundle metadata 检查应防止重新生成会触发 Carbon launch path 的 `Info.plist`。
- Fix: Added `src-tauri/Info.plist` and the scaffold template counterpart with `LSRequiresCarbon` set to `false`, registered the override as a required scaffold file, and extended readiness/bundle checks so source and generated `Topos.app/Contents/Info.plist` must both keep `LSRequiresCarbon=false`.
- Verification: Manual diagnosis on the generated bundle confirmed changing `LSRequiresCarbon` from `true` to `false` stopped the immediate `SIGABRT`. `npm run tauri:scaffold:plan`, targeted scaffold/bundle tests, and `npm run tauri:bundle:gate` passed; the final bundle check reported `Info.plist LSRequiresCarbon is false` and verified `Topos.app` wrote the release native bridge startup smoke result.

## Open
