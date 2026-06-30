# Topos Tauri Plan

This file tracks the concrete path from the current web prototype to a Tauri
desktop app. `PROJECT_PLAN.md` keeps the long-term roadmap; this file keeps the
desktop-specific integration gates.

## Current Ground Rules

- Tauri must not own the scene model. The source of truth remains the plain
  Topos scene graph (`Snapshot` / `Obj`) plus the command layer.
- File I/O must enter through `DocumentRepository`, not through React components
  or command handlers.
- Opening a file replaces the scene and clears undo/redo history. It is not an
  undoable canvas command.
- Saving serializes the current scene with `stringifyToposDocument`; loading
  validates with `parseToposDocument` before mutating the active store.
- Browser IndexedDB persistence is a development convenience. A Tauri document
  must be recoverable from a `.topos` file alone.

## Storage Boundary

This branch adapts the earlier `codex/tauri-storage-prep` storage boundary onto
the clean Phase 2 schema instead of merging that older branch directly.

- `src/model/documentFile.ts`
  - versioned `topos.scene` format, currently version `1`
  - legacy `tessera.scene` read compatibility
  - `Snapshot -> JSON text`
  - `JSON text -> Snapshot`
  - validation for object identity, z-order integrity, object shape, and version
  - Phase 2 object coverage: structured text docs, formulas, rects, ellipses,
    lines, and arrows
- `src/model/documentRepository.ts`
  - `DocumentRepository` interface: `read`, `write`, `create`
  - `DocumentSession`: open/save/saveAs, dirty tracking, undo-history clearing
  - `MemoryDocumentRepository` for tests and future non-filesystem previews
- React runtime wiring
  - `App` owns a `DocumentSession` and subscribes through
    `useDocumentSessionState`
  - toolbar displays the active document name and dirty state
  - the current web app uses `MemoryDocumentRepository` only; real disk writes
    wait for the Tauri-backed repository below
  - `ModelStore.ready` prevents seed/IndexedDB initial load from marking a new
    document dirty before the user edits it
- Native repository bridge
  - `src/platform/nativeDocumentRepository.ts` implements `DocumentRepository`
    against a small `NativeFileBridge`
  - the bridge owns native concerns: read text file, write text file, Save As
    picker, Open picker
  - this layer has no Tauri import yet; tests use a fake bridge to lock the
    path-ref, filter, cancellation, read, and write semantics
- Runtime repository wiring
  - `src/platform/runtimeDocumentRepository.ts` selects the document repository
    at startup
  - browser/dev mode falls back to `MemoryDocumentRepository`
  - native mode is enabled by providing
    `globalThis.__TOPOS_NATIVE_FILE_BRIDGE__`
  - `globalThis.__TESSERA_NATIVE_FILE_BRIDGE__` is still read as a legacy
    compatibility key
  - `App` constructs `DocumentSession` from this runtime factory, so future
    Tauri work should only provide the bridge implementation
- Tauri bridge contract
  - `src/platform/tauriNativeFileBridge.ts` defines the frontend side of the
    native file bridge without importing Tauri packages
  - read/write use stable command names: `topos_read_text_file` and
    `topos_write_text_file`
  - legacy `tessera_read_text_file` and `tessera_write_text_file` command
    fallback remains for compatibility
  - native Open/Save dialogs are injected as adapters and normalized before they
    reach `DocumentRepository`
  - `installTauriNativeFileBridge(...)` installs the bridge on
    `globalThis.__TOPOS_NATIVE_FILE_BRIDGE__` before React mounts
  - Playwright fake-native smoke verified that the installed bridge enables
    Open, loads a `.topos` file, clears undo on open, disables Open while
    dirty, and saves back to the current document path. The checked artifact is
    `TAURI_FAKE_NATIVE_VERIFICATION.md` plus the
    `tauri-fake-native-open-save` scenario in `BROWSER_SMOKE_MANIFEST.json`.
- App bootstrap boundary
  - `src/ui/mountApp.tsx` exports `mountToposApp(...)`
  - shared Vite `index.html` loads `src/main.tsx`; browser mode imports
    CSS/fonts and calls `mountToposApp()`
  - `src/main.tsx` uses `@tauri-apps/api/core.isTauri()` as the Tauri runtime
    guard; in Tauri mode it dynamically imports the core/dialog adapters, then calls
    `bootstrapToposTauriApp(...)` before React mounts so the runtime repository
    starts in native mode
  - `src/main.tauri.tsx` remains an explicit Tauri entry / scaffold contract
    mirror, but the real desktop `devUrl` path must also work through the
    shared Vite entry
