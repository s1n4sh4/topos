# Tessera Issue List

这个文件记录开发过程中发现的具体缺陷、回归、交互瑕疵和待验证问题。`PROJECT_PLAN.md` 只放长期路线图和架构决策；这里放可逐条关闭的问题。

## 规则

- 新问题用 `TESS-###` 编号，编号递增。
- `Status` 用 `open` / `in-progress` / `done` / `deferred`。
- `Phase` 写问题所属阶段；跨阶段问题写最早应该解决的阶段。
- 如果问题来自实验分支或原型，记录 `Source`，方便回溯。
- 关闭问题时保留条目，把 `Status` 改成 `done`，并补充修复提交或验证方式。

## Done

### TESS-005 — 线/箭头无法拖动或改变长度

- Status: done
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
- Phase: Phase 2
- Source: `codex/phase2-3-archive`
- Summary: 选中图形时，text 也出现浏览器文本选区；复制粘贴只复制文字，不复制图形对象。
- Expected: 对象选中态不应触发浏览器文本 selection；复制/粘贴选中对象应走对象级 clipboard，而不是浏览器默认文字复制。
- Fix: `codex/phase2-integration-clean` adapts the `codex/phase2-object-clipboard-core` design to structured text/formula objects. Non-editing canvas objects use `user-select: none`; object copy/cut/paste writes and reads `application/x-tessera-objects+json`; pasted objects get new ids, preserve relative geometry, land at the last canvas cursor position, and are selected after paste. Plain text paste still creates a text object when no internal object payload is present.
- Verification: `npm run typecheck`, `npm run test`, `npm run build`, and Playwright verified text+rect multi-select leaves `window.getSelection()` empty, copy writes the Tessera MIME payload plus plain text fallback, paste clones selected objects with preserved text/math and selects the clones, cut removes the selected clones, undo restores them, formula copy/paste preserves static KaTeX, and plain text paste still works.
- Current re-verification: `codex/phase2-interaction-regression-verification`
  re-smoked the current Tauri gate branch with Playwright: rect+text
  multi-select left browser text selection empty, copy wrote the Tessera object
  MIME payload, paste cloned both objects and preserved text math, cut removed
  the clones, and Undo restored them.

## Open

### TESS-001 — 选中框/缩放手柄拖动滞留

- Status: in-progress
- Phase: Phase 3
- Source: `codex/phase2-3-archive`
- Summary: 单击选中对象后直接拖动 block，四角/手柄标记会留在原地。
- Expected: 拖动期间手柄要么隐藏，要么跟随对象一起做命令式 `transform`。优先选择跟随，除非性能或复杂度不划算。
- Progress: `codex/phase1-adornment-drag-hotpath` tags current line/arrow
  endpoint handles with `data-adornment-for` and collects those adornments once
  at drag start, so body-drag applies the same imperative `transform` to the
  selected object and its handles. `codex/phase1-adornment-smoke-contract`
  extends the browser smoke contract so future Phase 1/2 regression runs must
  include evidence that endpoint handles follow body-drag transforms.
  `codex/phase1-line-arrow-live-hardening` covers the fresh-direct-drag case:
  when a line/arrow was not already selected, endpoint handles stay hidden during
  the drag and become visible only after pointerup at the moved endpoints; when
  the line/arrow is already selected, handles still follow the object transform.
- Notes: 当前 Phase 1/2 主线只有 line/arrow endpoint handles；未来合并 Phase 3
  四角 resize handles 前，新的 handles 也必须复用 `data-adornment-for` 并通过
  browser smoke 验证后才能关闭此 issue。
