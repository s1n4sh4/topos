#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import process from 'node:process';

const RESULT_ENV = 'VITE_TOPOS_TAURI_BRIDGE_SMOKE_RESULT_PATH';
const COMMIT_ENV = 'VITE_TOPOS_TAURI_BRIDGE_SMOKE_COMMIT';
const MODE_ENV = 'VITE_TOPOS_TAURI_BRIDGE_SMOKE_MODE';
const RUNTIME_ENV = 'VITE_TOPOS_TAURI_BRIDGE_SMOKE_RUNTIME_TARGET';
const DEFAULT_TIMEOUT_MS = 90_000;
const DEV_MODE = 'tauri-dev-startup';
const BUNDLE_MODE = 'tauri-release-bundle-startup';
const DEV_RUNTIME_TARGET = 'tauri://localhost launched by npm run tauri:dev';
const BUNDLE_RUNTIME_TARGET = 'Topos.app release bundle executable';

const root = process.cwd();
const resultPath = getArgValue('--result') ?? defaultResultPath();
const timeoutMs = Number(getArgValue('--timeout-ms') ?? DEFAULT_TIMEOUT_MS);
const keepFiles = process.argv.includes('--keep-files');
const bundleMode = process.argv.includes('--bundle');
const commit = currentCommit();
const outputLines = [];
const runnerMode = bundleMode ? BUNDLE_MODE : DEV_MODE;
const runtimeTarget = bundleMode ? BUNDLE_RUNTIME_TARGET : DEV_RUNTIME_TARGET;
const executablePath =
  getArgValue('--bundle-executable') ??
  join(root, 'src-tauri/target/release/bundle/macos/Topos.app/Contents/MacOS/topos');
const appBundlePath = appBundlePathFromExecutable(executablePath);
const launchctlPreviousEnv = new Map();
let launchctlEnvInstalled = false;

if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
  console.error('--timeout-ms must be a positive number');
  process.exit(1);
}

mkdirSync(join(tmpdir(), 'topos-tauri-native-bridge-smoke'), { recursive: true });
mkdirSync(dirname(resultPath), { recursive: true });
rmSync(resultPath, { force: true });

console.log('Topos Tauri native bridge startup smoke');
console.log(`result: ${resultPath}`);
console.log(`commit: ${commit}`);
console.log(`mode: ${runnerMode}`);
console.log(`runtime target: ${runtimeTarget}`);

const smokeEnv = {
  ...process.env,
  [RESULT_ENV]: resultPath,
  [COMMIT_ENV]: commit,
  [MODE_ENV]: runnerMode,
  [RUNTIME_ENV]: runtimeTarget,
};

if (bundleMode) {
  if (process.platform !== 'darwin') {
    console.error(`--bundle currently launches the macOS .app executable; platform is ${process.platform}`);
    process.exit(1);
  }
  runChecked('npm', ['run', 'tauri:build:app'], smokeEnv);
  if (!existsSync(executablePath)) {
    console.error(`bundle executable missing: ${executablePath}`);
    process.exit(1);
  }
  installLaunchctlSmokeEnv(smokeEnv);
}

const child = bundleMode
  ? spawn('open', ['-n', appBundlePath], {
      cwd: root,
      env: smokeEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  : spawn('npm', ['run', 'tauri:dev'], {
      cwd: root,
      detached: process.platform !== 'win32',
      env: smokeEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

if (bundleMode) {
  console.log(`bundle app: ${appBundlePath}`);
  console.log(`bundle executable: ${executablePath}`);
}

child.stdout.setEncoding('utf8');
child.stderr.setEncoding('utf8');
child.stdout.on('data', (chunk) => recordOutput(chunk));
child.stderr.on('data', (chunk) => recordOutput(chunk));

let childExit = null;
let childError = null;
child.on('exit', (code, signal) => {
  childExit = { code, signal };
});
child.on('error', (error) => {
  childError = error;
});

try {
  const result = await waitForResult(resultPath, timeoutMs);
  stopChild(child);
  restoreLaunchctlSmokeEnv();
  if (!keepFiles) rmSync(result.result.fixturePath, { force: true });
  printResult(result);
  process.exit(result.result.status === 'passed' ? 0 : 1);
} catch (err) {
  stopChild(child);
  restoreLaunchctlSmokeEnv();
  console.error(err instanceof Error ? err.message : String(err));
  if (childError) console.error(`${launchLabel()} failed to launch: ${childError.message}`);
  if (childExit) console.error(`${launchLabel()} exited before smoke result: ${JSON.stringify(childExit)}`);
  printRecentOutput();
  process.exit(1);
}

function launchLabel() {
  return bundleMode ? 'Topos.app' : 'tauri dev';
}

function runChecked(command, args, env) {
  const label = [command, ...args].join(' ');
  console.log(`> ${label}`);
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: 'inherit',
    detached: process.platform !== 'win32',
    env,
  });
  if (result.status !== 0) {
    throw new Error(`Command failed: ${label}`);
  }
}

function appBundlePathFromExecutable(path) {
  const marker = '.app/Contents/MacOS/';
  const index = path.indexOf(marker);
  if (index === -1) return join(root, 'src-tauri/target/release/bundle/macos/Topos.app');
  return path.slice(0, index + '.app'.length);
}

function getArgValue(flag) {
  const index = process.argv.indexOf(flag);
  if (index === -1) return null;
  return process.argv[index + 1] ?? null;
}

function defaultResultPath() {
  return join(tmpdir(), 'topos-tauri-native-bridge-smoke', `${Date.now()}-result.json`);
}

function currentCommit() {
  const result = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' });
  if (result.status !== 0) return 'unknown';
  return result.stdout.trim() || 'unknown';
}

function recordOutput(chunk) {
  for (const line of String(chunk).split(/\r?\n/)) {
    if (!line) continue;
    outputLines.push(line);
    if (outputLines.length > 80) outputLines.shift();
  }
}

async function waitForResult(path, timeout) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (fileExists(path)) {
      return readResult(path);
    }
    if (childError) {
      throw new Error(`${launchLabel()} failed before writing ${path}`);
    }
    if (childExit && (!bundleMode || childExit.code !== 0)) {
      throw new Error(`${launchLabel()} exited before writing ${path}`);
    }
    await delay(250);
  }
  throw new Error(`Timed out waiting for ${path}`);
}

