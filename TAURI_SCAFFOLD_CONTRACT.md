# Topos Tauri Scaffold Contract

This is the exact boundary for the first real Tauri shell. It is intentionally
written before adding Tauri dependencies so the scaffold can be reviewed as a
small, auditable change. `TAURI_SCAFFOLD_PLAN.json` is the machine-readable
dry-run version of this contract, and `npm run tauri:scaffold:plan` validates
that the plan, this file, `TAURI_PLAN.md`, and `package.json` stay aligned.
`npm run tauri:readiness` reads planned Tauri package entries, package scripts,
scaffold files, and scaffold file `requiredTokens` from the same plan so the
readiness gate does not maintain a separate scaffold inventory.
`templates/tauri-scaffold/` contains the planned file templates, and
`npm run tauri:scaffold:template` validates that those templates match
`TAURI_SCAFFOLD_PLAN.json` before scaffold approval. The template root must not
contain unplanned files; every file under it must appear in the scaffold plan.
Scaffold file paths in the plan must be safe relative slash paths. Absolute
paths, backslash paths, empty path segments, `.`, and `..` are rejected before
template reads or scaffold writes.
`npm run
tauri:scaffold:materialize` dry-runs the template-to-destination file copy and
planned `package.json` changes so the approved scaffold can be created
deterministically. Actual writes require
`--apply --approval-token APPLY_TAURI_SCAFFOLD` and, when the target is a git
worktree, a clean git status plus a current branch that is exactly
`codex/tauri-scaffold-real-materialization` before any scaffold file or package
change is written.
`--list` is a read-only destination inventory mode and cannot be combined with
`--apply` or `--check-apply-target`.
Dry-run, apply mode, and apply-preflight validate each template file's planned
`requiredTokens` before scaffold writes. Apply mode and apply-preflight also
reject any planned Tauri package or script entry that already exists in
`package.json` before scaffold apply, even when the existing value matches the
plan. Apply mode and apply-preflight also require the plan to remain
approval-required, to name `npm run tauri:approval:gate` as the final approval
gate, to list that gate in `preApprovalGates`, and to keep the first three
post-approval runbook steps as approval-ready, apply-preflight, and the
tokenized scaffold apply command.
`TAURI_SCAFFOLD_APPROVAL.md` is the human review checklist for the same
dependency boundary, and `npm run tauri:scaffold:plan` verifies that it stays
aligned with the planned packages, scaffold files, commands, smoke scope,
non-goals, approval token, and approval packet/decision commands.
`approvalPacketCommand`, `approvalDecisionCommand`,
`approvalDecisionJsonCommand`, and `approvalGateCommand` must resolve to
existing `npm run` package scripts.
Once scaffold files or planned package entries exist, the dry-run also verifies
that they still match the templates and planned package values.
`npm run tauri:approval:status` reports the current next step so the repo cannot
silently cross from pre-scaffold review into real Tauri package/file writes.
It also prints local apply-branch lineage: whether the configured apply branch
exists, its commit, current HEAD, and whether either side contains the other, so
reviewers can see when `codex/tauri-scaffold-real-materialization` is stale
before approving scaffold writes.
It also validates the approval plan shape directly: planned scaffold paths must
be safe relative slash paths, planned scaffold files must declare
`requiredTokens` and `purpose`, planned package/script values must be non-empty
strings, native command entries must be shaped, and the post-approval runbook,
desktop smoke scope, and non-goals must stay present before an approval packet
can be treated as ready. Approval packet/decision commands must also resolve
to existing `npm run` package scripts before the status can pass.
`npm run tauri:approval:packet` is recorded as `approvalPacketCommand` in
`TAURI_SCAFFOLD_PLAN.json`; it prints the reviewer-facing scaffold handoff and
is checked by scaffold plan, approval status, readiness, and package-script
validation. The generated packet must also print this same command so the
reviewer can regenerate the handoff from the plan instead of relying on copied
text.
`npm run tauri:approval:decision` is the final read-only go/no-go check before
granting scaffold approval; it runs approval-ready, apply-preflight, and the
approval packet without writing files. It also snapshots target git status,
`TAURI_SCAFFOLD_PLAN.json`, the approval checklist, `package.json`,
`package-lock.json`, and planned scaffold file existence before and after those
checks, failing if the decision path mutates the target while presenting itself
as read-only. `npm run tauri:approval:decision:json` is recorded as
`approvalDecisionJsonCommand` in `TAURI_SCAFFOLD_PLAN.json`; it runs that same
path and emits only a structured decision summary for automation. Its
`approval` object must carry the approval checklist, packet/decision commands,
approval gate command, apply branch, preflight command, apply command, and
approval token so a caller can hand off the exact post-approval action without
scraping the human packet.
`npm run tauri:approval:gate` is recorded as `approvalGateCommand` in
`TAURI_SCAFFOLD_PLAN.json`; it runs the full promotion gate followed by the
machine-readable JSON decision and the human read-only approval decision, and
is the one-command final check before granting explicit scaffold approval.
`npm run tauri:readiness` validates that `approvalPacketCommand`,
`approvalDecisionCommand`, `approvalDecisionJsonCommand`, and
`approvalGateCommand` exist in the plan, resolve to `npm run` commands, and map
to existing package scripts before the desktop boundary can be promoted.

