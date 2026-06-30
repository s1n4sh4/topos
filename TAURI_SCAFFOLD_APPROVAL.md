# Topos Tauri Scaffold Approval Checklist

This file is the review packet for the first real Tauri scaffold. It is not
approval by itself; it records the exact boundary that must be explicitly
approved before adding Tauri packages or `src-tauri/`.

Run `npm run tauri:approval:packet`, recorded as `approvalPacketCommand` in
`TAURI_SCAFFOLD_PLAN.json`, to print the current approval boundary, planned
package changes, scaffold files, native commands, pre-approval gates, current
apply-readiness state, post-approval runbook, desktop smoke scope, and
non-goals from the checked machine-readable plan. The packet includes this
same command so the reviewer can regenerate the handoff before approval.
Run `npm run tauri:approval:decision` before granting approval. It is read-only:
it runs the exact-branch approval-ready check, the apply preflight, and then
prints the approval packet without adding Tauri packages or `src-tauri/`. It
also confirms target `git status`, git branch and HEAD refs,
`TAURI_SCAFFOLD_PLAN.json`, this approval checklist, `package.json`,
`package-lock.json`, and planned scaffold file existence stay unchanged before
and after those checks.
Run `npm run tauri:approval:gate` as the final one-command approval gate from
`codex/tauri-scaffold-real-materialization`; it runs `npm run tauri:gate`,
then `npm run tauri:approval:decision:json`, then
`npm run tauri:approval:decision`, so the promotion gate, machine-readable
handoff, and human approval decision are checked together immediately before
explicit approval.
For automation or handoff notes, `npm run tauri:approval:decision:json` is
recorded as `approvalDecisionJsonCommand` in `TAURI_SCAFFOLD_PLAN.json`. It runs
the same read-only checks and emits a concise JSON summary with step status,
read-only guard status, `explicitApprovalStillRequired: true`, and
`scaffoldApplied: false`. Its `approval` object includes the approval checklist,
packet/decision commands, approval gate command, apply branch, preflight command,
apply command, and approval token, so automation can hand off the exact
post-approval command without scraping packet text. Its `applyReadiness` object
also includes the current branch, required branch, worktree-clean state,
`src-tauri/` presence, and apply-branch lineage so stale handoffs are visible in
the JSON output.

## Approval Scope

Approving this scaffold means approving only the following package changes:

- `dependencies.@tauri-apps/api`: `2`
- `dependencies.@tauri-apps/plugin-dialog`: `2`
- `devDependencies.@tauri-apps/cli`: `2`
- `scripts.tauri:dev`: `tauri dev`
- `scripts.tauri:build`: `tauri build`

Approving this scaffold means approving only these new app files:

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

The native command boundary stays fixed:

- `topos_read_text_file` with `{ path }` returning `Result<String, String>`
- `topos_write_text_file` with `{ path, contents }` returning
  `Result<(), String>`
- `tessera_read_text_file` with `{ path }` returning `Result<String, String>`
  as a legacy alias
- `tessera_write_text_file` with `{ path, contents }` returning
  `Result<(), String>` as a legacy alias

The primary command names follow the `Topos` product name. The `tessera_*`
aliases are compatibility protocol names for existing bridge callers.

## Pre-Approval Gates

Run these before applying the scaffold:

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
- `npm run tauri:approval:decision:json`
- `npm run tauri:approval:gate`

The dry-run must report no existing `src-tauri/` destination files and no
premature Tauri package entries before approval.
The scaffold plan, template check, and materialize command must reject unsafe
scaffold file paths, including absolute paths, backslash paths, `.`, and `..`.
The template check must reject unplanned files under `templates/tauri-scaffold/`
so only plan-listed files can become scaffold sources.
The materialize dry-run and apply-preflight must reject scaffold templates that
no longer contain their planned `requiredTokens`.
The optional `--list` inventory mode is read-only and must not be combined with
`--apply` or `--check-apply-target`.
`npm run tauri:approval:status` must report `next stage: approval-boundary`,
`gate command: npm run tauri:approval:gate`, and `explicit approval required:
yes` before any scaffold apply command is run. It must also print the required
apply branch, current branch, branch-match result, clean-worktree state,
scaffold-directory presence, local apply-branch existence/commit, current
commit, apply-branch containment relative to current HEAD, and apply-readiness
note so a non-apply or stale apply branch cannot be mistaken for a scaffold
write target.
`npm run tauri:approval:gate` must pass from
`codex/tauri-scaffold-real-materialization` before approval is granted. It must
run `npm run tauri:approval:ready` first, then `npm run tauri:gate`, then
`npm run tauri:approval:decision:json`, then
`npm run tauri:approval:decision`.
`npm run tauri:approval:decision` must pass from
`codex/tauri-scaffold-real-materialization` before approval is granted, and its
read-only guard must report unchanged `git status`, git branch and HEAD refs,
`TAURI_SCAFFOLD_PLAN.json`, approval checklist, `package.json`,
`package-lock.json`, and planned scaffold file existence.
`npm run tauri:approval:decision:json` must report the same decision as JSON
without printing the full approval packet log, including the same approval
checklist, command, branch, token handoff fields, and live apply-readiness
state.

