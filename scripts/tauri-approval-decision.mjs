#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import process from 'node:process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptDir, '..');
const targetRoot = resolve(argValue('--target') ?? process.cwd());
const planPath = argValue('--plan') ?? 'TAURI_SCAFFOLD_PLAN.json';
const packageJsonPath = argValue('--package') ?? 'package.json';
const packageLockPath = argValue('--package-lock') ?? 'package-lock.json';
const scaffoldDir = argValue('--scaffold-dir') ?? 'src-tauri';
const templateRoot = resolve(argValue('--template-root') ?? join(repoRoot, 'templates/tauri-scaffold'));

const approvalStatusScript = join(scriptDir, 'tauri-approval-status.mjs');
const scaffoldMaterializeScript = join(scriptDir, 'tauri-scaffold-materialize.mjs');

const steps = [
  {
    name: 'approval ready',
    args: [
      approvalStatusScript,
      '--require-apply-ready',
      '--plan',
      planPath,
      '--package',
      packageJsonPath,
      '--package-lock',
      packageLockPath,
      '--scaffold-dir',
      scaffoldDir,
    ],
  },
  {
    name: 'apply preflight',
    args: [
      scaffoldMaterializeScript,
      '--check-apply-target',
      '--plan',
      planPath,
      '--template-root',
      templateRoot,
      '--target',
      '.',
    ],
  },
  {
    name: 'approval packet',
    args: [
      approvalStatusScript,
      '--print-packet',
      '--plan',
      planPath,
      '--package',
      packageJsonPath,
      '--package-lock',
      packageLockPath,
      '--scaffold-dir',
      scaffoldDir,
    ],
  },
];

console.log('Topos Tauri approval decision check');
console.log(`target: ${targetRoot}`);
console.log('mode: read-only');

const readOnlyBefore = inspectReadOnlyState();

for (const step of steps) {
  console.log('');
  console.log(`> ${step.name}: ${formatCommand(process.execPath, step.args)}`);
  const result = spawnSync(process.execPath, step.args, {
    cwd: targetRoot,
    encoding: 'utf8',
  });

  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);

  if (result.error || result.status !== 0) {
    const detail = result.error instanceof Error ? `: ${result.error.message}` : '';
    console.error(`approval decision failed at: ${step.name}${detail}`);
    process.exit(result.status ?? 1);
  }
}

const readOnlyFailures = compareReadOnlyState(readOnlyBefore, inspectReadOnlyState());
if (readOnlyFailures.length > 0) {
  for (const failure of readOnlyFailures) {
    console.error(failure);
  }
  console.error('approval decision failed: read-only boundary was violated');
  process.exit(1);
}

console.log('');
console.log(
  'ok read-only guard: target git status, scaffold plan, approval checklist, package files, and planned scaffold files unchanged',
);
console.log('');
console.log('approval decision check passed; explicit approval is still required before scaffold apply');

function argValue(flag) {
  const index = process.argv.indexOf(flag);
  if (index === -1) return null;
  return process.argv[index + 1] ?? null;
}

function formatCommand(command, args) {
  return [command, ...args].map(formatArg).join(' ');
}

function formatArg(value) {
  return /\s/.test(value) ? JSON.stringify(value) : value;
}

function inspectReadOnlyState() {
  const planFile = resolve(targetRoot, planPath);
  const plan = readJsonIfExists(planFile);

  return {
    gitStatus: inspectGitStatus(),
    planText: readIfExists(planFile),
    approvalChecklistText: readApprovalChecklistIfExists(plan),
    packageJsonText: readIfExists(resolve(targetRoot, packageJsonPath)),
    packageLockText: readIfExists(resolve(targetRoot, packageLockPath)),
    plannedScaffoldFiles: collectPlannedScaffoldFileStates(plan),
  };
}

function inspectGitStatus() {
  const inside = spawnSync('git', ['rev-parse', '--is-inside-work-tree'], {
    cwd: targetRoot,
    encoding: 'utf8',
  });

  if (inside.status !== 0 || inside.stdout.trim() !== 'true') {
    return null;
  }

  const status = spawnSync('git', ['status', '--porcelain=v1', '--untracked-files=all'], {
    cwd: targetRoot,
    encoding: 'utf8',
  });

  return status.status === 0 ? status.stdout : null;
}

function collectPlannedScaffoldFileStates(plan) {
  if (!plan || !Array.isArray(plan.scaffoldFiles)) {
    return [];
  }

  return plan.scaffoldFiles
    .filter((file) => isRecord(file) && typeof file.path === 'string')
    .map((file) => ({
      path: file.path,
      exists: existsSync(resolve(targetRoot, file.path)),
    }));
}

function compareReadOnlyState(before, after) {
  const failures = [];

  if (before.gitStatus !== null && after.gitStatus !== null && before.gitStatus !== after.gitStatus) {
    failures.push('approval decision read-only violation: target git status changed');
  }

  if (before.planText !== after.planText) {
    failures.push(`approval decision read-only violation: ${planPath} changed`);
  }

  if (before.approvalChecklistText !== after.approvalChecklistText) {
    failures.push('approval decision read-only violation: approval checklist changed');
  }

  if (before.packageJsonText !== after.packageJsonText) {
    failures.push(`approval decision read-only violation: ${packageJsonPath} changed`);
  }

  if (before.packageLockText !== after.packageLockText) {
    failures.push(`approval decision read-only violation: ${packageLockPath} changed`);
  }

  const beforeFiles = new Map(before.plannedScaffoldFiles.map((file) => [file.path, file.exists]));
  for (const file of after.plannedScaffoldFiles) {
    if (beforeFiles.has(file.path) && beforeFiles.get(file.path) !== file.exists) {
      failures.push(`approval decision read-only violation: planned scaffold file state changed: ${file.path}`);
    }
  }

  return failures;
}

function readApprovalChecklistIfExists(plan) {
  if (!plan || typeof plan.approvalChecklist !== 'string') {
    return null;
  }

  return readIfExists(resolve(targetRoot, plan.approvalChecklist));
}

function readIfExists(path) {
  return existsSync(path) ? readFileSync(path, 'utf8') : null;
}

function readJsonIfExists(path) {
  if (!existsSync(path)) {
    return null;
  }

  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