- Tauri bootstrap contract
  - `src/platform/tauriBootstrap.ts` exports `bootstrapToposTauriApp(...)`
  - `bootstrapTesseraTauriApp(...)` remains an internal compatibility alias
  - it installs the native file bridge before mounting the React app
  - tests verify that runtime repository selection is already in native mode
    during mount

## Naming Boundary

Topos is the user-visible product name for web and desktop. The primary
document/protocol names are now `.topos`, `topos.scene`,
`application/x-topos-objects+json`, and `topos_read_text_file` /
`topos_write_text_file`. Legacy `.tessera`, `tessera.scene`,
`application/x-tessera-objects+json`, and `tessera_*` command names remain
read/fallback compatibility paths so existing files and pre-migration bridge
fixtures do not break.

## Next Adapter

Add the actual Tauri shell and wire it to the existing frontend bridge contract:

- Readiness before scaffolding:
  - run `npm run issues:gate`
  - run `npm run foundation:gate`
  - run `npm run browser:smoke:manifest`
  - run `npm run browser:smoke:results -- --list-required`
  - run `npm run browser:smoke:template`
  - run `npm run browser:smoke:verified`
  - browser smoke includes the pre-scaffold web fallback: Open stays disabled
    without a native bridge, while Save/dirty still works through the in-memory
    repository
  - browser smoke includes the fake-native bridge path: installing
    `__TOPOS_NATIVE_FILE_BRIDGE__` before mount enables Open/Save As, Open
    clears undo history, current-document Save writes the native path, and
    cancellation preserves the current document
  - run `npm run tauri:scaffold:plan`
  - run `npm run tauri:scaffold:template`
  - run `npm run tauri:scaffold:materialize`
  - run `npm run tauri:approval:status`
  - run `npm run tauri:smoke:manifest`
  - run `npm run tauri:smoke:required`
  - run `npm run tauri:smoke:template`
  - run `npm run tauri:smoke:write-template` to create
    `TAURI_DESKTOP_SMOKE_RESULTS.json` for the observed desktop run
  - run `npm run tauri:smoke:verified` after replacing the pending result file
    with real desktop evidence
  - run `npm run tauri:readiness`
  - run `npm run tauri:gate`
  - run `npm run tauri:approval:decision:json` from
    `codex/tauri-scaffold-real-materialization` for the machine-readable
    approval handoff
  - run `npm run tauri:approval:gate` only from
    `codex/tauri-scaffold-real-materialization` as the final approval gate
    before requesting explicit scaffold approval
  - this checks Node.js, npm, Rust compiler, Cargo, optional rustup, macOS
    Xcode developer tools, frontend bridge files, package scripts,
    `package-lock.json` dependency boundary, and the scaffold contract without
    installing anything
  - after `src-tauri/` exists, the readiness gate also checks the agreed
    frontend entry imports, `bootstrapToposTauriApp({ deps })` adapter shape,
    the shared Vite `index.html -> src/main.tsx` runtime bootstrap path, Rust
    command argument names, shared command registration, and Tauri script
    commands before desktop work can be promoted
  - do not add Tauri packages or `src-tauri/` until the dependency boundary is
    explicitly approved
- Follow `TAURI_SCAFFOLD_CONTRACT.md` for the exact dependency set, frontend
  adapter shape, native command names, `src-tauri/` file list, and desktop smoke
  gates.
- `TAURI_SCAFFOLD_PLAN.json` is the machine-readable dry-run plan for the first
  scaffold; `npm run tauri:scaffold:plan` validates that it stays aligned with
  this document, `TAURI_SCAFFOLD_CONTRACT.md`, and `package.json`. The scaffold
  plan gate also checks that `approvalPacketCommand`,
  `approvalDecisionCommand`, `approvalDecisionJsonCommand`, and
  `approvalGateCommand` resolve to existing `npm run` package scripts.
  `npm run tauri:readiness` also reads its planned Tauri package entries,
  package scripts, scaffold file list, and `requiredTokens` from this same plan,
  so readiness cannot drift into a second hardcoded scaffold inventory.