## Dependency Boundary

Do not add these packages until the scaffold change is explicitly approved:

- `@tauri-apps/api` in `dependencies`
- `@tauri-apps/plugin-dialog` in `dependencies`
- `@tauri-apps/cli` in `devDependencies`

When `src-tauri/` exists, all three packages must exist. The frontend should use
the package API, not `window.__TAURI__`, so imports stay typed and testable.
`package-lock.json` must be updated in the same scaffold slice. Before
`src-tauri/` exists, neither `package.json` nor `package-lock.json` may contain
Tauri package entries.

Reference checks:

- Tauri prerequisites require system dependencies, Rust, and Node for a
  JavaScript frontend:
  `https://v2.tauri.app/start/prerequisites/`
- The dialog plugin is the planned file picker bridge:
  `https://v2.tauri.app/plugin/dialog/`
- Frontend-to-Rust commands should use `invoke` from
  `@tauri-apps/api/core`:
  `https://v2.tauri.app/develop/calling-rust/`

## Frontend Entry

The Tauri frontend entry must be `src/main.tauri.tsx`.

Required shape:

- import app CSS/fonts just like `src/main.tsx`
- import `invoke` from `@tauri-apps/api/core`
- import `open` and `save` from `@tauri-apps/plugin-dialog`
- call `bootstrapToposTauriApp(...)`
- pass adapters through the existing dependency shape:
  `bootstrapToposTauriApp({ deps: { commands: { invoke }, dialogs: { open, save } } })`
- mount through the existing `mountToposApp` boundary, not a second app root

The existing web entry remains `src/main.tsx`; browser dev mode must continue to
use the in-memory repository fallback. Because the Tauri window loads the shared
Vite `index.html` / `devUrl` path, `src/main.tsx` must also use
`@tauri-apps/api/core.isTauri()` as the runtime guard, dynamically load the
Tauri core/dialog adapters, and call `bootstrapToposTauriApp(...)` before React
mounts. If `index.html` ever loads `src/main.tauri.tsx` directly, that explicit
entry must continue to satisfy the same adapter contract.

## Native Commands

The Rust side must expose exactly these command names:

- `topos_read_text_file`
- `topos_write_text_file`
- `tessera_read_text_file`
- `tessera_write_text_file`

The `topos_*` commands are primary. The `tessera_*` commands are legacy aliases
so pre-migration bridge callers and fixtures remain backward compatible.

Command argument names must stay aligned with the current frontend bridge:

- read: `{ path }`
- write: `{ path, contents }`

Both commands must return serializable `Result` values so frontend `invoke`
errors are explicit strings.

## Required Scaffold Files

The first scaffold change must include:

