# Topos Fake Native Bridge Browser Verification

- Date: 2026-06-28
- Branch: `codex/tauri-fake-native-browser-smoke`
- Runtime: Vite dev server at `http://127.0.0.1:5173/`
- State reset: Chrome IndexedDB cleared for `http://127.0.0.1:5173`
- Setup: Playwright injected an in-memory `__TOPOS_NATIVE_FILE_BRIDGE__`
  before app mount, with fake `.topos` files and fake Save/Open pickers.

## Fake Native Open And Save

Observed through toolbar commands in the browser:

- Initial native-mode state:
  - Open button enabled with fake native bridge: `true`
  - Save button disabled initially: `true`
  - Initial object count was `4`
- After Insert -> Rectangle on an untitled document:
  - Dirty title after native mutation: `true`
  - Open button disabled while dirty: `true`
  - Save button enabled while dirty: `true`
- After Save on the untitled document:
  - Save As default name was `Untitled.topos`
  - Save As wrote `/tmp/native-save.topos`
  - Save As stored format `topos.scene`
  - Save As stored object count `5`
  - Save As cleared dirty title: `true`
- After Open:
  - Open loaded `native-open.topos`
  - Open read path `/tmp/native-open.topos`
  - Open loaded object count `2`
  - Open loaded text `Native opened text`
  - Undo disabled after open: `true`
- After mutating the opened document and pressing Save:
  - Open button disabled while opened document was dirty: `true`
  - Save wrote current native path `/tmp/native-open.topos`
  - Saved current native object count `3`
  - Save did not request another save path after open: `true`
- After an Open picker cancellation:
  - Open cancel kept current document: `true`
  - Open cancel did not read another file: `true`

Conclusion: before the real Tauri scaffold exists, the frontend native bridge
path can already be exercised in a browser by installing
`__TOPOS_NATIVE_FILE_BRIDGE__` before React mounts. The smoke proves native mode
enables Open, Save As writes `.topos`, Open validates and replaces the scene,
Open clears undo history, current-document Save writes the existing native path,
dirty state disables Open, and picker cancellation leaves the active document
unchanged.