function fileExists(path) {
  return existsSync(path) && statSync(path).isFile();
}

function readResult(path) {
  const result = JSON.parse(readFileSync(path, 'utf8'));
  if (result?.schemaVersion !== 1) throw new Error('smoke result schemaVersion must be 1');
  if (result?.runner?.name !== 'topos-tauri-native-bridge-startup-smoke') {
    throw new Error('smoke result runner name mismatch');
  }
  if (result?.runner?.mode !== runnerMode) {
    throw new Error(`smoke result runner mode must be ${runnerMode}`);
  }
  if (result?.runner?.runtimeTarget !== runtimeTarget && result?.runner?.devServerUrl !== runtimeTarget) {
    throw new Error(`smoke result runtime target must be ${runtimeTarget}`);
  }
  if (result?.result?.status !== 'passed' && result?.result?.status !== 'failed') {
    throw new Error('smoke result status must be passed or failed');
  }
  if (typeof result?.result?.fixturePath !== 'string' || result.result.fixturePath.length === 0) {
    throw new Error('smoke result fixturePath missing');
  }
  return result;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stopChild(childProcess) {
  if (bundleMode) {
    terminateBundleApp();
    return;
  }
  if (childProcess.exitCode !== null || childProcess.killed) return;
  if (process.platform === 'win32') {
    childProcess.kill('SIGTERM');
    return;
  }
  if (childProcess.pid) {
    try {
      process.kill(-childProcess.pid, 'SIGTERM');
      return;
    } catch {
      childProcess.kill('SIGTERM');
    }
  }
}

function installLaunchctlSmokeEnv(env) {
  for (const key of [RESULT_ENV, COMMIT_ENV, MODE_ENV, RUNTIME_ENV]) {
    const previous = spawnSync('launchctl', ['getenv', key], { encoding: 'utf8' });
    launchctlPreviousEnv.set(key, previous.status === 0 ? previous.stdout.replace(/\n$/, '') : null);
    runChecked('launchctl', ['setenv', key, env[key]], env);
  }
  launchctlEnvInstalled = true;
}

function restoreLaunchctlSmokeEnv() {
  if (!launchctlEnvInstalled) return;
  for (const key of [RESULT_ENV, COMMIT_ENV, MODE_ENV, RUNTIME_ENV]) {
    const previous = launchctlPreviousEnv.get(key);
    if (previous === null || previous === undefined) {
      spawnSync('launchctl', ['unsetenv', key], { stdio: 'ignore' });
    } else {
      spawnSync('launchctl', ['setenv', key, previous], { stdio: 'ignore' });
    }
  }
  launchctlEnvInstalled = false;
}

function terminateBundleApp() {
  spawnSync('osascript', ['-e', 'tell application id "local.topos.desktop" to quit'], {
    stdio: 'ignore',
  });
  spawnSync('pkill', ['-x', 'topos'], { stdio: 'ignore' });
}

function printResult(result) {
  console.log(`status: ${result.result.status}`);
  console.log(`fixture: ${result.result.fixturePath}`);
  for (const evidence of result.result.evidence) {
    console.log(`evidence: ${evidence}`);
  }
  if (result.result.error) console.error(`error: ${result.result.error}`);
}

function printRecentOutput() {
  if (outputLines.length === 0) return;
  console.error(`recent ${launchLabel()} output:`);
  for (const line of outputLines.slice(-30)) {
    console.error(line);
  }
}