- `src-tauri/Cargo.toml`
- `src-tauri/build.rs`
- `src-tauri/capabilities/default.json`
- `src-tauri/Info.plist`
- `src-tauri/icons/32x32.png`
- `src-tauri/icons/128x128.png`
- `src-tauri/icons/128x128@2x.png`
- `src-tauri/icons/icon.icns`
- `src-tauri/icons/icon.png`
- `src-tauri/tauri.conf.json`
- `src-tauri/src/lib.rs`
- `src-tauri/src/main.rs`
- `src/main.tauri.tsx`

`tauri.conf.json` must keep the existing Vite flow:

- `build.beforeDevCommand`: `npm run dev -- --host 127.0.0.1 --strictPort`
- `build.beforeBuildCommand`: `npm run build`
- `build.devUrl`: Vite dev server on port `5173`
- `build.frontendDist`: `../dist`

`src-tauri/src/lib.rs` must initialize `tauri_plugin_dialog::init()` and must
register both compatibility file commands in one `tauri::generate_handler![...]`
call.

`src-tauri/src/main.rs` must call `topos_lib::run()` so `tauri dev` has a Rust
binary target. `src-tauri/build.rs` must call `tauri_build::build()`.
`src-tauri/capabilities/default.json` must bind the `main` window to
`core:default`, `dialog:allow-open`, and `dialog:allow-save`.
`src-tauri/Info.plist` must set `LSRequiresCarbon` to `false` so the macOS
release `.app` bundle launches through the modern AppKit path.
The `src-tauri/icons/` desktop icon set must include the 1024 source
`icon.png`, 32px/128px PNG outputs, the `128x128@2x.png` high-density PNG, and
`icon.icns` so macOS app bundling can resolve the app icon.

## Required Scripts

Before scaffold approval:

- `npm run issues:gate`
- `npm run foundation:gate`
- `npm run browser:smoke:manifest`
- `npm run browser:smoke:results -- --list-required`
- `npm run browser:smoke:template`
- `npm run browser:smoke:verified`
- `npm run tauri:scaffold:plan`
- `npm run tauri:scaffold:template`
- `npm run tauri:scaffold:materialize`
- `npm run tauri:approval:status`
- `npm run tauri:smoke:manifest`
- `npm run tauri:smoke:required`
- `npm run tauri:smoke:template`
- `npm run tauri:readiness`
- `npm run tauri:gate`
- `npm run tauri:approval:gate`

After scaffold approval, add:

- `tauri:dev`: `tauri dev` for local desktop app development
- `tauri:build`: `tauri build` for production desktop builds
- `tauri:build:app`: `tauri build --bundles app --no-sign` for the first
  reproducible unsigned macOS app-bundle gate
- `tauri:bundle:smoke`: `node scripts/tauri-native-bridge-smoke.mjs --bundle`
  for launching the built `Topos.app` release bundle executable and recording
  the native bridge startup smoke from that bundle path
- `tauri:bundle:check`: `node scripts/tauri-bundle-check.mjs` for validating
  the generated `.app` metadata and executable
- `tauri:bundle:gate`: runs `tauri:bundle:smoke`, then `tauri:build:app` and
  `tauri:bundle:check` so the final checked `.app` is a clean unsigned bundle

The scaffold commit must include the matching `package-lock.json` updates for
`@tauri-apps/api`, `@tauri-apps/plugin-dialog`, and `@tauri-apps/cli`.

Post-approval scaffold runbook:

- `npm run tauri:approval:ready`
- `npm run tauri:scaffold:apply-preflight`
- `npm run tauri:scaffold:materialize -- --apply --approval-token APPLY_TAURI_SCAFFOLD`
- `npm install`
- `npm run tauri:readiness`
- `npm run tauri:gate`
- `npm run tauri:dev`
- `npm run tauri:smoke:template`
- `npm run tauri:smoke:results -- --result <file>`

