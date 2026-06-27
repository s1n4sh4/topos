# Tessera Tauri Scaffold Contract

This contract is the implementation target for the first real Tauri shell
slice. It intentionally does not add dependencies or scaffold files yet; those
changes require explicit approval under `AGENTS.md`.

## Dependency Boundary

When approved, the dependency slice should add exactly the Tauri packages needed
for this contract:

- Runtime dependencies:
  - `@tauri-apps/api`
  - `@tauri-apps/plugin-dialog`
- Development dependency:
  - `@tauri-apps/cli`
- Rust side:
  - Tauri v2 app crate generated under `src-tauri/`
  - dialog plugin crate registered in the Tauri builder

Official references checked for this contract:

- Prerequisites: `https://v2.tauri.app/start/prerequisites/`
- Dialog plugin: `https://v2.tauri.app/plugin/dialog/`
- Calling Rust from frontend: `https://v2.tauri.app/develop/calling-rust/`

## Frontend Entry Contract

Keep one web-safe app entry. Do not fork the React app into a separate desktop
UI.

Target shape after approval:

- Keep `src/ui/mountApp.tsx` as the shared React mount point.
- Keep `src/platform/tauriBootstrap.ts` as the native bootstrap boundary.
- Add `src/platform/tauriRuntimeAdapter.ts`, a small Tauri runtime adapter that
  imports:
  - `invoke` from `@tauri-apps/api/core`
  - `open` and `save` from `@tauri-apps/plugin-dialog`
- The adapter passes these dependencies into `bootstrapTesseraTauriApp(...)`.
- The ordinary web path must still call `mountTesseraApp()` without installing a
  native bridge.

Preferred entry strategy:

- `src/main.tsx` remains the single Vite entry.
- It imports CSS/fonts once.
- It detects the Tauri runtime and dynamically imports the Tauri adapter only in
  that runtime.
- Browser/dev mode must not try to load or call native dialog APIs.

## Native Command Contract

Rust must expose exactly these command names because the TypeScript bridge and
tests already lock them:

- `tessera_read_text_file`
  - args: `{ path: string }`
  - returns: UTF-8 file contents as `string`
- `tessera_write_text_file`
  - args: `{ path: string, contents: string }`
  - returns: `void`

Rules:

- Commands are file transport only. They do not parse Tessera documents.
- Parsing and validation stay in `src/model/documentFile.ts`.
- Open is not undoable. It must still flow through `DocumentSession.open(...)`.
- Save/Save As must still flow through `DocumentSession.save(...)` and
  `DocumentSession.saveAs(...)`.

## `src-tauri/` Contract

Expected files after approval:

- `src-tauri/Cargo.toml`
- `src-tauri/tauri.conf.json`
- `src-tauri/src/main.rs`
- `src-tauri/src/lib.rs`
- `src/platform/tauriRuntimeAdapter.ts`

Expected Tauri config behavior:

- dev URL points to the Vite dev server.
- build output points to `../dist`.
- before-dev command runs the existing Vite dev script.
- before-build command runs the existing web build script.
- app identifier is stable and local to Tessera.

Expected Rust behavior:

- register both file commands in the Tauri invoke handler.
- register the dialog plugin.
- read/write files with Rust stdlib text I/O.
- return string errors that are safe to surface in the existing UI error slot.

## Desktop MVP Smoke

The first real Tauri shell slice is not done until all of this passes:

- `npm run tauri:preflight`
- `npm run tauri:audit`
- `npm run typecheck`
- `npm run test`
- `npm run build`
- Tauri dev app launches.
- Tauri mode enables Open and Save/Save As through the native bridge.
- Save As writes a `.tessera` file and marks the document clean.
- Open validates a `.tessera` file before replacing the scene.
- Open clears undo history from the previous document.
- native picker cancellation leaves the current dirty document intact.
- close/reopen from the saved file restores object ids, object geometry, object
  content, and z-order.
- the Phase 1 and Phase 2 browser smoke gates recorded in
  `PHASE1_VERIFICATION.md` and `PHASE2_VERIFICATION.md` still pass.

## Non-goals For First Shell Slice

- No plugin marketplace.
- No vault index or cross-note search.
- No export system.
- No CSP/embed sandbox work.
- No auto-updater.
- No raw HTML document storage.
