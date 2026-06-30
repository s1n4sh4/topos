import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';

const bundleCheckScript = resolve(process.cwd(), 'scripts/tauri-bundle-check.mjs');

function createBundleFixture(name: string, identifier = 'local.topos.desktop'): string {
  const root = join(tmpdir(), `topos-tauri-bundle-check-${process.pid}-${name}`);
  rmSync(root, { recursive: true, force: true });
  mkdirSync(join(root, 'src-tauri/target/release/bundle/macos/Topos.app/Contents/MacOS'), { recursive: true });

  writeFileSync(
    join(root, 'package.json'),
    JSON.stringify(
      {
        private: true,
        type: 'module',
        scripts: {
          'tauri:build:app': 'tauri build --bundles app --no-sign',
          'tauri:bundle:smoke': 'node scripts/tauri-native-bridge-smoke.mjs --bundle',
          'tauri:bundle:gate': 'npm run tauri:bundle:smoke && npm run tauri:build:app && npm run tauri:bundle:check',
        },
      },
      null,
      2,
    ),
  );

  writeFileSync(
    join(root, 'src-tauri/tauri.conf.json'),
    JSON.stringify(
      {
        productName: 'Topos',
        identifier,
      },
      null,
      2,
    ),
  );

  writeFileSync(
    join(root, 'src-tauri/target/release/bundle/macos/Topos.app/Contents/Info.plist'),
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN"',
      '  "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
      '<plist version="1.0">',
      '<dict>',
      '<key>CFBundleIdentifier</key>',
      `<string>${identifier}</string>`,
      '<key>CFBundleDisplayName</key>',
      '<string>Topos</string>',
      '<key>CFBundleName</key>',
      '<string>Topos</string>',
      '<key>CFBundleExecutable</key>',
      '<string>topos</string>',
      '<key>CFBundlePackageType</key>',
      '<string>APPL</string>',
      '</dict>',
      '</plist>',
      '',
    ].join('\n'),
  );

  const executable = join(root, 'src-tauri/target/release/bundle/macos/Topos.app/Contents/MacOS/topos');
  writeFileSync(executable, 'x'.repeat(1024 * 1024 + 1), { mode: 0o755 });
  return root;
}

function runBundleCheck(cwd: string) {
  return spawnSync(process.execPath, [bundleCheckScript], {
    cwd,
    encoding: 'utf8',
  });
}

test('Tauri bundle check validates a generated macOS app bundle', { skip: process.platform !== 'darwin' }, () => {
  const root = createBundleFixture('valid');
  const result = runBundleCheck(root);

  assert.equal(result.status, 0, result.stderr + result.stdout);
  assert.ok(result.stdout.includes('Topos Tauri app bundle check passed'));
  assert.ok(result.stdout.includes('Info.plist CFBundleIdentifier matches Tauri config'));
});

test('Tauri bundle check rejects bundle identifiers ending with .app', { skip: process.platform !== 'darwin' }, () => {
  const root = createBundleFixture('invalid-identifier', 'local.topos.app');
  const result = runBundleCheck(root);
  const output = result.stderr + result.stdout;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('tauri.conf.json identifier must be local.topos.desktop'));
  assert.ok(output.includes('tauri.conf.json identifier must not end with .app'));
});
