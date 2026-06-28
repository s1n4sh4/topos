#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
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
