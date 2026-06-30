#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import process from 'node:process';

const RESULT_ENV = 'VITE_TOPOS_TAURI_BRIDGE_SMOKE_RESULT_PATH';
const COMMIT_ENV = 'VITE_TOPOS_TAURI_BRIDGE_SMOKE_COMMIT';
const DEFAULT_TIMEOUT_MS = 90_000;

const resultPath = getArgValue('--result') ?? defaultResultPath();
const timeoutMs = Number(getArgValue('--timeout-ms') ?? DEFAULT_TIMEOUT_MS);
const keepFiles = process.argv.includes('--keep-files');
const commit = currentCommit();
const outputLines = [];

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

const child = spawn('npm', ['run', 'tauri:dev'], {
  cwd: process.cwd(),
  detached: process.platform !== 'win32',
  env: {
    ...process.env,
    [RESULT_ENV]: resultPath,
    [COMMIT_ENV]: commit,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

child.stdout.setEncoding('utf8');
child.stderr.setEncoding('utf8');
child.stdout.on('data', (chunk) => recordOutput(chunk));
child.stderr.on('data', (chunk) => recordOutput(chunk));

let childExit = null;
child.on('exit', (code, signal) => {
  childExit = { code, signal };
});

try {
  const result = await waitForResult(resultPath, timeoutMs);
  stopChild(child);
  if (!keepFiles) rmSync(result.result.fixturePath, { force: true });
  printResult(result);
  process.exit(result.result.status === 'passed' ? 0 : 1);
} catch (err) {
  stopChild(child);
  console.error(err instanceof Error ? err.message : String(err));
  if (childExit) console.error(`tauri dev exited before smoke result: ${JSON.stringify(childExit)}`);
  printRecentOutput();
  process.exit(1);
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
    if (childExit) {
      throw new Error(`tauri dev exited before writing ${path}`);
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
  console.error('recent tauri dev output:');
  for (const line of outputLines.slice(-30)) {
    console.error(line);
  }
}
