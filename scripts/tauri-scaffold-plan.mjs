#!/usr/bin/env node
import { existsSync, readFileSync, statSync } from 'node:fs';
import process from 'node:process';

const planPath = getArgValue('--plan') ?? 'TAURI_SCAFFOLD_PLAN.json';
const packageJsonPath = getArgValue('--package') ?? 'package.json';
const contractPath = getArgValue('--contract') ?? 'TAURI_SCAFFOLD_CONTRACT.md';
const tauriPlanPath = getArgValue('--tauri-plan') ?? 'TAURI_PLAN.md';
const desktopSmokeManifestPath = getArgValue('--desktop-smoke-manifest') ?? 'TAURI_DESKTOP_SMOKE_MANIFEST.json';
const listFiles = process.argv.includes('--list-files');
const listPackageChanges = process.argv.includes('--list-package-changes');
const listPostApprovalRunbook = process.argv.includes('--list-post-approval-runbook');
const failures = [];
const passes = [];

const requiredPostApprovalRunbook = [
  'npm run tauri:approval:ready',
  'npm run tauri:scaffold:apply-preflight',
  'npm run tauri:scaffold:materialize -- --apply --approval-token APPLY_TAURI_SCAFFOLD',
  'npm install',
  'npm run tauri:readiness',
  'npm run tauri:gate',
  'npm run tauri:dev',
  'npm run tauri:smoke:template',
  'npm run tauri:smoke:results -- --result <file>',
];

function getArgValue(flag) {
  const index = process.argv.indexOf(flag);
  if (index === -1) return null;
  return process.argv[index + 1] ?? null;
}

function pass(message) {
  passes.push(message);
}

function fail(message) {
  failures.push(message);
}

function fileExists(path) {
  return existsSync(path) && statSync(path).isFile();
}

function readText(path) {
  return readFileSync(path, 'utf8');
}

function readJson(path) {
  try {
    return JSON.parse(readText(path));
  } catch (error) {
    fail(`${path} is not valid JSON: ${formatError(error)}`);
    return null;
  }
}