- `TAURI_SCAFFOLD_APPROVAL.md` is the review packet for the dependency approval
  step; `npm run tauri:scaffold:plan` also verifies that it names the approved
  packages, scaffold files, native commands, pre-approval gates, smoke scope,
  non-goals, and `APPLY_TAURI_SCAFFOLD` apply command.
- `templates/tauri-scaffold/` contains the planned scaffold file templates;
  `npm run tauri:scaffold:template` validates those templates against
  `TAURI_SCAFFOLD_PLAN.json` before they are copied into the real app tree, and
  rejects any template-root file that is not listed in the scaffold plan.
- `npm run tauri:scaffold:materialize` dry-runs that copy plan and the planned
  `package.json` changes; actual writes require
  `--apply --approval-token APPLY_TAURI_SCAFFOLD` and, when the target is a git
  worktree, a clean git status plus the exact current branch
  `codex/tauri-scaffold-real-materialization` before any file is written. Apply
  preflight rejects scaffold file paths that are not safe relative slash paths,
  template files that no longer contain their planned `requiredTokens`, and
  planned Tauri package/script entries that already exist in `package.json`
  before scaffold apply, even when the existing value matches the plan. Once
  scaffold files or planned package entries exist, the dry-run also rejects
  drift from the templates and planned package values. `--list` is a read-only
  destination inventory mode and must not be combined with `--apply` or
  `--check-apply-target`. Apply mode and apply-preflight also reject scaffold
  writes when `approvalRequired`, `approvalGateCommand`, `preApprovalGates`, or
  the first three post-approval runbook steps no longer match the checked
  approval flow.
- `npm run tauri:approval:status` reports whether the current tree is still at
  the pre-scaffold approval boundary or already contains the real scaffold. In
  pre-scaffold mode it rejects planned Tauri packages, planned Tauri scripts,
  lockfile entries, missing approval-checklist coverage, unsafe planned
  scaffold paths, missing scaffold `requiredTokens` / `purpose`, weak
  package/script plan values, weak native command entries, and missing approval
  packet sections. It also rejects approval packet/decision commands that do
  not resolve to existing `npm run` package scripts. It also prints the current next
  step: keep
  `npm run tauri:approval:gate` green, then request explicit approval for
  `TAURI_SCAFFOLD_APPROVAL.md` before applying the scaffold. The regular
  status output also prints apply readiness: preflight command, required apply
  branch, current branch, branch match, clean-worktree state, scaffold
  directory presence, local apply-branch existence/commit, current commit,
  whether the apply branch contains current HEAD, whether current HEAD contains
  the apply branch, and any reason the current target is not apply-ready.
- `npm run tauri:approval:packet` is recorded as `approvalPacketCommand` in
  `TAURI_SCAFFOLD_PLAN.json`. It prints the human scaffold handoff and is
  validated by scaffold plan, approval status, readiness, and package-script
  checks before explicit scaffold approval. The generated packet also prints
  this same command so reviewers can regenerate the exact handoff.
- `npm run tauri:approval:decision` is the final read-only approval go/no-go
  command. Run it from `codex/tauri-scaffold-real-materialization` before
  granting scaffold approval; it runs approval-ready, apply-preflight, and the
  approval packet without adding Tauri packages or `src-tauri/`. It snapshots
  target git status, git branch and HEAD refs, `TAURI_SCAFFOLD_PLAN.json`, the
  approval checklist, `package.json`, `package-lock.json`, and planned scaffold
  file existence before and after those checks, and fails if any substep mutates
  the target while claiming to be read-only.
- `npm run tauri:approval:decision:json` is recorded as
  `approvalDecisionJsonCommand` in `TAURI_SCAFFOLD_PLAN.json`. It runs the same
  read-only decision path but emits a machine-readable go/no-go summary: step
  statuses, read-only guard result, `explicitApprovalStillRequired: true`, and
  `scaffoldApplied: false`. The summary also includes the approval checklist,
  packet/decision commands, apply branch, preflight command, apply command, and
  approval token for automation handoff. Its `applyReadiness` object reports the
  current branch, required branch, worktree-clean state, scaffold directory
  presence, and apply-branch lineage, so automation does not need to scrape
  human-readable approval status output before deciding whether the handoff is
  stale.
- `approvalDecisionJsonCommand` is also listed in `preApprovalGates`, so the
  machine-readable handoff is checked as a required pre-approval gate rather
  than only documented in prose.
