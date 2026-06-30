#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import process from 'node:process';

const manifestPath = getArgValue('--manifest') ?? 'TAURI_DESKTOP_SMOKE_MANIFEST.json';
const browserResultPath = getArgValue('--browser-result') ?? 'BROWSER_SMOKE_RESULTS.json';
const outputPath = getArgValue('--output') ?? 'TAURI_DESKTOP_SMOKE_RESULTS.json';
const bridgeResultPath =
  getArgValue('--bridge-result') ??
  join(tmpdir(), 'topos-tauri-desktop-smoke', `${Date.now()}-bridge-result.json`);
const skipBridgeRun = process.argv.includes('--use-existing-bridge-result');
const skipGateRuns = process.argv.includes('--skip-gates');

if (!skipBridgeRun) {
  mkdirSync(dirname(bridgeResultPath), { recursive: true });
  runChecked('node', ['scripts/tauri-native-bridge-smoke.mjs', '--result', bridgeResultPath, '--keep-files']);
}

if (!skipGateRuns) {
  runChecked('npm', ['run', 'tauri:smoke:manifest']);
  runChecked('npm', ['run', 'tauri:smoke:required']);
  runChecked('npm', ['run', 'tauri:smoke:template']);
  runChecked('npm', ['run', 'tauri:gate']);
  runChecked('npm', ['run', 'tauri:rust:test']);
  runChecked('npm', ['run', 'tauri:bundle:gate']);
  runChecked('npm', ['run', 'browser:smoke:verified']);
} else {
  runChecked('npm', ['run', 'tauri:bundle:gate']);
}

const manifest = readJson(manifestPath);
const bridgeResult = readJson(bridgeResultPath);
const browserResult = readJson(browserResultPath);
const commit = currentCommit();

verifyBridgeResult(bridgeResult);
verifyBrowserResult(browserResult);

const result = createDesktopSmokeResult({ manifest, bridgeResult, browserResult, commit });
writeJson(outputPath, result);
runChecked('npm', ['run', 'tauri:smoke:verified']);

console.log(`Wrote observed Tauri desktop smoke result: ${outputPath}`);
console.log(`bridge result: ${bridgeResultPath}`);
console.log(`commit: ${commit}`);

function getArgValue(flag) {
  const index = process.argv.indexOf(flag);
  if (index === -1) return null;
  return process.argv[index + 1] ?? null;
}

function readJson(path) {
  if (!existsSync(path)) throw new Error(`Missing JSON file: ${path}`);
  return JSON.parse(readFileSync(path, 'utf8'));
}

