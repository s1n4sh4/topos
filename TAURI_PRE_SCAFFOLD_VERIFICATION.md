# Tauri Pre-Scaffold Verification

This file records browser-level evidence for Tauri-adjacent behavior that must
stay true before the real desktop scaffold is approved.

## Branch

- Branch: `codex/tauri-web-fallback-smoke`
- Date: 2026-06-28
- Runtime: Vite dev server at `http://127.0.0.1:5174/`

## Web Fallback Save And Open Disabled

- Tool: Playwright CLI.
- Scenario: clear IndexedDB, reload the web app without installing a native
  bridge, create one rectangle through the toolbar, then save through the
  in-memory repository.
- Before mutation:
  - document title: `Untitled.tessera`
  - Open button disabled in web fallback: `true`
  - Save button disabled before mutation: `true`
  - object count: `4`
- After `+ Rect`:
  - Dirty title after create: `true`
  - Open button disabled while dirty in web fallback: `true`
  - Save button enabled after create: `true`
  - object count: `5`
- After `Save`:
  - Open button disabled after save in web fallback: `true`
  - Save cleared dirty title: `true`
  - Save button disabled after save: `true`
  - object count stayed `5`

Conclusion: before the Tauri native bridge is installed, the browser fallback
keeps Open disabled because there is no native file picker, while Save still
clears document dirtiness through the current in-memory document repository.
