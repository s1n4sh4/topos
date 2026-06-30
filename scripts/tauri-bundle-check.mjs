#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';

const root = process.cwd();
const expectedProductName = 'Topos';
const expectedIdentifier = 'local.topos.desktop';
const appBundlePath = join(root, 'src-tauri/target/release/bundle/macos/Topos.app');
const plistPath = join(appBundlePath, 'Contents/Info.plist');
const executablePath = join(appBundlePath, 'Contents/MacOS/topos');
const failures = [];

function pass(message) {
  console.log(`ok  ${message}`);
}

function fail(message) {
  failures.push(message);
  console.error(`fail ${message}`);
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    fail(`${path} must be readable JSON (${formatError(error)})`);
    return null;
  }
}

function formatError(error) {
  return error instanceof Error ? error.message : String(error);
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function checkFile(path, label) {
  if (!existsSync(path) || !statSync(path).isFile()) {
    fail(`${label} missing: ${path}`);
    return null;
  }
  pass(`${label}: ${path}`);
  return statSync(path);
}

function checkDir(path, label) {
  if (!existsSync(path) || !statSync(path).isDirectory()) {
    fail(`${label} missing: ${path}`);
    return false;
  }
  pass(`${label}: ${path}`);
  return true;
}

function checkScriptIncludes(scripts, scriptName, token) {
  if (!isRecord(scripts) || typeof scripts[scriptName] !== 'string') {
    fail(`package.json must define script: ${scriptName}`);
    return;
  }
  if (scripts[scriptName].includes(token)) {
    pass(`package script ${scriptName} includes ${token}`);
  } else {
    fail(`package script ${scriptName} must include ${token}`);
  }
}

function readPlist(path) {
  const result = spawnSync('plutil', ['-convert', 'json', '-o', '-', path], { encoding: 'utf8' });
  if (result.error) {
    fail(`plutil must be available to inspect macOS app bundle metadata (${formatError(result.error)})`);
    return null;
  }
  if (result.status !== 0) {
    fail(`plutil must parse ${path}: ${(result.stderr || result.stdout).trim()}`);
    return null;
  }
  try {
    return JSON.parse(result.stdout);
  } catch (error) {
    fail(`plutil JSON output must parse (${formatError(error)})`);
    return null;
  }
}

function checkExecutableMode(stats) {
  if (!stats) return;
  if ((stats.mode & 0o111) === 0) {
    fail('Topos app bundle executable must have an executable bit');
  } else {
    pass('Topos app bundle executable is executable');
  }

  if (stats.size <= 1024 * 1024) {
    fail('Topos app bundle executable must be a non-trivial release binary');
  } else {
    pass(`Topos app bundle executable size: ${stats.size} bytes`);
  }
}

const packageJson = readJson(join(root, 'package.json'));
const tauriConfig = readJson(join(root, 'src-tauri/tauri.conf.json'));

console.log('Topos Tauri app bundle check');

if (process.platform !== 'darwin') {
  fail(`tauri:bundle:check currently validates the macOS .app bundle; platform is ${process.platform}`);
}

if (isRecord(packageJson)) {
  const scripts = packageJson.scripts;
  if (isRecord(scripts) && typeof scripts['tauri:build:app'] === 'string') {
    const script = scripts['tauri:build:app'];
    if (script.includes('tauri build') && script.includes('--bundles app') && script.includes('--no-sign')) {
      pass('package script tauri:build:app builds the unsigned app bundle');
    } else {
      fail('package script tauri:build:app must run tauri build --bundles app --no-sign');
    }
  } else {
    fail('package.json must define script: tauri:build:app');
  }
  checkScriptIncludes(scripts, 'tauri:bundle:smoke', 'scripts/tauri-native-bridge-smoke.mjs --bundle');
  checkScriptIncludes(scripts, 'tauri:bundle:gate', 'npm run tauri:bundle:smoke');
  checkScriptIncludes(scripts, 'tauri:bundle:gate', 'npm run tauri:build:app');
  checkScriptIncludes(scripts, 'tauri:bundle:gate', 'npm run tauri:bundle:check');
}

if (isRecord(tauriConfig)) {
  if (tauriConfig.productName === expectedProductName) {
    pass('tauri.conf.json productName is Topos');
  } else {
    fail('tauri.conf.json productName must be Topos');
  }

  if (tauriConfig.identifier === expectedIdentifier) {
    pass(`tauri.conf.json identifier is ${expectedIdentifier}`);
  } else {
    fail(`tauri.conf.json identifier must be ${expectedIdentifier}`);
  }

  if (typeof tauriConfig.identifier === 'string' && !tauriConfig.identifier.endsWith('.app')) {
    pass('tauri.conf.json identifier does not end with .app');
  } else {
    fail('tauri.conf.json identifier must not end with .app');
  }
}

checkDir(appBundlePath, 'Tauri macOS app bundle');
const executableStats = checkFile(executablePath, 'Tauri macOS app executable');
checkExecutableMode(executableStats);
checkFile(plistPath, 'Tauri macOS app Info.plist');

const plist = existsSync(plistPath) ? readPlist(plistPath) : null;
if (isRecord(plist)) {
  if (plist.CFBundleIdentifier === expectedIdentifier) {
    pass('Info.plist CFBundleIdentifier matches Tauri config');
  } else {
    fail(`Info.plist CFBundleIdentifier must be ${expectedIdentifier}`);
  }

  if (plist.CFBundleDisplayName === expectedProductName && plist.CFBundleName === expectedProductName) {
    pass('Info.plist product name fields are Topos');
  } else {
    fail('Info.plist CFBundleDisplayName and CFBundleName must be Topos');
  }

  if (plist.CFBundleExecutable === 'topos') {
    pass('Info.plist CFBundleExecutable is topos');
  } else {
    fail('Info.plist CFBundleExecutable must be topos');
  }

  if (plist.CFBundlePackageType === 'APPL') {
    pass('Info.plist CFBundlePackageType is APPL');
  } else {
    fail('Info.plist CFBundlePackageType must be APPL');
  }
}

if (failures.length > 0) {
  console.error(`Topos Tauri app bundle check failed (${failures.length})`);
  process.exit(1);
}

console.log('Topos Tauri app bundle check passed');
