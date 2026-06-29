#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import process from 'node:process';

const planPath = getArgValue('--plan') ?? 'TAURI_SCAFFOLD_PLAN.json';
const templateRoot = getArgValue('--template-root') ?? 'templates/tauri-scaffold';
const targetRoot = getArgValue('--target') ?? '.';
const packagePath = join(targetRoot, 'package.json');
const shouldApply = process.argv.includes('--apply');
const shouldCheckApplyTarget = process.argv.includes('--check-apply-target');
const shouldList = process.argv.includes('--list');
const approvalToken = getArgValue('--approval-token');
const requiredApprovalToken = 'APPLY_TAURI_SCAFFOLD';
const requiredApprovalGateCommand = 'npm run tauri:approval:gate';
const requiredPostApprovalRunbookPrefix = [
  'npm run tauri:approval:ready',
  'npm run tauri:scaffold:apply-preflight',
  `npm run tauri:scaffold:materialize -- --apply --approval-token ${requiredApprovalToken}`,
];
const failures = [];
const passes = [];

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
  if (!fileExists(path)) {
    fail(`File missing: ${path}`);
    return null;
  }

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

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.length > 0;
}

function createMaterializationPlan(plan) {
  if (!isRecord(plan) || !Array.isArray(plan.scaffoldFiles)) {
    fail(`${planPath} must include scaffoldFiles`);
    return [];
  }

  const rows = [];
  for (const file of plan.scaffoldFiles) {
    if (!isRecord(file) || !isNonEmptyString(file.path)) {
      fail('Each scaffold file must include a path');
      continue;
    }
    if (!isSafeRelativePath(file.path)) {
      fail(`unsafe scaffold file path: ${file.path}`);
      continue;
    }

    const templatePath = join(templateRoot, file.path);
    const destinationPath = join(targetRoot, file.path);
    const templateExists = fileExists(templatePath);
    const destinationExists = existsSync(destinationPath);

    rows.push({
      path: file.path,
      templatePath,
      destinationPath,
      templateExists,
      destinationExists,
    });

    if (templateExists) {
      pass(`template ready: ${templatePath}`);
      checkTemplateRequiredTokens(file, templatePath);
    } else {
      fail(`template missing: ${templatePath}`);
    }
  }

  return rows;
}

function isSafeRelativePath(value) {
  if (!isNonEmptyString(value)) return false;
  if (value.startsWith('/') || value.includes('\\')) return false;

  const parts = value.split('/');
  return parts.every((part) => part.length > 0 && part !== '.' && part !== '..');
}

function checkTemplateRequiredTokens(file, templatePath) {
  if (!Array.isArray(file.requiredTokens) || file.requiredTokens.length === 0) {
    fail(`scaffold file must include requiredTokens: ${file.path}`);
    return;
  }

  const text = readText(templatePath);
  for (const token of file.requiredTokens) {
    if (!isNonEmptyString(token)) {
      fail(`scaffold file required token must be a non-empty string: ${file.path}`);
      continue;
    }

    if (text.includes(token)) {
      pass(`template required token: ${file.path} contains ${token}`);
    } else {
      fail(`template missing required token: ${templatePath} -> ${token}`);
    }
  }
}

function checkPackageChanges(plan) {
  if (!isRecord(plan?.packageChanges)) {
    fail(`${planPath} must include packageChanges`);
    return null;
  }

  const packageRows = [];
  for (const section of ['dependencies', 'devDependencies', 'scripts']) {
    const entries = plan.packageChanges[section];
    if (!isRecord(entries) || Object.keys(entries).length === 0) {
      fail(`packageChanges.${section} must be a non-empty object`);
      continue;
    }

    for (const name of Object.keys(entries)) {
      pass(`package change planned: ${section}.${name}`);
      packageRows.push({
        section,
        name,
        value: entries[name],
      });
    }
  }

  return packageRows;
}

function readTargetPackageJson() {
  if (!fileExists(packagePath)) {
    fail(`target package.json missing: ${packagePath}`);
    return null;
  }

  return readJson(packagePath);
}

function checkPackageApplyBoundary(packageJson, packageRows) {
  if (!isRecord(packageJson)) return;

  for (const row of packageRows) {
    const section = packageJson[row.section];
    if (!isRecord(section) || section[row.name] === undefined) {
      continue;
    }

    if (section[row.name] === row.value) {
      fail(`planned package entry already exists before scaffold apply: ${row.section}.${row.name}`);
    } else {
      fail(`package ${row.section}.${row.name} already exists with a different value`);
    }
  }
}

