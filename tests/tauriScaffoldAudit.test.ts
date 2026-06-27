import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';

const scriptPath = join(process.cwd(), 'scripts/tauri-scaffold-audit.mjs');

test('Tauri scaffold audit passes before src-tauri is created', () => {
  const root = createFixture();

  const result = runAudit(root);

  assert.equal(result.status, 0);
  assert.match(result.stdout, /src-tauri not present yet/);
  assert.doesNotMatch(result.stdout, /missing:/);
});

test('Tauri scaffold audit fails when scaffold exists but contract pieces are missing', () => {
  const root = createFixture();
  mkdirSync(join(root, 'src-tauri'));

  const result = runAudit(root);

  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /missing: \[dependency\] @tauri-apps\/api is in dependencies/);
  assert.match(result.stdout, /missing: \[scaffold file\] src-tauri\/Cargo.toml exists/);
  assert.match(result.stdout, /missing: \[frontend adapter\] tauriRuntimeAdapter\.ts contains bootstrapTesseraTauriApp/);
});

test('Tauri scaffold audit passes when dependency, config, Rust, and adapter contracts are present', () => {
  const root = createFixture({
    packageJson: {
      scripts: {
        'tauri:preflight': 'node scripts/tauri-preflight.mjs',
        'tauri:audit': 'node scripts/tauri-scaffold-audit.mjs',
      },
      dependencies: {
        '@tauri-apps/api': '^2.0.0',
        '@tauri-apps/plugin-dialog': '^2.0.0',
      },
      devDependencies: {
        '@tauri-apps/cli': '^2.0.0',
      },
    },
  });
  writeFixtureFile(root, 'src-tauri/Cargo.toml', '[package]\nname = "tessera"\n');
  writeFixtureFile(root, 'src-tauri/tauri.conf.json', JSON.stringify({
    build: {
      devUrl: 'http://localhost:5173',
      frontendDist: '../dist',
      beforeDevCommand: 'npm run dev',
      beforeBuildCommand: 'npm run build',
    },
  }));
  writeFixtureFile(root, 'src-tauri/src/main.rs', 'fn main() {}\n');
  writeFixtureFile(
    root,
    'src-tauri/src/lib.rs',
    [
      '#[tauri::command]',
      'fn tessera_read_text_file() {}',
      '#[tauri::command]',
      'fn tessera_write_text_file() {}',
      'tauri::generate_handler![tessera_read_text_file, tessera_write_text_file];',
      'tauri_plugin_dialog::init();',
    ].join('\n'),
  );
  writeFixtureFile(
    root,
    'src/platform/tauriRuntimeAdapter.ts',
    [
      "import { invoke } from '@tauri-apps/api/core';",
      "import { open, save } from '@tauri-apps/plugin-dialog';",
      "import { bootstrapTesseraTauriApp } from './tauriBootstrap';",
      'bootstrapTesseraTauriApp({ deps: { commands: { invoke }, dialogs: { open, save } } });',
    ].join('\n'),
  );

  const result = runAudit(root);

  assert.equal(result.status, 0, result.stdout);
  assert.match(result.stdout, /ok: \[dependency\] @tauri-apps\/api is in dependencies/);
  assert.match(result.stdout, /ok: \[rust contract\] Rust source contains tessera_read_text_file/);
  assert.doesNotMatch(result.stdout, /missing:/);
});

function createFixture(options?: { packageJson?: unknown }): string {
  const root = mkdtempSync(join(tmpdir(), 'tessera-tauri-audit-'));
  const packageJson = options?.packageJson ?? {
    scripts: {
      'tauri:preflight': 'node scripts/tauri-preflight.mjs',
      'tauri:audit': 'node scripts/tauri-scaffold-audit.mjs',
    },
  };

  writeFixtureFile(root, 'package.json', JSON.stringify(packageJson));
  for (const file of [
    'TAURI_PLAN.md',
    'TAURI_SCAFFOLD_CONTRACT.md',
    'scripts/tauri-preflight.mjs',
    'src/platform/tauriBootstrap.ts',
    'src/platform/tauriNativeFileBridge.ts',
    'src/ui/mountApp.tsx',
  ]) {
    writeFixtureFile(root, file, `${file}\n`);
  }
  return root;
}

function writeFixtureFile(root: string, path: string, contents: string): void {
  const fullPath = join(root, path);
  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, contents);
}

function runAudit(cwd: string): { status: number | null; stdout: string } {
  const result = spawnSync(process.execPath, [scriptPath], {
    cwd,
    encoding: 'utf8',
  });
  return {
    status: result.status,
    stdout: `${result.stdout}${result.stderr}`,
  };
}
