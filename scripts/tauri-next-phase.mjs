#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const planPath = argValue('--plan') ?? 'TAURI_SCAFFOLD_PLAN.json';
const packageJsonPath = argValue('--package') ?? 'package.json';
const packageLockPath = argValue('--package-lock') ?? 'package-lock.json';
const scaffoldDir = argValue('--scaffold-dir') ?? 'src-tauri';
const outputJson = process.argv.includes('--json');
const approvalStatusScript = join(scriptDir, 'tauri-approval-status.mjs');

const statusResult = runApprovalStatusJson();
const status = parseJson(statusResult.stdout, 'approval status JSON');
const plan = readJson(planPath);
const summary = createSummary(status, plan);

if (outputJson) {
  console.log(JSON.stringify(summary, null, 2));
} else {
  printSummary(summary);
}

if (statusResult.status !== 0 || summary.failures.length > 0) {
  process.exit(statusResult.status || 1);
}

function runApprovalStatusJson() {
  const args = [
    approvalStatusScript,
    '--json',
    '--plan',
    planPath,
    '--package',
    packageJsonPath,
    '--package-lock',
    packageLockPath,
    '--scaffold-dir',
    scaffoldDir,
  ];
  const result = spawnSync(process.execPath, args, {
    cwd: process.cwd(),
    encoding: 'utf8',
  });

  if (result.error) {
    console.error(`could not run approval status: ${formatError(result.error)}`);
    process.exit(1);
  }

  if (result.stderr) process.stderr.write(result.stderr);
  return result;
}

function createSummary(value, planValue) {
  const applyReadiness = isRecord(value?.applyReadiness) ? value.applyReadiness : {};
  const statusValue = typeof value?.status === 'string' ? value.status : 'unknown';
  const currentBranch = nullableString(applyReadiness.currentBranch);
  const requiredApplyBranch = nullableString(applyReadiness.requiredBranch);
  const branchMatchesRequired = applyReadiness.branchMatchesRequired === true;
  const worktreeClean = applyReadiness.worktreeClean === true;
  const scaffoldPresent = applyReadiness.hasScaffold === true || statusValue === 'scaffold-present';
  const preScaffold = statusValue === 'waiting-for-explicit-approval' && !scaffoldPresent;
  const canApplyHere = preScaffold && branchMatchesRequired && worktreeClean;
  const mode = scaffoldPresent
    ? 'desktop-smoke'
    : canApplyHere
      ? 'apply-branch-ready'
      : 'read-only-handoff';
  const nextCommand = scaffoldPresent
    ? 'npm run tauri:gate'
    : canApplyHere
      ? nullableString(value?.approvalDecisionCommand) ?? 'npm run tauri:approval:decision'
      : nullableString(value?.nextStep?.gateCommand) ?? 'npm run tauri:gate';
  const runbook = isStringArray(planValue?.postApprovalRunbook) ? planValue.postApprovalRunbook : [];

  return {
    status: statusValue,
    mode,
    currentBranch,
    requiredApplyBranch,
    branchMatchesRequired,
    worktreeClean: booleanOrNull(applyReadiness.worktreeClean),
    scaffoldPresent,
    canApplyHere,
    nextCommand,
    approvalDecisionCommand: nullableString(value?.approvalDecisionCommand),
    approvalCommand: nullableString(value?.approvalCommand),
    postApprovalRunbook: runbook,
    note: nextPhaseNote({
      scaffoldPresent,
      canApplyHere,
      currentBranch,
      requiredApplyBranch,
    }),
    failures: Array.isArray(value?.failures) ? value.failures.filter((item) => typeof item === 'string') : [],
  };
}

function nextPhaseNote({ scaffoldPresent, canApplyHere, currentBranch, requiredApplyBranch }) {
  if (scaffoldPresent) {
    return 'Real scaffold is present; run the promotion gate, launch the desktop shell, and validate desktop smoke results.';
  }

  if (canApplyHere) {
    return 'Current branch is the configured apply branch; run the read-only approval decision before requesting explicit scaffold approval.';
  }

  if (requiredApplyBranch && currentBranch && currentBranch !== requiredApplyBranch) {
    return `Read-only handoff only on this branch; real scaffold apply must run from ${requiredApplyBranch}.`;
  }

  return 'Read-only handoff only until the configured apply branch is clean and explicit scaffold approval is granted.';
}

function printSummary(value) {
  console.log('Topos Tauri next phase bridge');
  console.log(`status: ${value.status}`);
  console.log(`mode: ${value.mode}`);
  console.log(`current branch: ${formatNullable(value.currentBranch)}`);
  console.log(`required apply branch: ${formatNullable(value.requiredApplyBranch)}`);
  console.log(`branch may apply now: ${value.canApplyHere ? 'yes' : 'no'}`);
  console.log(`next command: ${value.nextCommand}`);
  if (value.approvalDecisionCommand) {
    console.log(`approval decision command: ${value.approvalDecisionCommand}`);
  }
  if (value.approvalCommand) {
    console.log(`approval command after explicit approval: ${value.approvalCommand}`);
  }
  console.log(`note: ${value.note}`);

  if (value.postApprovalRunbook.length > 0) {
    console.log('');
    console.log('Post-approval runbook:');
    value.postApprovalRunbook.forEach((step, index) => {
      console.log(`${index + 1}. ${step}`);
    });
  }

  for (const failure of value.failures) {
    console.error(`fail ${failure}`);
  }
}

function argValue(flag) {
  const index = process.argv.indexOf(flag);
  if (index === -1) return null;
  return process.argv[index + 1] ?? null;
}

function readJson(path) {
  if (!fileExists(path)) return null;
  return parseJson(readFileSync(path, 'utf8'), path);
}

function parseJson(text, label) {
  try {
    return JSON.parse(text);
  } catch (error) {
    console.error(`${label} is not valid JSON: ${formatError(error)}`);
    process.exit(1);
  }
}

function fileExists(path) {
  return existsSync(path) && statSync(path).isFile();
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value) {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function nullableString(value) {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function booleanOrNull(value) {
  if (value === true) return true;
  if (value === false) return false;
  return null;
}

function formatNullable(value) {
  return typeof value === 'string' && value.length > 0 ? value : 'unknown';
}

function formatError(error) {
  return error instanceof Error ? error.message : String(error);
}