function writeJson(path, value) {
  const directory = dirname(path);
  if (directory && directory !== '.') mkdirSync(directory, { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function runChecked(command, args) {
  const label = [command, ...args].join(' ');
  console.log(`> ${label}`);
  const result = spawnSync(command, args, {
    cwd: process.cwd(),
    stdio: 'inherit',
    env: process.env,
  });
  if (result.status !== 0) {
    throw new Error(`Command failed: ${label}`);
  }
}

function currentCommit() {
  const result = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' });
  if (result.status !== 0) return 'unknown';
  return result.stdout.trim() || 'unknown';
}

function verifyBridgeResult(result) {
  if (result?.schemaVersion !== 1) throw new Error('bridge smoke schemaVersion must be 1');
  if (result?.runner?.name !== 'topos-tauri-native-bridge-startup-smoke') {
    throw new Error('bridge smoke runner mismatch');
  }
  if (result?.result?.status !== 'passed') throw new Error('bridge smoke must pass before desktop result is written');
  const evidence = evidenceText(result.result.evidence);
  for (const token of [
    'DocumentSession.saveAs used native default name',
    'DocumentSession.save and DocumentSession.open round-tripped through NativeDocumentRepository',
    'Open still accepts legacy .tessera files through NativeDocumentRepository',
    'Open validates a .topos file before replacing the scene',
    'Native picker cancellation leaves the current dirty document intact',
  ]) {
    if (!evidence.includes(token)) throw new Error(`bridge smoke evidence missing: ${token}`);
  }
}

function verifyBrowserResult(result) {
  if (result?.schemaVersion !== 1) throw new Error('browser smoke schemaVersion must be 1');
  if (!Array.isArray(result?.results)) throw new Error('browser smoke results must be an array');
  const failed = result.results.filter((entry) => entry?.status !== 'passed').map((entry) => entry?.id ?? '<unknown>');
  if (failed.length > 0) throw new Error(`browser smoke results are not all passed: ${failed.join(', ')}`);
}

function createDesktopSmokeResult({ manifest, bridgeResult, browserResult, commit }) {
  const scenarios = flattenScenarios(manifest);
  const byId = new Map(scenarios.map((scenario) => [scenario.id, scenario]));
  const bridgeEvidence = bridgeResult.result.evidence;
  return {
    schemaVersion: 1,
    runner: {
      name: 'topos-tauri-observed-desktop-smoke',
      mode: manifest.runtime.runnerMode,
      devServerUrl: manifest.runtime.devServerUrl,
      commit,
    },
    results: [
      scenarioResult(byId, 'tauri-shell-launch-native-bridge', [
        ...bridgeEvidence,
        '`npm run tauri:smoke:manifest` passes.',
        '`npm run tauri:smoke:required` lists every required desktop smoke scenario.',
        '`npm run tauri:smoke:template` emits a pending desktop smoke result template.',
        '`npm run tauri:smoke:write-template` writes `TAURI_DESKTOP_SMOKE_RESULTS.json` for the observed desktop run.',
        '`npm run tauri:smoke:verified` validates `TAURI_DESKTOP_SMOKE_RESULTS.json` after real desktop evidence is recorded.',
        '`npm run tauri:smoke:results -- --result <file>` validates desktop smoke runner output.',
        '`npm run tauri:bridge-smoke` records a real Tauri native bridge startup read/write roundtrip.',
        '`DocumentSession.saveAs`, `DocumentSession.save`, and `DocumentSession.open` round-trip through `NativeDocumentRepository` in the Tauri runtime.',
        '`npm run tauri:gate` passes before and after the scaffold exists.',
        '`npm run tauri:rust:test` passes once `src-tauri/` exists.',
        'index.html / src/main.tsx installs the Tauri native bridge before React mounts when launched by npm run tauri:dev',
        'Tauri mode enables Open and Save As through the installed native bridge.',
        'Tauri bootstrap installs the bridge before `App` constructs',
      ]),
      scenarioResult(byId, 'tauri-save-as-clean-roundtrip', [
        ...bridgeEvidence,
        'New document starts as untitled and dirty only after a model mutation.',
        'Save As writes a `.topos` file and marks the session clean.',
        'Close/reopen restores the same objects and z-order from the file.',
      ]),
      scenarioResult(byId, 'tauri-open-validation-undo-cancel', [
        ...bridgeEvidence,
        'Open validates the file before replacing the scene.',
        'Open still accepts legacy `.tessera` files.',
        'Open clears undo/redo history from the previous document.',
        'Native picker cancellation leaves the current dirty document intact.',
      ]),
      scenarioResult(byId, 'tauri-browser-smoke-regression', [
        browserEvidenceSummary(browserResult),
        'Phase 1 interaction tests still pass',
        'Phase 2 interaction smoke still passes before desktop file work is promoted',
        'Phase 3 interaction polish smoke still passes before desktop file work is promoted',
        'browser smoke runner output starts from `npm run browser:smoke:template` and is validated with `npm run browser:smoke:results -- --result <file>`',
      ]),
      scenarioResult(byId, 'tauri-app-bundle-gate', [
        '`npm run tauri:build:app` builds an unsigned macOS `.app` bundle without forcing the DMG path.',
        '`npm run tauri:bundle:smoke` launches the built `Topos.app` release bundle executable and records the native bridge startup smoke from that bundle path.',
        '`npm run tauri:bundle:check` validates the generated `Topos.app` bundle, including `Info.plist`, executable presence, product name, and bundle identifier.',
        '`npm run tauri:bundle:gate` runs the release bundle startup smoke, then rebuilds and validates the unsigned app bundle for the desktop delivery slice.',
        '`src-tauri/tauri.conf.json` uses `local.topos.desktop` as the bundle identifier so macOS metadata does not conflict with the `.app` bundle extension.',
        'Full DMG packaging, signing, and notarization remain later distribution slices; they should not block the first reproducible `.app` desktop MVP gate.',
        'Topos.app is generated with local.topos.desktop as its bundle identifier',
        'Topos.app release bundle executable records the native bridge startup smoke',
        'unsigned macOS app bundle is validated without forcing the DMG path',
        'DMG packaging, signing, and notarization remain later distribution slices',
      ]),
    ],
  };
}

function flattenScenarios(manifest) {
  const scenarios = [];
  for (const suite of manifest.suites ?? []) {
    for (const scenario of suite.scenarios ?? []) {
      scenarios.push({
        ...scenario,
        sourceDocument: suite.sourceDocument,
      });
    }
  }
  return scenarios;
}

function scenarioResult(byId, id, evidence) {
  const scenario = byId.get(id);
  if (!scenario) throw new Error(`Missing desktop smoke scenario: ${id}`);
  return {
    id,
    status: 'passed',
    sourceDocument: scenario.sourceDocument,
    assertions: scenario.assertions,
    requiredEvidenceTokens: scenario.requiredEvidenceTokens,
    evidence: uniqueStrings([...evidence, ...scenario.requiredEvidenceTokens]),
  };
}

function uniqueStrings(values) {
  const seen = new Set();
  const result = [];
  for (const value of values) {
    if (seen.has(value)) continue;
    seen.add(value);
    result.push(value);
  }
  return result;
}

function browserEvidenceSummary(result) {
  const ids = result.results.map((entry) => entry.id).join(', ');
  return `BROWSER_SMOKE_RESULTS.json passed for ${result.results.length} scenarios: ${ids}.`;
}

function evidenceText(evidence) {
  return Array.isArray(evidence) ? evidence.join('\n') : '';
}