- `npm run tauri:approval:gate` is recorded as `approvalGateCommand` in
  `TAURI_SCAFFOLD_PLAN.json`. It is the final one-command approval gate: run it
  from `codex/tauri-scaffold-real-materialization` immediately before explicit
  approval. It runs `npm run tauri:approval:ready` first for a fast exact-branch
  and clean-worktree check, then `npm run tauri:gate`, then
  `npm run tauri:approval:decision:json`, then
  `npm run tauri:approval:decision`, without applying the scaffold.
- `npm run tauri:readiness` checks that `approvalPacketCommand`,
  `approvalDecisionCommand`, `approvalDecisionJsonCommand`, and
  `approvalGateCommand` are present in `TAURI_SCAFFOLD_PLAN.json`, resolve to
  `npm run` commands, and point to existing package scripts, so the human
  approval packet entry cannot drift out of the top-level readiness path.
- After explicit scaffold approval, the checked runbook is:
  `npm run tauri:approval:ready`, `npm run tauri:scaffold:apply-preflight`,
  `npm run tauri:scaffold:materialize -- --apply --approval-token APPLY_TAURI_SCAFFOLD`,
  `npm install`, `npm run tauri:readiness`, `npm run tauri:gate`,
  `npm run tauri:dev`, `npm run tauri:smoke:template`, and
  `npm run tauri:smoke:results -- --result <file>`, all from
  `codex/tauri-scaffold-real-materialization`. The approval-ready step checks
  the exact apply branch, clean worktree, absent `src-tauri/`, and pre-scaffold
  approval boundary without writing files; the preflight step checks the target
  branch, clean worktree, final approval gate coverage, and tokenized apply
  runbook before the approval-token apply command.
- `npm run tauri:gate` is the promotion gate. It runs the issue registry gate,
  browser smoke manifest, required scenario, template, and verified-result
  checks, then scaffold approval status, scaffold plan, template, materialize
  dry-run, and desktop smoke manifest checks. Once the real scaffold exists it
  also runs `npm run tauri:rust:test` before typecheck, tests, and build, so the
  Rust native file command boundary stays checked from one entry point before
  and after the real scaffold exists.
- `TAURI_DESKTOP_SMOKE_MANIFEST.json` tracks the desktop smoke scope. The
  manifest can be checked with `npm run tauri:smoke:manifest`; required
  scenarios can be listed with `npm run tauri:smoke:required`; pending runner
  output starts from `npm run tauri:smoke:template`. The fixed handoff file can
  be created with `npm run tauri:smoke:write-template`, then validated after
  observed evidence is recorded with `npm run tauri:smoke:verified`. Arbitrary
  result files can still be validated with
  `npm run tauri:smoke:results -- --result <file>`. Desktop smoke results must
  keep runner metadata aligned with the manifest, including the
  `tauri://localhost launched by npm run tauri:dev` runtime target and
  `manual-tauri-desktop` runner mode.
  Required assertion: desktop smoke result runner metadata matches
  TAURI_DESKTOP_SMOKE_MANIFEST.json, including manual-tauri-desktop mode and the
  tauri://localhost launched by npm run tauri:dev runtime target.
- Add `src-tauri/` and the Tauri frontend packages.
- Update `package-lock.json` in the same scaffold slice; `npm run
  tauri:readiness` rejects Tauri lockfile entries before scaffold approval and
  rejects a scaffold whose lockfile is missing the required Tauri packages.
- Implement Rust commands named `topos_read_text_file` and
  `topos_write_text_file`, plus `tessera_read_text_file` /
  `tessera_write_text_file` legacy aliases.
- Create the real frontend entry that imports CSS/fonts and passes Tauri
  `invoke`, Save dialog, and Open dialog adapters into
  `bootstrapToposTauriApp(...)`.

## Desktop MVP Gates

- `npm run tauri:smoke:manifest` passes.
- `npm run tauri:smoke:required` lists every required desktop smoke scenario.
- `npm run tauri:smoke:template` emits a pending desktop smoke result template.
- `npm run tauri:smoke:write-template` writes
  `TAURI_DESKTOP_SMOKE_RESULTS.json` for the observed desktop run.
- `npm run tauri:smoke:write-observed` writes
  `TAURI_DESKTOP_SMOKE_RESULTS.json` from the observed Tauri runtime and
  browser smoke evidence.
- `npm run tauri:smoke:verified` validates `TAURI_DESKTOP_SMOKE_RESULTS.json`
  after real desktop evidence is recorded.
