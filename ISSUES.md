# Tessera Issue List

这个文件记录开发过程中发现的具体缺陷、回归、交互瑕疵和待验证问题。`PROJECT_PLAN.md` 只放长期路线图和架构决策；这里放可逐条关闭的问题。

## 规则

- 新问题用 `TESS-###` 编号，编号递增。
- `Status` 用 `open` / `in-progress` / `done` / `deferred`。
- `Phase` 写问题所属阶段；跨阶段问题写最早应该解决的阶段。
- 如果问题来自实验分支或原型，记录 `Source`，方便回溯。
- 关闭问题时保留条目，把 `Status` 改成 `done`，并补充修复提交或验证方式。

## Done

### TESS-004 — 图形选中时浏览器文本 selection/clipboard 介入

- Status: done
- Phase: Phase 2
- Source: `codex/phase2-3-archive`
- Summary: 选中图形时，text 也出现浏览器文本选区；复制粘贴只复制文字，不复制图形对象。
- Expected: 对象选中态不应触发浏览器文本 selection；复制/粘贴选中对象应走对象级 clipboard，而不是浏览器默认文字复制。
- Fix: `codex/phase2-object-clipboard-core` disables browser text selection for non-editing canvas objects and adds model-level copy/cut/paste for selected objects using an internal clipboard MIME payload. Pasted objects get new ids, preserve relative geometry, land at the last canvas cursor position, and are selected after paste.
- Verification: `npm run typecheck`, `npm run test`, `npm run build`, strict `any` scan, unit test verified pasted batches undo as one command, and Playwright verified multi-object copy/paste, cut removal, and paste-at-cursor placement.

## Open

### TESS-001 — 选中框/缩放手柄拖动滞留

- Status: open
- Phase: Phase 3
- Source: `codex/phase2-3-archive`
- Summary: 单击选中对象后直接拖动 block，四角/手柄标记会留在原地。
- Expected: 拖动期间手柄要么隐藏，要么跟随对象一起做命令式 `transform`。优先选择跟随，除非性能或复杂度不划算。
- Notes: 当前 Phase 1 主线没有手柄；合并 Phase 3 手柄能力前必须验证。

### TESS-002 — inline math 静态渲染丢失

- Status: open
- Phase: Phase 2
- Source: `codex/phase2-3-archive`
- Summary: inline 公式在未选中/选中状态下都不显示，进入编辑模式才显示，退出编辑后再次消失。
- Expected: inline math 在未选中、选中、编辑后退出三种状态都稳定显示。
- Notes: 优先检查 TipTap JSON -> static HTML -> KaTeX hydration 的生命周期和选择态重渲染。

### TESS-003 — 独立公式 block double-click 命中不可靠

- Status: open
- Phase: Phase 2
- Source: `codex/phase2-3-archive`
- Summary: 单击公式 block 后再双击不会进入编辑，反而在空白处创建新 text block；之后再双击才进入公式编辑。
- Expected: 公式 block 的 click/double-click 命中应可靠，single-click 后 double-click 不应误判为空白。
- Notes: 优先检查 pointer capture 后的 `dblclick` target retargeting，以及公式对象的坐标 hit-test 是否使用实际测量尺寸。