Run the apply command from `codex/tauri-scaffold-real-materialization`, not from
`master`, a Phase integration branch, this branch-guard branch, or another
shared branch. The `tauri:approval:ready` step checks that exact branch, a clean
worktree, an absent `src-tauri/`, and the pre-scaffold approval boundary without
writing files. The apply-preflight step then checks that branch and
clean-worktree boundary without requiring the approval token.
Before granting approval, `npm run tauri:approval:gate` should pass from the
same branch. It runs `npm run tauri:approval:ready` first, then runs
`npm run tauri:gate`, then runs `npm run tauri:approval:decision:json`, then runs
`npm run tauri:approval:decision` and prints the current approval packet.
The JSON step is part of the final gate so callers can inspect the same
read-only decision as structured data without relying on a separate handoff.

`npm run tauri:gate` remains the promotion gate and must pass before merging
desktop work back into a stable integration branch. It runs the browser smoke
manifest, required scenario, template, and verified-result checks, then the
scaffold plan, template, materialize dry-run, and desktop smoke manifest checks
before typecheck, tests, and build.

## Desktop MVP Smoke

The first scaffold is not complete until these checks pass:

- `npm run tauri:smoke:manifest`
- `npm run tauri:smoke:required`
- `npm run tauri:smoke:template`
- `npm run tauri:smoke:write-template`
- `npm run tauri:smoke:write-observed` writes
  `TAURI_DESKTOP_SMOKE_RESULTS.json` from the observed Tauri runtime and browser
  smoke evidence
- `npm run tauri:smoke:verified`
- `npm run tauri:smoke:results -- --result <file>`
- `npm run tauri:bridge-smoke` records a real Tauri native bridge startup
  read/write roundtrip
- `DocumentSession saveAs/save/open round-trip through NativeDocumentRepository
  in the Tauri runtime`
- `npm run tauri:gate`
- `npm run tauri:bundle:smoke`
- `npm run tauri:bundle:gate`
- `npm run browser:smoke:verified`
- `npm run tauri:dev` launches the desktop shell
- `Topos.app` is generated with `local.topos.desktop` as its bundle identifier
- index.html / src/main.tsx installs the Tauri native bridge before React
  mounts when launched by npm run tauri:dev
- Save As writes a `.topos` file and marks the document clean
- Open validates a `.topos` file before replacing the scene
- Open still accepts a legacy `.tessera` file before replacing the scene
- Open clears undo/redo history from the previous document
- picker cancellation leaves the current dirty document intact
- close/reopen restores object positions, z-order, text, formulas, and shapes
- Phase 1 interaction smokes from `BROWSER_SMOKE_MANIFEST.json` still pass in
  browser mode, with runner output started from `npm run browser:smoke:template`
  and validated by
  `npm run browser:smoke:results -- --result <file>`
- Phase 2 interaction smokes from `BROWSER_SMOKE_MANIFEST.json` still pass in
  browser mode, with runner output started from `npm run browser:smoke:template`
  and validated by
  `npm run browser:smoke:results -- --result <file>`
- Phase 3 interaction polish smokes from `BROWSER_SMOKE_MANIFEST.json` still
  pass in browser mode, with runner output started from
  `npm run browser:smoke:template` and validated by
  `npm run browser:smoke:results -- --result <file>`

Desktop smoke runner output should start from `npm run tauri:smoke:template`
or `npm run tauri:smoke:write-template`. The default result artifact is
`TAURI_DESKTOP_SMOKE_RESULTS.json`, which is validated with
`npm run tauri:smoke:verified`. Arbitrary result files can still be validated
with `npm run tauri:smoke:results -- --result <file>`.
The result runner metadata must match `TAURI_DESKTOP_SMOKE_MANIFEST.json`,
including `manual-tauri-desktop` mode and the
`tauri://localhost launched by npm run tauri:dev` runtime target.
Required assertion: desktop smoke result runner metadata matches
TAURI_DESKTOP_SMOKE_MANIFEST.json, including manual-tauri-desktop mode and the
tauri://localhost launched by npm run tauri:dev runtime target.

## Non-Goals

The first scaffold must not introduce plugin loading, export, auto-updater,
multi-window behavior, sync, or a new document model.