function formatError(error) {
  return error instanceof Error ? error.message : String(error);
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value) {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function requireString(value, label) {
  if (typeof value === 'string' && value.length > 0) {
    return true;
  }

  fail(`${label} must be a non-empty string`);
  return false;
}

function requireStringArray(value, label) {
  if (isStringArray(value) && value.length > 0) {
    return true;
  }

  fail(`${label} must be a non-empty string array`);
  return false;
}

function validatePlan(plan) {
  if (!plan) return;

  if (plan.schemaVersion === 1) {
    pass('schemaVersion: 1');
  } else {
    fail('schemaVersion must be 1');
  }

  if (plan.approvalRequired === true) {
    pass('approvalRequired: true');
  } else {
    fail('approvalRequired must be true');
  }

  requireString(plan.approvalChecklist, 'approvalChecklist');
  requireString(plan.approvalPacketCommand, 'approvalPacketCommand');
  requireString(plan.approvalDecisionCommand, 'approvalDecisionCommand');
  requireString(plan.approvalDecisionJsonCommand, 'approvalDecisionJsonCommand');
  requireString(plan.approvalGateCommand, 'approvalGateCommand');
  validateNpmRunCommand(plan.approvalPacketCommand, 'approvalPacketCommand');
  validateNpmRunCommand(plan.approvalDecisionCommand, 'approvalDecisionCommand');
  validateNpmRunCommand(plan.approvalDecisionJsonCommand, 'approvalDecisionJsonCommand');
  validateNpmRunCommand(plan.approvalGateCommand, 'approvalGateCommand');
  requireString(plan.applyBranchName, 'applyBranchName');
  requireStringArray(plan.preApprovalGates, 'preApprovalGates');
  validatePreApprovalGates(plan);
  requireStringArray(plan.postApprovalRunbook, 'postApprovalRunbook');
  validatePostApprovalRunbook(plan.postApprovalRunbook);
  validatePackageChanges(plan.packageChanges);
  validateScaffoldFiles(plan.scaffoldFiles);
  validateNativeCommands(plan.nativeCommands);
  requireStringArray(plan.desktopSmoke, 'desktopSmoke');
  requireStringArray(plan.nonGoals, 'nonGoals');
}

function validateNpmRunCommand(value, label) {
  if (typeof value !== 'string' || value.length === 0) {
    return;
  }

  const scriptName = getNpmRunScriptName(value);
  if (scriptName) {
    pass(`${label} npm script: ${scriptName}`);
  } else {
    fail(`${label} must be an npm run command`);
  }
}

function validatePreApprovalGates(plan) {
  if (!isStringArray(plan?.preApprovalGates)) {
    return;
  }

  validateRequiredPreApprovalGate(plan, 'approvalDecisionJsonCommand');
  validateRequiredPreApprovalGate(plan, 'approvalGateCommand');
}

function validateRequiredPreApprovalGate(plan, field) {
  const command = plan[field];
  if (typeof command !== 'string') return;

  if (plan.preApprovalGates.includes(command)) {
    pass(`preApprovalGates includes ${field}: ${command}`);
  } else {
    fail(`preApprovalGates must include ${field}: ${command}`);
  }
}

function validatePostApprovalRunbook(runbook) {
  if (!isStringArray(runbook)) {
    return;
  }

  if (runbook.length !== requiredPostApprovalRunbook.length) {
    fail(`postApprovalRunbook must contain exactly ${requiredPostApprovalRunbook.length} steps`);
  }

  for (const [index, expected] of requiredPostApprovalRunbook.entries()) {
    if (runbook[index] === expected) {
      pass(`post-approval runbook step ${index + 1}: ${expected}`);
    } else {
      fail(`postApprovalRunbook[${index}] must be ${expected}`);
    }
  }
}

function validatePackageChanges(packageChanges) {
  if (!isPlainObject(packageChanges)) {
    fail('packageChanges must be an object');
    return;
  }

  for (const section of ['dependencies', 'devDependencies', 'scripts']) {
    const value = packageChanges[section];
    if (!isPlainObject(value) || Object.keys(value).length === 0) {
      fail(`packageChanges.${section} must be a non-empty object`);
      continue;
    }

    for (const [name, spec] of Object.entries(value)) {
      requireString(name, `packageChanges.${section} key`);
      requireString(spec, `packageChanges.${section}.${name}`);
      pass(`planned ${section}: ${name}`);
    }
  }
}

function validateScaffoldFiles(scaffoldFiles) {
  if (!Array.isArray(scaffoldFiles) || scaffoldFiles.length === 0) {
    fail('scaffoldFiles must be a non-empty array');
    return;
  }

  const paths = new Set();
  for (const [index, file] of scaffoldFiles.entries()) {
    const label = `scaffoldFiles[${index}]`;
    if (!isPlainObject(file)) {
      fail(`${label} must be an object`);
      continue;
    }

    if (requireString(file.path, `${label}.path`)) {
      checkSafeRelativePath(file.path, `${label}.path`);
      checkUnique(paths, file.path, 'scaffold file path');
    }
    requireString(file.purpose, `${label}.purpose`);
    requireStringArray(file.requiredTokens, `${label}.requiredTokens`);
  }
}

function checkSafeRelativePath(value, label) {
  if (isSafeRelativePath(value)) {
    pass(`safe scaffold file path: ${value}`);
  } else {
    fail(`${label} must be a safe relative slash path without absolute roots, dot segments, or parent traversal: ${value}`);
  }
}

function isSafeRelativePath(value) {
  if (typeof value !== 'string' || value.length === 0) return false;
  if (value.startsWith('/') || value.includes('\\')) return false;

  const parts = value.split('/');
  return parts.every((part) => part.length > 0 && part !== '.' && part !== '..');
}

function validateNativeCommands(nativeCommands) {
  if (!Array.isArray(nativeCommands) || nativeCommands.length === 0) {
    fail('nativeCommands must be a non-empty array');
    return;
  }

  const commandNames = new Set();
  for (const [index, command] of nativeCommands.entries()) {
    const label = `nativeCommands[${index}]`;
    if (!isPlainObject(command)) {
      fail(`${label} must be an object`);
      continue;
    }

    if (requireString(command.name, `${label}.name`)) {
      checkUnique(commandNames, command.name, 'native command');
    }
    requireStringArray(command.args, `${label}.args`);
    requireString(command.return, `${label}.return`);
  }
}

function checkUnique(seen, value, label) {
  if (seen.has(value)) {
    fail(`Duplicate ${label}: ${value}`);
  } else {
    seen.add(value);
    pass(`${label}: ${value}`);
  }
}

function checkDocs(plan) {
  if (!plan) return;

  const contractText = readRequiredDoc(contractPath);
  const tauriPlanText = readRequiredDoc(tauriPlanPath);
  const approvalChecklistPath = typeof plan.approvalChecklist === 'string' ? plan.approvalChecklist : '';
  const approvalText = approvalChecklistPath ? readRequiredDoc(approvalChecklistPath) : '';
  const combinedDocs = `${contractText}\n${tauriPlanText}\n${approvalText}`;

  checkContains(
    approvalText,
    'APPLY_TAURI_SCAFFOLD',
    'approval token documented: APPLY_TAURI_SCAFFOLD',
  );
  checkContains(
    approvalText,
    'npm run tauri:scaffold:materialize -- --apply --approval-token APPLY_TAURI_SCAFFOLD',
    'approval apply command documented',
  );
  if (typeof plan.approvalPacketCommand === 'string') {
    checkContains(
      combinedDocs,
      plan.approvalPacketCommand,
      `approval packet command documented: ${plan.approvalPacketCommand}`,
    );
    checkContains(
      approvalText,
      plan.approvalPacketCommand,
      `approval checklist packet command documented: ${plan.approvalPacketCommand}`,
    );
  }
  if (typeof plan.approvalDecisionCommand === 'string') {
    checkContains(
      combinedDocs,
      plan.approvalDecisionCommand,
      `approval decision command documented: ${plan.approvalDecisionCommand}`,
    );
    checkContains(
      approvalText,
      plan.approvalDecisionCommand,
      `approval checklist decision command documented: ${plan.approvalDecisionCommand}`,
    );
  }
  if (typeof plan.approvalDecisionJsonCommand === 'string') {
    checkContains(
      combinedDocs,
      plan.approvalDecisionJsonCommand,
      `approval decision JSON command documented: ${plan.approvalDecisionJsonCommand}`,
    );
    checkContains(
      approvalText,
      plan.approvalDecisionJsonCommand,
      `approval checklist decision JSON command documented: ${plan.approvalDecisionJsonCommand}`,
    );
  }
  if (typeof plan.approvalGateCommand === 'string') {
    checkContains(
      combinedDocs,
      plan.approvalGateCommand,
      `approval gate command documented: ${plan.approvalGateCommand}`,
    );
    checkContains(
      approvalText,
      plan.approvalGateCommand,
      `approval checklist gate command documented: ${plan.approvalGateCommand}`,
    );
  }
  if (typeof plan.applyBranchName === 'string') {
    checkContains(
      combinedDocs,
      plan.applyBranchName,
      `apply branch name documented: ${plan.applyBranchName}`,
    );
    checkContains(
      approvalText,
      plan.applyBranchName,
      `approval apply branch name documented: ${plan.applyBranchName}`,
    );
  }

  for (const gate of plan.preApprovalGates ?? []) {
    checkContains(combinedDocs, gate, `pre-approval gate documented: ${gate}`);
    checkContains(approvalText, gate, `approval pre-approval gate documented: ${gate}`);
  }

  for (const step of plan.postApprovalRunbook ?? []) {
    checkContains(contractText, step, `contract post-approval runbook documented: ${step}`);
    checkContains(tauriPlanText, step, `Tauri plan post-approval runbook documented: ${step}`);
    checkContains(approvalText, step, `approval post-approval runbook documented: ${step}`);
  }

  for (const section of ['dependencies', 'devDependencies']) {
    for (const name of Object.keys(plan.packageChanges?.[section] ?? {})) {
      checkContains(contractText, name, `${section} documented: ${name}`);
      checkContains(approvalText, name, `approval ${section} documented: ${name}`);
    }
  }

  for (const [script, command] of Object.entries(plan.packageChanges?.scripts ?? {})) {
    checkContains(combinedDocs, script, `script documented: ${script}`);
    checkContains(combinedDocs, command, `script command documented: ${command}`);
    checkContains(approvalText, script, `approval script documented: ${script}`);
    checkContains(approvalText, command, `approval script command documented: ${command}`);
  }

  for (const file of plan.scaffoldFiles ?? []) {
    checkContains(contractText, file.path, `scaffold file documented: ${file.path}`);
    checkContains(approvalText, file.path, `approval scaffold file documented: ${file.path}`);
  }

  for (const command of plan.nativeCommands ?? []) {
    checkContains(contractText, command.name, `native command documented: ${command.name}`);
    checkContains(approvalText, command.name, `approval native command documented: ${command.name}`);
    for (const arg of command.args) {
      checkContains(contractText, arg, `native command arg documented: ${command.name}.${arg}`);
      checkContains(approvalText, arg, `approval native command arg documented: ${command.name}.${arg}`);
    }
  }

  for (const smoke of plan.desktopSmoke ?? []) {
    checkContains(approvalText, smoke, `approval desktop smoke documented: ${smoke}`);
  }

  for (const nonGoal of plan.nonGoals ?? []) {
    checkContains(approvalText, nonGoal, `approval non-goal documented: ${nonGoal}`);
  }
}

function readRequiredDoc(path) {
  if (!fileExists(path)) {
    fail(`required document missing: ${path}`);
    return '';
  }

  pass(`required document: ${path}`);
  return readText(path);
}

function checkContains(text, token, message) {
  if (text.includes(token)) {
    pass(message);
  } else {
    fail(`missing documentation token: ${token}`);
  }
}

function checkPackageScript(plan) {
  if (!plan || !fileExists(packageJsonPath)) {
    if (!fileExists(packageJsonPath)) fail(`package file missing: ${packageJsonPath}`);
    return;
  }

  const packageJson = readJson(packageJsonPath);
  if (!packageJson) return;

  const script = packageJson.scripts?.['tauri:scaffold:plan'];
  if (typeof script === 'string' && script.includes('scripts/tauri-scaffold-plan.mjs')) {
    pass('package script: tauri:scaffold:plan');
  } else {
    fail('package.json must define tauri:scaffold:plan using scripts/tauri-scaffold-plan.mjs');
  }

  const packetScriptName = getNpmRunScriptName(plan.approvalPacketCommand ?? '');
  if (packetScriptName) {
    if (typeof packageJson.scripts?.[packetScriptName] === 'string') {
      pass(`approval packet package script exists: ${packetScriptName}`);
    } else {
      fail(`approval packet package script missing: ${packetScriptName}`);
    }
  }

  const decisionScriptName = getNpmRunScriptName(plan.approvalDecisionCommand ?? '');
  if (decisionScriptName) {
    if (typeof packageJson.scripts?.[decisionScriptName] === 'string') {
      pass(`approval decision package script exists: ${decisionScriptName}`);
    } else {
      fail(`approval decision package script missing: ${decisionScriptName}`);
    }
  }

  const decisionJsonScriptName = getNpmRunScriptName(plan.approvalDecisionJsonCommand ?? '');
  if (decisionJsonScriptName) {
    if (typeof packageJson.scripts?.[decisionJsonScriptName] === 'string') {
      pass(`approval decision JSON package script exists: ${decisionJsonScriptName}`);
    } else {
      fail(`approval decision JSON package script missing: ${decisionJsonScriptName}`);
    }
  }

  const gateScriptName = getNpmRunScriptName(plan.approvalGateCommand ?? '');
  if (gateScriptName) {
    if (typeof packageJson.scripts?.[gateScriptName] === 'string') {
      pass(`approval gate package script exists: ${gateScriptName}`);
    } else {
      fail(`approval gate package script missing: ${gateScriptName}`);
    }
  }

  for (const gate of plan.preApprovalGates ?? []) {
    const scriptName = getNpmRunScriptName(gate);
    if (scriptName && typeof packageJson.scripts?.[scriptName] === 'string') {
      pass(`pre-approval package script exists: ${scriptName}`);
    } else if (scriptName) {
      fail(`pre-approval package script missing: ${scriptName}`);
    }
  }

  for (const step of plan.postApprovalRunbook ?? []) {
    const scriptName = getNpmRunScriptName(step);
    if (!scriptName) continue;

    if (
      typeof packageJson.scripts?.[scriptName] === 'string' ||
      typeof plan.packageChanges?.scripts?.[scriptName] === 'string'
    ) {
      pass(`post-approval package script exists or planned: ${scriptName}`);
    } else {
      fail(`post-approval package script missing or unplanned: ${scriptName}`);
    }
  }
}

function getNpmRunScriptName(command) {
  const match = command.match(/^npm run ([^\s]+)/);
  return match?.[1] ?? null;
}

function checkDesktopSmokeManifestCoverage(plan) {
  if (!plan || !isStringArray(plan.desktopSmoke)) {
    return;
  }

  const manifest = readJson(desktopSmokeManifestPath);
  if (!manifest) {
    return;
  }

  const manifestTokens = collectDesktopSmokeManifestTokens(manifest);
  if (manifestTokens.length === 0) {
    fail(`${desktopSmokeManifestPath} must contain desktop smoke required evidence tokens or assertions`);
    return;
  }

  for (const smoke of plan.desktopSmoke) {
    if (manifestTokens.some((token) => coversDesktopSmoke(token, smoke))) {
      pass(`desktop smoke manifest covers: ${smoke}`);
    } else {
      fail(`desktopSmoke entry missing from ${desktopSmokeManifestPath}: ${smoke}`);
    }
  }
}

function collectDesktopSmokeManifestTokens(manifest) {
  const tokens = [];

  if (!Array.isArray(manifest?.suites)) {
    fail(`${desktopSmokeManifestPath} must contain suites`);
    return tokens;
  }

  for (const [suiteIndex, suite] of manifest.suites.entries()) {
    if (!Array.isArray(suite?.scenarios)) {
      fail(`${desktopSmokeManifestPath}.suites[${suiteIndex}].scenarios must be an array`);
      continue;
    }

    for (const [scenarioIndex, scenario] of suite.scenarios.entries()) {
      collectDesktopSmokeTokenArray(
        tokens,
        scenario?.requiredEvidenceTokens,
        `${desktopSmokeManifestPath}.suites[${suiteIndex}].scenarios[${scenarioIndex}].requiredEvidenceTokens`,
      );
      collectDesktopSmokeTokenArray(
        tokens,
        scenario?.assertions,
        `${desktopSmokeManifestPath}.suites[${suiteIndex}].scenarios[${scenarioIndex}].assertions`,
      );
    }
  }

  return tokens;
}

function collectDesktopSmokeTokenArray(tokens, value, label) {
  if (!isStringArray(value)) {
    fail(`${label} must be a string array`);
    return;
  }

  tokens.push(...value);
}

function coversDesktopSmoke(manifestToken, planSmoke) {
  const token = normalizeDesktopSmoke(manifestToken);
  const smoke = normalizeDesktopSmoke(planSmoke);
  return token.includes(smoke) || smoke.includes(token);
}

function normalizeDesktopSmoke(text) {
  return text.replace(/[`'".]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function printResults() {
  console.log('Topos Tauri scaffold plan');
  console.log(`plan: ${planPath}`);

  for (const message of passes) {
    console.log(`ok  ${message}`);
  }

  for (const message of failures) {
    console.error(`fail ${message}`);
  }
}

const plan = readJson(planPath);
validatePlan(plan);
checkDocs(plan);
checkPackageScript(plan);
checkDesktopSmokeManifestCoverage(plan);

if (failures.length === 0 && listFiles) {
  console.log(JSON.stringify(plan.scaffoldFiles, null, 2));
} else if (failures.length === 0 && listPackageChanges) {
  console.log(JSON.stringify(plan.packageChanges, null, 2));
} else if (failures.length === 0 && listPostApprovalRunbook) {
  console.log(JSON.stringify(plan.postApprovalRunbook, null, 2));
} else {
  printResults();
}

if (failures.length > 0) {
  process.exit(1);
}
