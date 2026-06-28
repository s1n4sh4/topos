# Topos Naming Boundary

Topos is the product name for user-facing web and desktop surfaces.

## Migrated In This Slice

- `package.json` and the package-lock root package name use `topos`.
- README, seed canvas text, and user-facing toolbar text use `Topos`.
- The planned Tauri desktop shell uses `Topos` for `productName`, window title,
  bundle identifier, and Rust crate metadata.

## Compatibility Names Preserved

These names intentionally stay as-is until a compatibility alias/migration is
implemented:

- `.tessera` document file extension
- `tessera.scene` document file format id
- `application/x-tessera-objects+json` clipboard MIME payload
- `tessera_read_text_file` and `tessera_write_text_file` native command names
- `bootstrapTesseraTauriApp`, `mountTesseraApp`, and other internal TypeScript
  API names already referenced by the Tauri pre-scaffold gates

Changing any preserved name requires a separate slice with backward-compatible
read paths, test fixtures for old and new names, and browser/Tauri smoke
evidence.

## Manual Verification

- Start `npm run dev`.
- Confirm the seeded text starts with `Topos`.
- Hover the Open button and confirm it says `Open a Topos document`.
- Run `npm run tauri:scaffold:template` and confirm the planned
  `tauri.conf.json` product name is `Topos`.
