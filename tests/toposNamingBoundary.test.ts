import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';

function read(path: string): string {
  return readFileSync(resolve(process.cwd(), path), 'utf8');
}

function readJson(path: string): unknown {
  return JSON.parse(read(path));
}

function asRecord(value: unknown): Record<string, unknown> {
  assert.equal(typeof value, 'object');
  assert.ok(value !== null);
  assert.equal(Array.isArray(value), false);
  return value as Record<string, unknown>;
}

test('Topos is the user-facing product name while compatibility protocol names are explicit', () => {
  const packageJson = asRecord(readJson('package.json'));
  const packageLock = asRecord(readJson('package-lock.json'));
  const packageLockPackages = asRecord(packageLock.packages);
  const packageLockRoot = asRecord(packageLockPackages['']);
  const tauriConfig = asRecord(readJson('templates/tauri-scaffold/src-tauri/tauri.conf.json'));
  const tauriConfigApp = asRecord(tauriConfig.app);
  const tauriWindows = tauriConfigApp.windows as Array<Record<string, unknown>>;
  const namingDoc = read('TOPOS_NAMING.md');

  assert.equal(packageJson.name, 'topos');
  assert.equal(packageLock.name, 'topos');
  assert.equal(packageLockRoot.name, 'topos');
  assert.ok(read('README.md').startsWith('# Topos'));
  assert.ok(read('index.html').includes('<title>Topos</title>'));
  assert.ok(read('src/model/seed.ts').includes('Topos — drag me'));
  assert.ok(read('src/ui/Toolbar.tsx').includes('Open a Topos document'));
  assert.ok(read('src/platform/nativeDocumentRepository.ts').includes("name: 'Topos Document'"));
  assert.ok(read('src/interaction/objectClipboard.ts').includes('Topos object'));
  assert.ok(read('src/platform/nativeDocumentRepository.ts').includes("TOPOS_FILE_EXTENSION = 'topos'"));
  assert.ok(read('src/model/documentFile.ts').includes("TOPOS_FILE_FORMAT = 'topos.scene'"));
  assert.ok(read('src/interaction/objectClipboard.ts').includes('application/x-topos-objects+json'));
  assert.ok(read('src/platform/tauriNativeFileBridge.ts').includes("TAURI_READ_TEXT_FILE_COMMAND = 'topos_read_text_file'"));
  assert.ok(read('src/platform/tauriNativeFileBridge.ts').includes("TAURI_WRITE_TEXT_FILE_COMMAND = 'topos_write_text_file'"));
  assert.ok(read('BROWSER_SMOKE_MANIFEST.json').includes('Topos object MIME payload'));
  assert.equal(tauriConfig.productName, 'Topos');
  assert.equal(tauriConfig.identifier, 'local.topos.desktop');
  assert.equal(tauriWindows[0]?.title, 'Topos');

  assert.ok(namingDoc.includes('.topos'));
  assert.ok(namingDoc.includes('topos.scene'));
  assert.ok(namingDoc.includes('application/x-topos-objects+json'));
  assert.ok(namingDoc.includes('topos_read_text_file'));
  assert.ok(namingDoc.includes('topos_write_text_file'));
  assert.ok(namingDoc.includes('.tessera'));
  assert.ok(namingDoc.includes('tessera.scene'));
  assert.ok(namingDoc.includes('application/x-tessera-objects+json'));
  assert.ok(namingDoc.includes('tessera_read_text_file'));
  assert.ok(namingDoc.includes('tessera_write_text_file'));
});
