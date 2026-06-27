# Tessera Tauri Plan

This file tracks the concrete path from the current web prototype to a Tauri
desktop app. `PROJECT_PLAN.md` keeps the long-term roadmap; this file keeps the
desktop-specific integration gates.

## Current Ground Rules

- Tauri must not own the scene model. The source of truth remains the plain
  Tessera scene graph (`Snapshot` / `Obj`) plus the command layer.
- File I/O must enter through `DocumentRepository`, not through React components
  or command handlers.
- Opening a file replaces the scene and clears undo/redo history. It is not an
  undoable canvas command.
- Saving serializes the current scene with `stringifyTesseraDocument`; loading
  validates with `parseTesseraDocument` before mutating the active store.
- Browser IndexedDB persistence is a development convenience. A Tauri document
  must be recoverable from a `.tessera` file alone.

## Storage Boundary

This branch adapts the earlier `codex/tauri-storage-prep` storage boundary onto
the clean Phase 2 schema instead of merging that older branch directly.

- `src/model/documentFile.ts`
  - versioned `tessera.scene` format, currently version `1`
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
    `globalThis.__TESSERA_NATIVE_FILE_BRIDGE__`
  - `App` constructs `DocumentSession` from this runtime factory, so future
    Tauri work should only provide the bridge implementation

## Next Adapter

Add a Tauri-backed `NativeFileBridge` implementation:

- `readTextFile(path)` calls Tauri/Rust file read for the selected path.
- `writeTextFile(path, contents)` writes atomically to the selected path.
- `pickSaveFile(options)` opens the native Save As dialog and returns a path or
  `null` when canceled.
- `pickOpenFile(options)` opens the native Open dialog and returns a path or
  `null` when canceled.
- `NativeDocumentRepository` then returns a stable `DocumentRef` whose `id` is
  the canonical path and whose `name` is the display filename.
- The Tauri bootstrap should install the bridge before React mounts:
  `globalThis.__TESSERA_NATIVE_FILE_BRIDGE__ = bridge`.

## Desktop MVP Gates

- New document starts as untitled and dirty only after a model mutation.
- The toolbar's dirty indicator follows `DocumentSession`, not ad hoc UI state.
- Save As writes a `.tessera` file and marks the session clean.
- Open validates the file before replacing the scene.
- Open clears undo/redo history from the previous document.
- Close/reopen restores the same objects and z-order from the file.
- Native picker cancellation leaves the current dirty document intact.
- The web fallback keeps Open disabled because no native file picker exists.
- Phase 1 interaction tests still pass: zoom anchor, click/shift/marquee
  selection, multi-object drag, command undo granularity.
- Phase 2 interaction smoke still passes before desktop file work is promoted:
  line/arrow body drag, endpoint drag, inline math static render, formula edit,
  and object clipboard copy/paste.