## Apply Command

After explicit approval, the scaffold should be created with:

```sh
npm run tauri:scaffold:materialize -- --apply --approval-token APPLY_TAURI_SCAFFOLD
```

Run that apply command only from `codex/tauri-scaffold-real-materialization`;
the materialize script rejects `master`, Phase integration branches, detached
HEAD, this branch-guard branch, and other shared branches.
Use `npm run tauri:approval:ready` first to verify the exact apply branch,
clean worktree, absent `src-tauri/`, and pre-scaffold approval boundary without
writing files.
Then use `npm run tauri:scaffold:apply-preflight` to check that branch and
clean-worktree boundary without writing files or requiring the approval token.
Apply-preflight and apply both also reject the command if
`TAURI_SCAFFOLD_PLAN.json` no longer keeps `approvalRequired` true, names
`npm run tauri:approval:gate` as the approval gate, lists that gate in
`preApprovalGates`, and starts the post-approval runbook with approval-ready,
apply-preflight, and the tokenized scaffold apply command.

Then run `npm install` so `package-lock.json` records the approved
`@tauri-apps/api`, `@tauri-apps/plugin-dialog`, and `@tauri-apps/cli` entries in
the same scaffold slice.

Stop instead of continuing if materialize reports a dirty target git worktree,
an unsafe scaffold path, an existing destination file, package conflict,
missing template token, template drift, package drift, premature planned Tauri
package/script entry, or any unplanned dependency.

## Post-Approval Runbook

After explicit scaffold approval, run these in order:

- `npm run tauri:approval:ready`
- `npm run tauri:scaffold:apply-preflight`
- `npm run tauri:scaffold:materialize -- --apply --approval-token APPLY_TAURI_SCAFFOLD`
- `npm install`
- `npm run tauri:readiness`
- `npm run tauri:gate`
- `npm run tauri:dev`
- `npm run tauri:smoke:template`
- `npm run tauri:smoke:results -- --result <file>`

## Desktop Smoke

The first scaffold slice is not promotable until this scope is checked:

- `npm run tauri:smoke:manifest`
- `npm run tauri:smoke:required`
- `npm run tauri:smoke:template`
- `npm run tauri:smoke:write-template`
- `npm run tauri:smoke:write-observed writes TAURI_DESKTOP_SMOKE_RESULTS.json from the observed Tauri runtime and browser smoke evidence`
- `npm run tauri:smoke:verified`
- `npm run tauri:smoke:results -- --result <file>`
- `npm run tauri:bridge-smoke records a real Tauri native bridge startup read/write roundtrip`
- `DocumentSession saveAs/save/open round-trip through NativeDocumentRepository in the Tauri runtime`
- `npm run tauri:gate`
- `npm run tauri:bundle:smoke`
- `npm run tauri:bundle:gate`
- `npm run browser:smoke:verified`
- `npm run tauri:dev launches the desktop shell`
- `Topos.app is generated with local.topos.desktop as its bundle identifier`
- `Topos.app generated Info.plist sets LSRequiresCarbon to false so macOS launches through the modern AppKit path`
- `Topos.app release bundle executable records the native bridge startup smoke`
- `index.html` / `src/main.tsx` installs the Tauri native bridge before React
  mounts when launched by `npm run tauri:dev`
- index.html / src/main.tsx installs the Tauri native bridge before React mounts when launched by npm run tauri:dev
- `Save As writes a .topos file and marks the document clean`
- `Open validates a .topos file before replacing the scene`
- `Open still accepts a legacy .tessera file before replacing the scene`
- `Open clears undo/redo history from the previous document`
- `picker cancellation leaves the current dirty document intact`
- `close/reopen restores object positions, z-order, text, formulas, and shapes`
- `Phase 1 browser smokes from BROWSER_SMOKE_MANIFEST.json still pass`
- `Phase 2 browser smokes from BROWSER_SMOKE_MANIFEST.json still pass`
- `Phase 3 browser smokes from BROWSER_SMOKE_MANIFEST.json still pass`
- browser smoke runner output starts from `npm run browser:smoke:template` and is validated with `npm run browser:smoke:results -- --result <file>`
- desktop smoke result runner metadata matches TAURI_DESKTOP_SMOKE_MANIFEST.json, including manual-tauri-desktop mode and the tauri://localhost launched by npm run tauri:dev runtime target

## Non-Goals

Do not add these in the first scaffold slice:

- `plugin loading`
- `export`
- `auto-updater`
- `multi-window behavior`
- `sync`
- `new document model`
