# Tessera Issue List

这个文件记录开发过程中发现的具体缺陷、回归、交互瑕疵和待验证问题。`PROJECT_PLAN.md` 只放长期路线图和架构决策；这里放可逐条关闭的问题。

## 规则

- 新问题用 `TESS-###` 编号，编号递增。
- `Status` 用 `open` / `in-progress` / `done` / `deferred`。
- `Phase` 写问题所属阶段；跨阶段问题写最早应该解决的阶段。
- 如果问题来自实验分支或原型，记录 `Source`，方便回溯。
- 关闭问题时保留条目，把 `Status` 改成 `done`，并补充修复提交或验证方式。

## Done

### TESS-001 — 选中框/缩放手柄拖动滞留

- Status: done
- Phase: Phase 3
- Source: `codex/phase2-3-archive`
- Summary: 单击选中对象后直接拖动 block，四角/手柄标记会留在原地。
- Expected: 拖动期间手柄要么隐藏，要么跟随对象一起做命令式 `transform`。优先选择跟随，除非性能或复杂度不划算。
- Fix: `codex/phase2-3-drag-handle-overlay` hides selection handles while direct-dragging an unselected object, then restores handles at the committed position on pointerup.
- Verification: Playwright on `http://127.0.0.1:5174/` confirmed `.viewport.suppress-selection-handles` is present and `.resize-handles` has computed `display: none` during the drag, then returns to `display: block` at the moved object.

### TESS-005 — line / arrow 拖动和端点调整失效

- Status: done
- Phase: Phase 2
- Source: `codex/phase2-3-archive`
- Summary: 线和箭头无法拖动，也无法通过端点改变长度。
- Expected: line / arrow 可以像其他对象一样拖动；选中后应显示端点手柄，拖端点改变长度；拖动和端点调整都要作为独立 command 进入 Yjs undo。
- Fix: `codex/phase2-3-line-arrow-fix` accepts SVG elements in object hit/drag paths, adds endpoint handles, and commits endpoint edits through `setLineEndpoint`.
- Verification: `npm run typecheck`, `npm run build`, and Playwright verified whole-arrow dragging, live endpoint preview, committed endpoint resize, and one-step Undo for endpoint resize.

### TESS-002 — inline math 静态渲染丢失

- Status: done
- Phase: Phase 2
- Source: `codex/phase2-3-archive`
- Summary: inline 公式在未选中/选中状态下都不显示，进入编辑模式才显示，退出编辑后再次消失。
- Expected: inline math 在未选中、选中、编辑后退出三种状态都稳定显示。
- Fix: `codex/phase2-3-inline-math-static` normalizes raw `$...$` / `$$...$$` text into math atoms before static HTML generation, keeps math atoms visible in `textContentFromDoc`, and re-hydrates KaTeX after React commits. Follow-up hardening also makes static text math and standalone formula views self-heal after drag/move re-renders.
- Verification: `npm run typecheck`, `npm run build`, and Playwright verified initial, selected, edit-exit, and drag-release static states keep KaTeX hydrated.

### TESS-003 — 独立公式 block double-click 命中不可靠

- Status: done
- Phase: Phase 2
- Source: `codex/phase2-3-archive`
- Summary: 单击公式 block 后再双击不会进入编辑，反而在空白处创建新 text block；之后再双击才进入公式编辑。
- Expected: 公式 block 的 click/double-click 命中应可靠，single-click 后 double-click 不应误判为空白。
- Fix: `codex/phase2-3-formula-dblclick-hit` makes double-click resolution prefer the real DOM object under `elementFromPoint(...).closest('[data-id]')`, with coordinate hit-test kept as a fallback. This avoids stale measured-size misses for content-sized formula/text objects.
- Verification: `npm run typecheck`, `npm run build`, and Playwright verified a lower-edge formula click point selects the formula on single-click, then enters formula edit on double-click without creating a new text object.

### TESS-004 — 图形选中时浏览器文本 selection/clipboard 介入

- Status: done
- Phase: Phase 2
- Source: `codex/phase2-3-archive`
- Summary: 选中图形时，text 也出现浏览器文本选区；复制粘贴只复制文字，不复制图形对象。
- Expected: 对象选中态不应触发浏览器文本 selection；复制/粘贴选中对象应走对象级 clipboard，而不是浏览器默认文字复制。
- Fix: `codex/phase2-3-object-clipboard` disables browser text selection on the non-editing world, restores `user-select: text` only inside active editors, writes selected objects to `application/x-tessera-objects+json` on copy/cut, and pastes cloned objects through a single `addObjects` command.
- Verification: `npm run typecheck`, `npm run build`, and Playwright verified object copy writes the Tessera MIME payload, paste clones selected objects through one `addObjects` command, undo removes the pasted clone in one step, cut removes the selected rect and undo restores it, and drag-selecting across a non-editing text object leaves `window.getSelection().toString()` empty.

### TESS-006 — Cmd/Ctrl+V 粘贴落点不跟随光标

- Status: done
- Phase: Phase 2
- Source: `codex/phase2-3-master-integration`
- Summary: 普通文本/公式粘贴固定在视口中心；对象 clipboard 粘贴固定为源对象 32px 偏移，不符合“在光标位置生成粘贴目标”的预期。
- Expected: Cmd/Ctrl+V 时，文本、公式、对象组都应以最近的画布光标位置为锚点；没有可用光标位置时才 fallback 到视口中心。新建目标的左上角应落在光标位置，避免用户还要二次拖动。
- Fix: `codex/phase2-3-paste-formula-stability` keeps a native pointer tracker for the latest canvas cursor, converts it through the current camera on paste, places new text/formula objects at that world coordinate, selects the pasted object immediately, and translates copied object groups so their AABB top-left lands on the same anchor. The same branch also keys static math hydration by LaTeX/display mode so drag-release re-renders cannot leave empty hydrated spans.
- Verification: `npm run typecheck`, `npm run test`, `npm run build`, and Playwright verified a pasted text object landed at screen `(820, 460)`, was selected immediately, rendered pasted inline math, and a dragged seed text box still had both KaTeX math nodes with non-empty HTML after pointerup.

## Open

No open issues currently tracked here.