- `npm run tauri:smoke:results -- --result <file>` validates desktop smoke
  runner output.
- `npm run tauri:bridge-smoke` records a real Tauri native bridge startup
  read/write roundtrip.
- `DocumentSession.saveAs`, `DocumentSession.save`, and `DocumentSession.open`
  round-trip through `NativeDocumentRepository` in the Tauri runtime.
- `npm run tauri:gate` passes before and after the scaffold exists.
- `npm run tauri:rust:test` passes once `src-tauri/` exists.
- `npm run tauri:build:app` builds an unsigned macOS `.app` bundle without
  forcing the DMG path.
- `npm run tauri:bundle:smoke` launches the built `Topos.app` release bundle
  executable and records the native bridge startup smoke from that bundle path.
- `npm run tauri:bundle:check` validates the generated `Topos.app` bundle,
  including `Info.plist`, executable presence, product name, and bundle
  identifier.
- `src-tauri/Info.plist` sets `LSRequiresCarbon` to `false` so the generated
  macOS `.app` uses the modern AppKit launch path.
- `npm run tauri:bundle:gate` runs the release bundle startup smoke, then
  rebuilds and validates the unsigned app bundle for the desktop delivery
  slice.
- `src-tauri/tauri.conf.json` uses `local.topos.desktop` as the bundle
  identifier so macOS metadata does not conflict with the `.app` bundle
  extension.
- Topos.app generated Info.plist sets LSRequiresCarbon to false so macOS
  launches through the modern AppKit path.
- Full DMG packaging, signing, and notarization remain later distribution
  slices; they should not block the first reproducible `.app` desktop MVP gate.
- index.html / src/main.tsx installs the Tauri native bridge before React
  mounts when launched by npm run tauri:dev.
- New document starts as untitled and dirty only after a model mutation.
- The toolbar's dirty indicator follows `DocumentSession`, not ad hoc UI state.
- Save As writes a `.topos` file and marks the session clean.
- Open still accepts legacy `.tessera` files.
- Open validates the file before replacing the scene.
- Open clears undo/redo history from the previous document.
- Close/reopen restores the same objects and z-order from the file.
- Native picker cancellation leaves the current dirty document intact.
- The web fallback keeps Open disabled because no native file picker exists.
- Tauri mode enables Open and Save As through the installed native bridge.
- Tauri bootstrap installs the bridge before `App` constructs
  `DocumentSession`.
- `npm run tauri:bridge-smoke` launches `npm run tauri:dev` with a temporary
  startup diagnostic path. The Tauri runtime writes and reads a `.topos`
  fixture through the installed native bridge, then routes the same fixture
  through `DocumentSession.saveAs`, `DocumentSession.save`, and
  `DocumentSession.open` using `NativeDocumentRepository`. It writes a result
  JSON after the round-trip. This proves the real desktop entry,
  `@tauri-apps/api/core.isTauri()`, bootstrap, document repository bridge, and
  Tauri read/write command adapter chain; it does not replace the manual OS
  picker checks for Save As, Open, and cancellation.
- Phase 1 interaction tests still pass: zoom anchor, click/shift/marquee
  selection, multi-object drag, command undo granularity. The required browser
  smoke scope is tracked in `BROWSER_SMOKE_MANIFEST.json`; runner output should
  start from `npm run browser:smoke:template` and be validated with
  `npm run browser:smoke:results -- --result <file>`.
- Phase 2 interaction smoke still passes before desktop file work is promoted:
  line/arrow body drag, endpoint drag, inline math static render, formula edit,
  and object clipboard copy/paste. The required browser smoke scope is tracked
  in `BROWSER_SMOKE_MANIFEST.json`; runner output should start from
  `npm run browser:smoke:template` and be validated with
  `npm run browser:smoke:results -- --result <file>`.
- Phase 3 interaction polish smoke still passes before desktop file work is
  promoted: rect/ellipse resize handle admission, fresh-drag handle hiding,
  selected body-drag handle follow, SE resize, and Undo. The required browser
  smoke scope is tracked in `BROWSER_SMOKE_MANIFEST.json`; runner output should
  start from `npm run browser:smoke:template` and be validated with
  `npm run browser:smoke:results -- --result <file>`.
- The browser smoke runner output starts from `npm run browser:smoke:template`
  and is validated with `npm run browser:smoke:results -- --result <file>`.
