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
  mkdirSync(join(root, 'src-tauri/target/release/bundle/macos/Topos.app/Contents/Resources'), { recursive: true });
  mkdirSync(join(root, 'src-tauri/icons'), { recursive: true });
  writeFileSync(
    join(root, 'src-tauri/Info.plist'),
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<plist version="1.0">',
      '<dict>',
      '<key>LSRequiresCarbon</key>',
      '<false/>',
      '</dict>',
      '</plist>',
      '',
    ].join('\n'),
  );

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
        bundle: {
          icon: [
            'icons/32x32.png',
            'icons/128x128.png',
            'icons/128x128@2x.png',
            'icons/icon.icns',
          ],
        },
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
      '<key>CFBundleIconFile</key>',
      '<string>icon.icns</string>',
      '<key>LSRequiresCarbon</key>',
      '<false/>',
      '</dict>',
      '</plist>',
      '',
    ].join('\n'),
  );

  const executable = join(root, 'src-tauri/target/release/bundle/macos/Topos.app/Contents/MacOS/topos');
  writeFileSync(executable, 'x'.repeat(1024 * 1024 + 1), { mode: 0o755 });
  writePngHeaderFixture(join(root, 'src-tauri/icons/icon.png'));
  writeFileSync(join(root, 'src-tauri/target/release/bundle/macos/Topos.app/Contents/Resources/icon.icns'), 'fixture icon');
  return root;
}

function writePngHeaderFixture(path: string): void {
  const bytes = Buffer.alloc(33);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(bytes, 0);
  bytes.writeUInt32BE(13, 8);
  bytes.write('IHDR', 12, 'ascii');
  bytes.writeUInt32BE(1024, 16);
  bytes.writeUInt32BE(1024, 20);
  bytes[24] = 8;
  bytes[25] = 6;
  writeFileSync(path, bytes);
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
  assert.ok(result.stdout.includes('tauri.conf.json bundle.icon includes the Topos desktop icon set'));
  assert.ok(result.stdout.includes('configured Topos app icon is a 1024x1024 PNG'));
  assert.ok(result.stdout.includes('configured macOS Info.plist override disables LSRequiresCarbon'));
  assert.ok(result.stdout.includes('Info.plist LSRequiresCarbon is false'));
  assert.ok(result.stdout.includes('Info.plist CFBundleIconFile is set'));
  assert.ok(result.stdout.includes('Tauri macOS app bundle icon'));
});

test('Tauri bundle check rejects bundle identifiers ending with .app', { skip: process.platform !== 'darwin' }, () => {
  const root = createBundleFixture('invalid-identifier', 'local.topos.app');
  const result = runBundleCheck(root);
  const output = result.stderr + result.stdout;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('tauri.conf.json identifier must be local.topos.desktop'));
  assert.ok(output.includes('tauri.conf.json identifier must not end with .app'));
});

test('Tauri bundle check rejects missing configured app icon', { skip: process.platform !== 'darwin' }, () => {
  const root = createBundleFixture('missing-icon-config');
  writeFileSync(
    join(root, 'src-tauri/tauri.conf.json'),
    JSON.stringify(
      {
        productName: 'Topos',
        identifier: 'local.topos.desktop',
        bundle: {
          icon: [],
        },
      },
      null,
      2,
    ),
  );
  const result = runBundleCheck(root);
  const output = result.stderr + result.stdout;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('tauri.conf.json bundle.icon must include icons/32x32.png, icons/128x128.png, icons/128x128@2x.png, icons/icon.icns'));
});

test('Tauri bundle check rejects Carbon launch metadata', { skip: process.platform !== 'darwin' }, () => {
  const root = createBundleFixture('carbon-launch-metadata');
  writeFileSync(
    join(root, 'src-tauri/target/release/bundle/macos/Topos.app/Contents/Info.plist'),
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN"',
      '  "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
      '<plist version="1.0">',
      '<dict>',
      '<key>CFBundleIdentifier</key>',
      '<string>local.topos.desktop</string>',
      '<key>CFBundleDisplayName</key>',
      '<string>Topos</string>',
      '<key>CFBundleName</key>',
      '<string>Topos</string>',
      '<key>CFBundleExecutable</key>',
      '<string>topos</string>',
      '<key>CFBundlePackageType</key>',
      '<string>APPL</string>',
      '<key>CFBundleIconFile</key>',
      '<string>icon.icns</string>',
      '<key>LSRequiresCarbon</key>',
      '<true/>',
      '</dict>',
      '</plist>',
      '',
    ].join('\n'),
  );
  const result = runBundleCheck(root);
  const output = result.stderr + result.stdout;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('Info.plist LSRequiresCarbon must be false for the Topos AppKit bundle'));
});
