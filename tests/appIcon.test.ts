import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';

interface PngHeader {
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
}

function readPngHeader(path: string): PngHeader {
  const bytes = readFileSync(path);
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  assert.deepEqual([...bytes.subarray(0, 8)], signature);
  assert.equal(bytes.toString('ascii', 12, 16), 'IHDR');
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    bitDepth: bytes[24],
    colorType: bytes[25],
  };
}

function byteChecksum(bytes: Buffer): string {
  let hash = 2166136261;
  for (const byte of bytes) {
    hash = Math.imul(hash ^ byte, 16777619) >>> 0;
  }
  return hash.toString(16);
}

function assertSameBytes(actual: Buffer, expected: Buffer): void {
  assert.equal(actual.length, expected.length);
  assert.equal(byteChecksum(actual), byteChecksum(expected));
}

test('Topos desktop app icon is generated, reusable, and wired into Tauri config', () => {
  const appIcon = readFileSync('src-tauri/icons/icon.png');
  const templateIcon = readFileSync('templates/tauri-scaffold/src-tauri/icons/icon.png');
  const header = readPngHeader('src-tauri/icons/icon.png');
  const icon32 = readPngHeader('src-tauri/icons/32x32.png');
  const icon128 = readPngHeader('src-tauri/icons/128x128.png');
  const icon256 = readPngHeader('src-tauri/icons/128x128@2x.png');
  const icns = readFileSync('src-tauri/icons/icon.icns');
  const templateIcns = readFileSync('templates/tauri-scaffold/src-tauri/icons/icon.icns');
  const config = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8')) as {
    bundle?: { icon?: string[] };
  };
  const templateConfig = JSON.parse(readFileSync('templates/tauri-scaffold/src-tauri/tauri.conf.json', 'utf8')) as {
    bundle?: { icon?: string[] };
  };
  const packageJson = JSON.parse(readFileSync('package.json', 'utf8')) as {
    scripts?: Record<string, string>;
  };

  assert.deepEqual(header, {
    width: 1024,
    height: 1024,
    bitDepth: 8,
    colorType: 6,
  });
  assert.equal(icon32.width, 32);
  assert.equal(icon32.height, 32);
  assert.equal(icon128.width, 128);
  assert.equal(icon128.height, 128);
  assert.equal(icon256.width, 256);
  assert.equal(icon256.height, 256);
  assert.equal(icns.toString('ascii', 0, 4), 'icns');
  assert.ok(appIcon.length > 16_384);
  assertSameBytes(templateIcon, appIcon);
  assertSameBytes(templateIcns, icns);
  assert.deepEqual(config.bundle?.icon, [
    'icons/32x32.png',
    'icons/128x128.png',
    'icons/128x128@2x.png',
    'icons/icon.icns',
  ]);
  assert.deepEqual(templateConfig.bundle?.icon, [
    'icons/32x32.png',
    'icons/128x128.png',
    'icons/128x128@2x.png',
    'icons/icon.icns',
  ]);
  assert.equal(packageJson.scripts?.['icons:generate'], 'node scripts/generate-app-icon.mjs');
});

test('favicon uses the same Topos spatial document icon system', () => {
  const svg = readFileSync('public/favicon.svg', 'utf8');
  const generator = readFileSync('scripts/generate-app-icon.mjs', 'utf8');

  assert.ok(svg.includes('data-topos-icon="spatial-document-v1"'));
  assert.ok(svg.includes('viewBox="0 0 1024 1024"'));
  assert.ok(generator.includes('data-topos-icon="spatial-document-v1"'));
  assert.ok(generator.includes('templates/tauri-scaffold/src-tauri/icons/icon.png'));
});
