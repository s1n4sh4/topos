#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import process from 'node:process';

const planPath = getArgValue('--plan') ?? 'TAURI_SCAFFOLD_PLAN.json';
const templateRoot = getArgValue('--template-root') ?? 'templates/tauri-scaffold';
const targetRoot = getArgValue('--target') ?? '.';
const shouldApply = process.argv.includes('--apply');
const shouldList = process.argv.includes('--list');
const approvalToken = getArgValue('--approval-token');
const requiredApprovalToken = 'APPLY_TAURI_SCAFFOLD';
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
    } else {
      fail(`template missing: ${templatePath}`);
    }
  }

  return rows;
}

function checkPackageChanges(plan) {
  if (!isRecord(plan?.packageChanges)) {
    fail(`${planPath} must include packageChanges`);
    return;
  }

  for (const section of ['dependencies', 'devDependencies', 'scripts']) {
    const entries = plan.packageChanges[section];
    if (!isRecord(entries) || Object.keys(entries).length === 0) {
      fail(`packageChanges.${section} must be a non-empty object`);
      continue;
    }

    for (const name of Object.keys(entries)) {
      pass(`package change planned: ${section}.${name}`);
    }
  }
}

function applyRows(rows) {
  if (approvalToken !== requiredApprovalToken) {
    fail(`--apply requires --approval-token ${requiredApprovalToken}`);
    return;
  }

  const blocked = rows.filter((row) => row.destinationExists);
  if (blocked.length > 0) {
    for (const row of blocked) {
      fail(`destination already exists: ${row.destinationPath}`);
    }
    return;
  }

  for (const row of rows) {
    if (!row.templateExists) continue;
    mkdirSync(dirname(row.destinationPath), { recursive: true });
    writeFileSync(row.destinationPath, readText(row.templatePath));
    pass(`wrote scaffold file: ${row.destinationPath}`);
  }
}

function printResults(rows, plan) {
  console.log('Tessera Tauri scaffold materialize');
  console.log(`plan: ${planPath}`);
  console.log(`template root: ${templateRoot}`);
  console.log(`target root: ${targetRoot}`);
  console.log(shouldApply ? 'mode: apply' : 'mode: dry-run');

  for (const row of rows) {
    console.log(`file ${row.path}`);
    console.log(`  from: ${row.templatePath}`);
    console.log(`  to:   ${row.destinationPath}`);
    console.log(`  destination exists: ${row.destinationExists ? 'yes' : 'no'}`);
  }

  const packageChanges = isRecord(plan?.packageChanges) ? plan.packageChanges : {};
  for (const section of ['dependencies', 'devDependencies', 'scripts']) {
    for (const [name, value] of Object.entries(packageChanges[section] ?? {})) {
      console.log(`package ${section}.${name}: ${value}`);
    }
  }

  if (!shouldApply) {
    console.log(`dry-run only; use --apply --approval-token ${requiredApprovalToken} to write scaffold files`);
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
checkPackageChanges(plan);

if (failures.length === 0 && shouldApply) {
  applyRows(rows);
}

if (failures.length === 0 && shouldList) {
  console.log(JSON.stringify(rows, null, 2));
} else {
  printResults(rows, plan);
}

if (failures.length > 0) {
  process.exit(1);
}