function checkExistingDestinationMatchesTemplate(row) {
  if (!row.destinationExists || !row.templateExists) return;

  if (!fileExists(row.destinationPath)) {
    fail(`destination is not a file: ${row.destinationPath}`);
    return;
  }

  if (readText(row.destinationPath) === readText(row.templatePath)) {
    pass(`destination matches template: ${row.destinationPath}`);
  } else {
    fail(`destination differs from template: ${row.destinationPath}`);
  }
}

function checkExistingPackageValues(packageJson, packageRows) {
  if (!isRecord(packageJson)) return;

  for (const row of packageRows) {
    const section = packageJson[row.section];
    if (!isRecord(section) || section[row.name] === undefined) {
      continue;
    }

    if (section[row.name] === row.value) {
      pass(`package matches plan: ${row.section}.${row.name}`);
    } else {
      fail(`package ${row.section}.${row.name} already exists with a different value`);
    }
  }
}

function applyPackageChanges(packageJson, packageRows) {
  if (!isRecord(packageJson)) return;

  for (const row of packageRows) {
    if (!isRecord(packageJson[row.section])) {
      packageJson[row.section] = {};
    }
    packageJson[row.section][row.name] = row.value;
    pass(`wrote package change: ${row.section}.${row.name}`);
  }

  writeFileSync(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`);
}

function applyRows(rows, packageRows, packageJson) {
  if (approvalToken !== requiredApprovalToken) {
    fail(`--apply requires --approval-token ${requiredApprovalToken}`);
    return;
  }

  checkApplyReadiness(rows, packageRows, packageJson);
  if (failures.length > 0) return;

  for (const row of rows) {
    if (!row.templateExists) continue;
    mkdirSync(dirname(row.destinationPath), { recursive: true });
    writeFileSync(row.destinationPath, readText(row.templatePath));
    pass(`wrote scaffold file: ${row.destinationPath}`);
  }

  applyPackageChanges(packageJson, packageRows);
}

function checkApplyReadiness(rows, packageRows, packageJson) {
  checkApprovalApplyContract(plan);
  if (failures.length > 0) return;

  const applyBranchName = isNonEmptyString(plan?.applyBranchName)
    ? plan.applyBranchName
    : null;
  checkGitApplyBoundary(applyBranchName);
  if (failures.length > 0) return;

  const blocked = rows.filter((row) => row.destinationExists);
  if (blocked.length > 0) {
    for (const row of blocked) {
      fail(`destination already exists: ${row.destinationPath}`);
    }
    return;
  }

  checkPackageApplyBoundary(packageJson, packageRows);
}

function checkApprovalApplyContract(value) {
  if (!isRecord(value)) return;

  if (value.approvalRequired === true) {
    pass('approvalRequired remains true before scaffold apply');
  } else {
    fail('approvalRequired must remain true before scaffold apply');
  }

  if (value.approvalGateCommand === requiredApprovalGateCommand) {
    pass(`approval gate command required before scaffold apply: ${requiredApprovalGateCommand}`);
  } else {
    fail(`approvalGateCommand must be ${requiredApprovalGateCommand} before scaffold apply`);
  }

  if (Array.isArray(value.preApprovalGates) && value.preApprovalGates.includes(requiredApprovalGateCommand)) {
    pass(`preApprovalGates include approval gate before scaffold apply: ${requiredApprovalGateCommand}`);
  } else {
    fail(`preApprovalGates must include ${requiredApprovalGateCommand} before scaffold apply`);
  }

  if (!Array.isArray(value.postApprovalRunbook)) {
    fail('postApprovalRunbook must list the checked post-approval scaffold steps before scaffold apply');
    return;
  }

  for (const [index, expected] of requiredPostApprovalRunbookPrefix.entries()) {
    if (value.postApprovalRunbook[index] === expected) {
      pass(`post-approval apply runbook step ${index + 1}: ${expected}`);
    } else {
      fail(`postApprovalRunbook[${index}] must be ${expected} before scaffold apply`);
    }
  }
}

function checkGitApplyBoundary(applyBranchName) {
  const inside = spawnSync('git', ['rev-parse', '--is-inside-work-tree'], {
    cwd: targetRoot,
    encoding: 'utf8',
  });

  if (inside.error || inside.status !== 0 || inside.stdout.trim() !== 'true') {
    pass('target is not a git worktree; clean-worktree and branch checks skipped');
    return;
  }

  checkApplyBranch(applyBranchName);
  checkCleanGitWorktree();
}

function checkApplyBranch(applyBranchName) {
  const branch = spawnSync('git', ['branch', '--show-current'], {
    cwd: targetRoot,
    encoding: 'utf8',
  });

  if (branch.error || branch.status !== 0) {
    fail(`could not inspect target git branch: ${formatError(branch.error ?? branch.stderr)}`);
    return;
  }

  const currentBranch = branch.stdout.trim();
  if (currentBranch.length === 0) {
    fail('target git worktree must be on a named branch before scaffold apply');
    return;
  }

  if (applyBranchName && currentBranch !== applyBranchName) {
    fail(`target git branch must be ${applyBranchName} before scaffold apply (current: ${currentBranch})`);
    return;
  }

  pass(`target git branch allowed for scaffold apply: ${currentBranch}`);
}

function checkCleanGitWorktree() {
  const status = spawnSync('git', ['status', '--porcelain=v1', '--untracked-files=all'], {
    cwd: targetRoot,
    encoding: 'utf8',
  });

  if (status.error || status.status !== 0) {
    fail(`could not inspect target git worktree: ${formatError(status.error ?? status.stderr)}`);
    return;
  }

  const changed = status.stdout.trim();
  if (changed.length > 0) {
    fail('target git worktree must be clean before scaffold apply');
  } else {
    pass('target git worktree clean before scaffold apply');
  }
}

function printResults(rows, packageRows) {
  console.log('Topos Tauri scaffold materialize');
  console.log(`plan: ${planPath}`);
  console.log(`template root: ${templateRoot}`);
  console.log(`target root: ${targetRoot}`);
  console.log(`package: ${packagePath}`);
  console.log(shouldApply ? 'mode: apply' : shouldCheckApplyTarget ? 'mode: apply-preflight' : 'mode: dry-run');

  for (const row of rows) {
    console.log(`file ${row.path}`);
    console.log(`  from: ${row.templatePath}`);
    console.log(`  to:   ${row.destinationPath}`);
    console.log(`  destination exists: ${row.destinationExists ? 'yes' : 'no'}`);
  }

  for (const row of packageRows) {
    console.log(`package ${row.section}.${row.name}: ${row.value}`);
  }

  if (shouldCheckApplyTarget) {
    console.log('apply-preflight only; no scaffold files or package.json changes were written');
  } else if (!shouldApply) {
    console.log(`dry-run only; use --apply --approval-token ${requiredApprovalToken} to write scaffold files and package.json changes`);
  }

  for (const message of passes) {
    console.log(`ok  ${message}`);
  }

  for (const message of failures) {
    console.error(`fail ${message}`);
  }
}

const plan = readJson(planPath);
const rows = createMaterializationPlan(plan);
const packageRows = checkPackageChanges(plan) ?? [];
const targetPackageJson = fileExists(packagePath) ? readJson(packagePath) : null;

if (shouldApply && shouldCheckApplyTarget) {
  fail('--check-apply-target cannot be combined with --apply');
}

if (shouldList && (shouldApply || shouldCheckApplyTarget)) {
  fail('--list cannot be combined with --apply or --check-apply-target');
}

if (failures.length === 0 && !shouldApply && !shouldCheckApplyTarget) {
  for (const row of rows) {
    checkExistingDestinationMatchesTemplate(row);
  }
  checkExistingPackageValues(targetPackageJson, packageRows);
}

if (failures.length === 0 && (shouldApply || shouldCheckApplyTarget)) {
  const packageJson = targetPackageJson ?? readTargetPackageJson();
  if (failures.length === 0) {
    if (shouldApply) {
      applyRows(rows, packageRows, packageJson);
    } else {
      checkApplyReadiness(rows, packageRows, packageJson);
    }
  }
}

if (failures.length === 0 && shouldList) {
  console.log(JSON.stringify(rows, null, 2));
} else {
  printResults(rows, packageRows);
}

if (failures.length > 0) {
  process.exit(1);
}
