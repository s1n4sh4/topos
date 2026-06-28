# Topos Naming Boundary

Topos is the product name for user-facing web and desktop surfaces.

## Migrated In This Slice

- `package.json` and the package-lock root package name use `topos`.
- README, seed canvas text, and user-facing toolbar text use `Topos`.
- The planned Tauri desktop shell uses `Topos` for `productName`, window title,
  bundle identifier, and Rust crate metadata.
- New saved documents default to `.topos` and serialize as `topos.scene`.
- Object clipboard copy writes `application/x-topos-objects+json`.
- The planned Tauri bridge calls `topos_read_text_file` and
  `topos_write_text_file`.

## Legacy Compatibility

These old names stay available as compatibility read/fallback paths:

- `.tessera` document file extension
- `tessera.scene` document file format id
- `application/x-tessera-objects+json` clipboard MIME payload
- `tessera_read_text_file` and `tessera_write_text_file` native command names
- `bootstrapTesseraTauriApp`, `mountTesseraApp`, `getTesseraRoot`, and
  `__TESSERA_NATIVE_FILE_BRIDGE__` internal aliases

The first four legacy protocol names must not be removed without a separate
backward-compatible migration and explicit smoke coverage for old files,
clipboard payloads, and bridge callers.

## Manual Verification

- Start `npm run dev`.
- Confirm the seeded text starts with `Topos`.
- Hover the Open button and confirm it says `Open a Topos document`.
- Run `npm run tauri:scaffold:template` and confirm the planned
  `tauri.conf.json` product name is `Topos`.
- Save As defaults to a `.topos` file, while opening an existing `.tessera`
  file remains valid.
