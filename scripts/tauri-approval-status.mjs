#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import process from 'node:process';

const planPath = argValue('--plan') ?? 'TAURI_SCAFFOLD_PLAN.json';
const packageJsonPath = argValue('--package') ?? 'package.json';
const packageLockPath = argValue('--package-lock') ?? 'package-lock.json';
const scaffoldDir = argValue('--scaffold-dir') ?? 'src-tauri';
const outputJson = process.argv.includes('--json');
const printPacket = process.argv.includes('--print-packet');
const requireApplyReady = process.argv.includes('--require-apply-ready');
const approvalCommand = 'npm run tauri:scaffold:materialize -- --apply --approval-token APPLY_TAURI_SCAFFOLD';
const applyPreflightCommand = 'npm run tauri:scaffold:apply-preflight';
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

const failures = [];
const passes = [];

const plan = readJson(planPath);
const packageJson = readJson(packageJsonPath);
const hasScaffold = dirExists(scaffoldDir);
const gitState = inspectGitState();
const applyReadiness = getApplyReadiness(plan, gitState);
const status = hasScaffold ? 'scaffold-present' : 'waiting-for-explicit-approval';
const nextStep = getNextStep(status);

validatePlan(plan);
validateApprovalChecklist(plan);
validatePreApprovalScripts(plan, packageJson);
validateApprovalCommandScripts(plan, packageJson);
validateBoundary(plan, packageJson);
if (requireApplyReady) validateApplyReady();

if (outputJson) {
  console.log(
    JSON.stringify(
      {
        status,
        approvalRequired: plan?.approvalRequired === true,
        nextStep,
        approvalCommand,
        approvalPacketCommand: approvalPacketCommandName(),
        approvalDecisionCommand: approvalDecisionCommandName(),
        approvalDecisionJsonCommand: approvalDecisionJsonCommandName(),
        approvalGateCommand: approvalGateCommandName(),
        applyReadiness,
        applyBranchName: typeof plan?.applyBranchName === 'string' ? plan.applyBranchName : null,
        scaffoldDir,
        preApprovalGates: Array.isArray(plan?.preApprovalGates) ? plan.preApprovalGates : [],
        passes,
        failures,
      },
      null,
      2,
    ),
  );
} else if (printPacket && failures.length === 0) {
  printApprovalPacket();
} else {
  printResults();
}

if (failures.length > 0) {
  process.exit(1);
}

function validatePlan(value) {
  if (!isRecord(value)) {
    fail(`${planPath} must contain an object`);
    return;
  }

  if (value.schemaVersion === 1) pass('schemaVersion: 1');
  else fail('schemaVersion must be 1');

  if (value.approvalRequired === true) pass('approvalRequired: true');
  else fail('approvalRequired must be true before scaffold approval');

  if (typeof value.approvalChecklist === 'string' && value.approvalChecklist.length > 0) {
    pass(`approval checklist: ${value.approvalChecklist}`);
  } else {
    fail('approvalChecklist must be a non-empty string');
  }

  if (typeof value.approvalPacketCommand === 'string' && value.approvalPacketCommand.length > 0) {
    pass(`approval packet command: ${value.approvalPacketCommand}`);
    validateNpmRunCommand(value.approvalPacketCommand, 'approvalPacketCommand');
  } else {
    fail('approvalPacketCommand must be a non-empty string');
  }

  if (typeof value.approvalDecisionCommand === 'string' && value.approvalDecisionCommand.length > 0) {
    pass(`approval decision command: ${value.approvalDecisionCommand}`);
    validateNpmRunCommand(value.approvalDecisionCommand, 'approvalDecisionCommand');
  } else {
    fail('approvalDecisionCommand must be a non-empty string');
  }

  if (typeof value.approvalDecisionJsonCommand === 'string' && value.approvalDecisionJsonCommand.length > 0) {
    pass(`approval decision JSON command: ${value.approvalDecisionJsonCommand}`);
    validateNpmRunCommand(value.approvalDecisionJsonCommand, 'approvalDecisionJsonCommand');
  } else {
    fail('approvalDecisionJsonCommand must be a non-empty string');
  }

  if (typeof value.approvalGateCommand === 'string' && value.approvalGateCommand.length > 0) {
    pass(`approval gate command: ${value.approvalGateCommand}`);
    validateNpmRunCommand(value.approvalGateCommand, 'approvalGateCommand');
  } else {
    fail('approvalGateCommand must be a non-empty string');
  }

  if (typeof value.applyBranchName === 'string' && value.applyBranchName.length > 0) {
    pass(`apply branch name: ${value.applyBranchName}`);
  } else {
    fail('applyBranchName must be a non-empty string');
  }

  if (isStringArray(value.preApprovalGates) && value.preApprovalGates.length > 0) {
    pass(`pre-approval gates: ${value.preApprovalGates.length}`);
    validateRequiredPreApprovalGates(value);
  } else {
    fail('preApprovalGates must be a non-empty string array');
  }

  validatePackageChanges(value.packageChanges);

  validatePlannedScaffoldFiles(value.scaffoldFiles);

  validatePostApprovalRunbook(value.postApprovalRunbook);

  validateNativeCommands(value.nativeCommands);

  validateNonEmptyStringArray(value.desktopSmoke, 'desktopSmoke');

  validateNonEmptyStringArray(value.nonGoals, 'nonGoals');
}

function validateNpmRunCommand(value, label) {
  const scriptName = npmRunScriptName(value);
  if (scriptName) {
    pass(`${label} npm script: ${scriptName}`);
  } else {
    fail(`${label} must be an npm run command`);
  }
}

function validateRequiredPreApprovalGates(value) {
  validateRequiredPreApprovalGate(value, 'approvalDecisionJsonCommand', 'approval decision JSON command');
  validateRequiredPreApprovalGate(value, 'approvalGateCommand', 'approval gate');
}

function validateRequiredPreApprovalGate(value, field, label) {
  const command = value[field];
  if (typeof command !== 'string') return;

  if (value.preApprovalGates.includes(command)) {
    pass(`pre-approval gates include ${label}: ${command}`);
  } else {
    fail(`preApprovalGates must include ${field}: ${command}`);
  }
}

function validatePackageChanges(packageChanges) {
  if (!isRecord(packageChanges)) {
    fail('packageChanges must be an object');
    return;
  }

  pass('packageChanges present');
  for (const section of ['dependencies', 'devDependencies', 'scripts']) {
    const entries = packageChanges[section];
    if (!isRecord(entries) || Object.keys(entries).length === 0) {
      fail(`packageChanges.${section} must be a non-empty object`);
      continue;
    }

    for (const [name, value] of Object.entries(entries)) {
      if (!isNonEmptyString(name) || !isNonEmptyString(value)) {
        fail(`packageChanges.${section} entries must be non-empty string values`);
      } else {
        pass(`planned package change: ${section}.${name}`);
      }
    }
  }
}

function validatePlannedScaffoldFiles(scaffoldFiles) {
  if (!Array.isArray(scaffoldFiles) || scaffoldFiles.length === 0) {
    fail('scaffoldFiles must be a non-empty array');
    return;
  }

  pass(`planned scaffold files: ${scaffoldFiles.length}`);
  const seen = new Set();
  for (const file of scaffoldFiles) {
    if (!isRecord(file) || !isNonEmptyString(file.path)) {
      fail('each scaffold file must include a non-empty path');
      continue;
    }

    if (seen.has(file.path)) {
      fail(`duplicate scaffold file path: ${file.path}`);
    } else {
      seen.add(file.path);
    }

    if (isSafeRelativeSlashPath(file.path)) {
      pass(`planned scaffold path is safe: ${file.path}`);
    } else {
      fail(`planned scaffold path must be a safe relative slash path: ${file.path}`);
    }

    if (isStringArray(file.requiredTokens) && file.requiredTokens.length > 0) {
      pass(`planned scaffold required tokens: ${file.path}`);
    } else {
      fail(`planned scaffold file must include requiredTokens: ${file.path}`);
    }

    if (isNonEmptyString(file.purpose)) {
      pass(`planned scaffold purpose: ${file.path}`);
    } else {
      fail(`planned scaffold file must include purpose: ${file.path}`);
    }
  }
}

function validatePostApprovalRunbook(runbook) {
  if (!validateNonEmptyStringArray(runbook, 'postApprovalRunbook')) {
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

function validateNativeCommands(nativeCommands) {
  if (!Array.isArray(nativeCommands) || nativeCommands.length === 0) {
    fail('nativeCommands must be a non-empty array');
    return;
  }

  const names = new Set();
  for (const [index, command] of nativeCommands.entries()) {
    const label = `nativeCommands[${index}]`;
    if (!isRecord(command)) {
      fail(`${label} must be an object`);
      continue;
    }

    if (!isNonEmptyString(command.name)) {
      fail(`${label}.name must be a non-empty string`);
    } else if (names.has(command.name)) {
      fail(`duplicate native command: ${command.name}`);
    } else {
      names.add(command.name);
      pass(`native command: ${command.name}`);
    }

    if (isStringArray(command.args) && command.args.length > 0) {
      pass(`${label}.args`);
    } else {
      fail(`${label}.args must be a non-empty string array`);
    }

    if (isNonEmptyString(command.return)) {
      pass(`${label}.return`);
    } else {
      fail(`${label}.return must be a non-empty string`);
    }
  }
}

function validateNonEmptyStringArray(value, label) {
  if (isStringArray(value) && value.length > 0) {
    pass(`${label}: ${value.length}`);
    return true;
  }

  fail(`${label} must be a non-empty string array`);
  return false;
}

function validateApprovalChecklist(value) {
  if (!isRecord(value) || typeof value.approvalChecklist !== 'string') return;
  if (!fileExists(value.approvalChecklist)) {
    fail(`approval checklist missing: ${value.approvalChecklist}`);
    return;
  }

  const text = readText(value.approvalChecklist);
  pass(`approval checklist file: ${value.approvalChecklist}`);
  checkContains(text, 'explicit approval', 'approval checklist states explicit approval is required');
  checkContains(text, 'APPLY_TAURI_SCAFFOLD', 'approval token documented');
  checkContains(text, approvalCommand, 'approval apply command documented');
  if (typeof value.approvalPacketCommand === 'string') {
    checkContains(text, value.approvalPacketCommand, 'approval packet command documented');
  }
  if (typeof value.approvalDecisionCommand === 'string') {
    checkContains(text, value.approvalDecisionCommand, 'approval decision command documented');
  }
  if (typeof value.approvalDecisionJsonCommand === 'string') {
    checkContains(text, value.approvalDecisionJsonCommand, 'approval decision JSON command documented');
  }
  if (typeof value.approvalGateCommand === 'string') {
    checkContains(text, value.approvalGateCommand, 'approval gate command documented');
  }
  checkContains(text, 'git status', 'approval decision git status guard documented');
  checkContains(text, 'git branch', 'approval decision git branch/ref guard documented');
  checkContains(text, 'TAURI_SCAFFOLD_PLAN.json', 'approval decision scaffold plan guard documented');
  checkContains(text, 'approval checklist', 'approval decision checklist guard documented');
  checkContains(text, 'package.json', 'approval decision package guard documented');
  checkContains(text, 'package-lock.json', 'approval decision lockfile guard documented');
  checkContains(text, 'planned scaffold file', 'approval decision scaffold file guard documented');
  if (typeof value.applyBranchName === 'string') {
    checkContains(text, value.applyBranchName, 'approval apply branch name documented');
  }

  for (const gate of value.preApprovalGates ?? []) {
    checkContains(text, gate, `approval pre-approval gate documented: ${gate}`);
  }
}

function validatePreApprovalScripts(value, packageObject) {
  if (!isRecord(value) || !isRecord(packageObject)) return;
  const scripts = isRecord(packageObject.scripts) ? packageObject.scripts : {};

  for (const gate of value.preApprovalGates ?? []) {
    const scriptName = npmRunScriptName(gate);
    if (!scriptName) {
      fail(`pre-approval gate must be an npm run command: ${gate}`);
      continue;
    }
    if (typeof scripts[scriptName] === 'string') pass(`pre-approval package script exists: ${scriptName}`);
    else fail(`pre-approval package script missing: ${scriptName}`);
  }
}

function validateApprovalCommandScripts(value, packageObject) {
  if (!isRecord(value) || !isRecord(packageObject)) return;
  const scripts = isRecord(packageObject.scripts) ? packageObject.scripts : {};

  for (const command of approvalCommandTargets(value)) {
    const scriptName = npmRunScriptName(command.command);
    if (!scriptName) {
      continue;
    }

    if (typeof scripts[scriptName] === 'string') {
      pass(`${command.label} package script exists: ${scriptName}`);
    } else {
      fail(`${command.label} package script missing: ${scriptName}`);
    }
  }
}

function approvalCommandTargets(value) {
  return [
    {
      label: 'approval packet',
      command: typeof value.approvalPacketCommand === 'string' ? value.approvalPacketCommand : '',
    },
    {
      label: 'approval decision',
      command: typeof value.approvalDecisionCommand === 'string' ? value.approvalDecisionCommand : '',
    },
    {
      label: 'approval decision JSON',
      command: typeof value.approvalDecisionJsonCommand === 'string' ? value.approvalDecisionJsonCommand : '',
    },
    {
      label: 'approval gate',
      command: typeof value.approvalGateCommand === 'string' ? value.approvalGateCommand : '',
    },
  ];
}

function validateBoundary(value, packageObject) {
  if (!isRecord(value) || !isRecord(packageObject)) return;
  const packageChanges = isRecord(value.packageChanges) ? value.packageChanges : {};

  if (!hasScaffold) {
    pass(`${scaffoldDir}/ not present; real scaffold is still pending explicit approval`);
    rejectPlannedPackageEntriesBeforeScaffold(packageChanges, packageObject);
    rejectLockEntriesBeforeScaffold(packageChanges);
    return;
  }

  pass(`${scaffoldDir}/ present; checking scaffolded approval boundary`);
  requirePlannedPackageEntriesAfterScaffold(packageChanges, packageObject);
  requireLockEntriesAfterScaffold(packageChanges, packageObject);
  requirePlannedScaffoldFiles(value.scaffoldFiles);
}

function validateApplyReady() {
  const startFailures = failures.length;

  if (status !== 'waiting-for-explicit-approval') {
    fail('approval apply readiness requires the pre-scaffold approval boundary');
  }

  if (!applyReadiness.requiredBranch) {
    fail('approval apply readiness requires a configured apply branch');
  }

  if (applyReadiness.currentBranch !== applyReadiness.requiredBranch) {
    fail(
      `approval apply readiness requires current branch ${formatNullable(applyReadiness.requiredBranch)} (current: ${formatNullable(applyReadiness.currentBranch)})`,
    );
  }

  if (applyReadiness.worktreeClean !== true) {
    fail('approval apply readiness requires a clean git worktree');
  }

  if (applyReadiness.hasScaffold) {
    fail(`approval apply readiness requires ${scaffoldDir}/ to be absent before scaffold apply`);
  }

  if (failures.length === startFailures) {
    pass('approval apply readiness: exact branch, clean worktree, and pre-scaffold target');
  }
}

function rejectPlannedPackageEntriesBeforeScaffold(packageChanges, packageObject) {
  for (const section of ['dependencies', 'devDependencies']) {
    for (const name of Object.keys(packageChanges[section] ?? {})) {
      if (typeof packageObject[section]?.[name] === 'string') {
        fail(`planned package entry is present before scaffold approval: ${section}:${name}`);
      } else {
        pass(`pre-scaffold package boundary clear: ${section}:${name}`);
      }
    }
  }

  for (const script of Object.keys(packageChanges.scripts ?? {})) {
    if (typeof packageObject.scripts?.[script] === 'string') {
      fail(`planned Tauri script is present before scaffold approval: ${script}`);
    } else {
      pass(`pre-scaffold package script boundary clear: ${script}`);
    }
  }
}

function requirePlannedPackageEntriesAfterScaffold(packageChanges, packageObject) {
  for (const section of ['dependencies', 'devDependencies']) {
    for (const [name, spec] of Object.entries(packageChanges[section] ?? {})) {
      if (packageObject[section]?.[name] === spec) pass(`scaffold package entry: ${section}:${name}`);
      else fail(`scaffold package entry must be ${section}:${name}@${spec}`);
    }
  }

  for (const [script, command] of Object.entries(packageChanges.scripts ?? {})) {
    if (packageObject.scripts?.[script] === command) pass(`scaffold package script: ${script}`);
    else fail(`scaffold package script must be ${script}: ${command}`);
  }
}

function rejectLockEntriesBeforeScaffold(packageChanges) {
  if (!fileExists(packageLockPath)) {
    pass(`${packageLockPath} not present; lockfile boundary skipped`);
    return;
  }

  const lock = readJson(packageLockPath);
  if (!lock) return;
  const lockEntries = collectLockEntries(packageChanges, lock);
  if (lockEntries.length > 0) fail(`planned Tauri lockfile entries are present before scaffold approval: ${lockEntries.join(', ')}`);
  else pass(`${packageLockPath} has no planned Tauri entries before scaffold approval`);
}

function requireLockEntriesAfterScaffold(packageChanges, packageObject) {
  if (!fileExists(packageLockPath)) {
    fail(`${packageLockPath} must be present once ${scaffoldDir}/ exists`);
    return;
  }

  const lock = readJson(packageLockPath);
  if (!lock) return;
  const rootPackage = lock.packages?.[''];
  const lockPackages = lock.packages;
  if (!isRecord(rootPackage) || !isRecord(lockPackages)) {
    fail(`${packageLockPath} must be npm lockfile v3 with packages entries`);
    return;
  }

  for (const section of ['dependencies', 'devDependencies']) {
    for (const name of Object.keys(packageChanges[section] ?? {})) {
      if (typeof packageObject[section]?.[name] !== 'string') continue;
      if (rootPackage[section]?.[name] === packageObject[section][name]) pass(`${packageLockPath} root ${section}: ${name}`);
      else fail(`${packageLockPath} root ${section} must include ${name}`);

      if (isRecord(lockPackages[`node_modules/${name}`])) pass(`${packageLockPath} package entry: node_modules/${name}`);
      else fail(`${packageLockPath} must include node_modules/${name}`);
    }
  }
}

function requirePlannedScaffoldFiles(scaffoldFiles) {
  if (!Array.isArray(scaffoldFiles)) return;
  for (const file of scaffoldFiles) {
    if (!isRecord(file) || typeof file.path !== 'string') continue;
    if (!isSafeRelativeSlashPath(file.path)) continue;
    if (fileExists(file.path)) pass(`scaffold file: ${file.path}`);
    else fail(`scaffold file missing: ${file.path}`);
  }
}

function collectLockEntries(packageChanges, lock) {
  const entries = [];
  const rootPackage = lock.packages?.[''];
  const lockPackages = lock.packages;
  if (!isRecord(rootPackage) || !isRecord(lockPackages)) return entries;

  for (const section of ['dependencies', 'devDependencies']) {
    for (const name of Object.keys(packageChanges[section] ?? {})) {
      if (typeof rootPackage[section]?.[name] === 'string') entries.push(`${section}:${name}`);
      if (isRecord(lockPackages[`node_modules/${name}`])) entries.push(`node_modules/${name}`);
    }
  }
  return entries;
}

function checkContains(text, token, passMessage) {
  if (text.includes(token)) pass(passMessage);
  else fail(`missing approval token: ${token}`);
}

function printResults() {
  console.log('Topos Tauri scaffold approval status');
  console.log(`status: ${status}`);
  console.log(`next stage: ${nextStep.stage}`);
  console.log(`next action: ${nextStep.action}`);
  console.log(`gate command: ${nextStep.gateCommand}`);
  console.log(`explicit approval required: ${nextStep.requiresExplicitApproval ? 'yes' : 'no'}`);
  console.log(`approval command: ${approvalCommand}`);
  console.log(`approval packet command: ${approvalPacketCommandName()}`);
  console.log(`approval decision command: ${approvalDecisionCommandName()}`);
  console.log(`approval decision JSON command: ${approvalDecisionJsonCommandName()}`);
  console.log(`approval gate command: ${approvalGateCommandName()}`);
  if (typeof plan?.applyBranchName === 'string') {
    console.log(`apply branch name: ${plan.applyBranchName}`);
  }
  console.log(`apply preflight command: ${applyReadiness.preflightCommand}`);
  console.log(`required apply branch: ${formatNullable(applyReadiness.requiredBranch)}`);
  console.log(`current branch: ${formatNullable(applyReadiness.currentBranch)}`);
  console.log(`branch matches required apply branch: ${formatBoolean(applyReadiness.branchMatchesRequired)}`);
  console.log(`git worktree clean: ${formatBoolean(applyReadiness.worktreeClean)}`);
  console.log(`scaffold directory present: ${hasScaffold ? 'yes' : 'no'}`);
  printApplyBranchStateLines(applyReadiness.applyBranchState);
  if (applyReadiness.note) {
    console.log(`apply readiness note: ${applyReadiness.note}`);
  }
  if (nextStep.applyCommand) {
    console.log(`apply after approval: ${nextStep.applyCommand}`);
  }

  for (const message of passes) console.log(`ok  ${message}`);
  for (const message of failures) console.error(`fail ${message}`);
}

function printApprovalPacket() {
  console.log('# Topos Tauri Scaffold Approval Packet');
  console.log('');
  console.log(`Status: ${status}`);
  console.log(`Next stage: ${nextStep.stage}`);
  console.log(`Explicit approval required: ${nextStep.requiresExplicitApproval ? 'yes' : 'no'}`);
  console.log(`Approval checklist: ${approvalChecklistName()}`);
  console.log(`Gate command: ${nextStep.gateCommand}`);
  if (typeof plan?.applyBranchName === 'string') {
    console.log(`Apply branch: ${plan.applyBranchName}`);
  }
  console.log('');
  console.log('## Approval Packet Command');
  console.log('');
  console.log('Regenerate this approval packet:');
  console.log('');
  console.log('```sh');
  console.log(approvalPacketCommandName());
  console.log('```');
  console.log('');
  console.log('## Approval Command');
  console.log('');
  console.log('Run only after explicit approval:');
  console.log('');
  console.log('```sh');
  console.log(approvalCommand);
  console.log('```');
  console.log('');
  console.log('## Approval Decision Check');
  console.log('');
  console.log('Run the final approval gate from the apply branch before granting approval:');
  console.log('');
  console.log('```sh');
  console.log(approvalGateCommandName());
  console.log('```');
  console.log('');
  console.log('Run before granting approval; it is read-only and does not apply the scaffold:');
  console.log('');
  console.log('```sh');
  console.log(approvalDecisionCommandName());
  console.log('```');
  console.log('');
  console.log('Machine-readable summary:');
  console.log('');
  console.log('```sh');
  console.log(approvalDecisionJsonCommandName());
  console.log('```');
  console.log('');
  console.log('- Runs approval-ready, apply-preflight, and approval-packet checks in order.');
  console.log(
    '- Confirms target git status, git branch/HEAD refs, TAURI_SCAFFOLD_PLAN.json, approval checklist, package files, and planned scaffold file existence stay unchanged.',
  );
  console.log('- The JSON variant reports step statuses and keeps scaffoldApplied false before explicit approval.');
  console.log(
    '- The JSON variant includes the approval checklist, packet/decision/gate commands, apply command handoff, and live apply-readiness state.',
  );
  console.log('');
  console.log('## Current Apply Readiness');
  printApplyReadiness();
  console.log('');
  console.log('## Package Changes');
  printPackageChanges();
  console.log('');
  console.log('## Scaffold Files');
  printScaffoldFiles();
  console.log('');
  console.log('## Native Commands');
  printNativeCommands();
  console.log('');
  console.log('## Pre-Approval Gates');
  printList(plan?.preApprovalGates);
  console.log('');
  console.log('## Post-Approval Runbook');
  printList(plan?.postApprovalRunbook);
  console.log('');
  console.log('## Desktop Smoke');
  printList(plan?.desktopSmoke);
  console.log('');
  console.log('## Non-Goals');
  printList(plan?.nonGoals);
}

function printApplyReadiness() {
  console.log(`- Apply preflight command: ${applyReadiness.preflightCommand}`);
  console.log(`- Required apply branch: ${formatNullable(applyReadiness.requiredBranch)}`);
  console.log(`- Current branch: ${formatNullable(applyReadiness.currentBranch)}`);
  console.log(`- Branch matches required apply branch: ${formatBoolean(applyReadiness.branchMatchesRequired)}`);
  console.log(`- Git worktree clean: ${formatBoolean(applyReadiness.worktreeClean)}`);
  console.log(`- Scaffold directory present: ${hasScaffold ? 'yes' : 'no'}`);
  printApplyBranchStateList(applyReadiness.applyBranchState);
  console.log('- Approval command remains gated by explicit approval token: yes');
  if (applyReadiness.note) {
    console.log(`- Note: ${applyReadiness.note}`);
  }
}

function printApplyBranchStateLines(state) {
  console.log(`apply branch exists: ${formatBoolean(state.applyBranchExists)}`);
  console.log(`apply branch commit: ${formatNullable(state.applyBranchCommit)}`);
  console.log(`current commit: ${formatNullable(state.currentCommit)}`);
  console.log(`apply branch contains current HEAD: ${formatBoolean(state.applyBranchContainsCurrentHead)}`);
  console.log(`current HEAD contains apply branch: ${formatBoolean(state.currentHeadContainsApplyBranch)}`);
}

function printApplyBranchStateList(state) {
  console.log(`- Apply branch exists: ${formatBoolean(state.applyBranchExists)}`);
  console.log(`- Apply branch commit: ${formatNullable(state.applyBranchCommit)}`);
  console.log(`- Current commit: ${formatNullable(state.currentCommit)}`);
  console.log(`- Apply branch contains current HEAD: ${formatBoolean(state.applyBranchContainsCurrentHead)}`);
  console.log(`- Current HEAD contains apply branch: ${formatBoolean(state.currentHeadContainsApplyBranch)}`);
}

function approvalChecklistName() {
  return typeof plan?.approvalChecklist === 'string' ? plan.approvalChecklist : '(missing)';
}

function approvalPacketCommandName() {
  return typeof plan?.approvalPacketCommand === 'string' ? plan.approvalPacketCommand : '(missing)';
}

function approvalDecisionCommandName() {
  return typeof plan?.approvalDecisionCommand === 'string' ? plan.approvalDecisionCommand : '(missing)';
}

function approvalDecisionJsonCommandName() {
  return typeof plan?.approvalDecisionJsonCommand === 'string' ? plan.approvalDecisionJsonCommand : '(missing)';
}

function approvalGateCommandName() {
  return typeof plan?.approvalGateCommand === 'string' ? plan.approvalGateCommand : '(missing)';
}

function printPackageChanges() {
  const packageChanges = isRecord(plan?.packageChanges) ? plan.packageChanges : {};
  for (const section of ['dependencies', 'devDependencies', 'scripts']) {
    const values = isRecord(packageChanges[section]) ? packageChanges[section] : {};
    for (const [name, value] of Object.entries(values)) {
      console.log(`- ${section}.${name}: ${value}`);
    }
  }
}

function printScaffoldFiles() {
  if (!Array.isArray(plan?.scaffoldFiles)) return;
  for (const file of plan.scaffoldFiles) {
    if (!isRecord(file) || typeof file.path !== 'string') continue;
    const purpose = typeof file.purpose === 'string' ? ` - ${file.purpose}` : '';
    console.log(`- ${file.path}${purpose}`);
  }
}

function printNativeCommands() {
  if (!Array.isArray(plan?.nativeCommands)) return;
  for (const command of plan.nativeCommands) {
    if (!isRecord(command) || typeof command.name !== 'string') continue;
    const args = Array.isArray(command.args) ? command.args.join(', ') : '';
    const returnType = typeof command.return === 'string' ? command.return : '';
    console.log(`- ${command.name}(${args}) -> ${returnType}`);
  }
}

function printList(values) {
  if (!isStringArray(values)) return;
  for (const value of values) {
    console.log(`- ${value}`);
  }
}

function getNextStep(currentStatus) {
  if (currentStatus === 'scaffold-present') {
    return {
      stage: 'desktop-smoke',
      action: 'Run the promotion gate, launch the desktop shell, then capture and validate the Tauri desktop smoke result.',
      gateCommand: 'npm run tauri:gate',
      applyCommand: null,
      requiresExplicitApproval: false,
    };
  }

  return {
    stage: 'approval-boundary',
    action: 'Keep the promotion gate green, then request explicit approval for TAURI_SCAFFOLD_APPROVAL.md before applying the scaffold.',
    gateCommand: approvalGateCommandName(),
    applyCommand: approvalCommand,
    requiresExplicitApproval: true,
  };
}

function getApplyReadiness(value, git) {
  const requiredBranch = typeof value?.applyBranchName === 'string' ? value.applyBranchName : null;
  const currentBranch = git.insideWorktree ? git.currentBranch : null;
  const branchMatchesRequired = requiredBranch && currentBranch
    ? currentBranch === requiredBranch
    : null;
  const applyBranchState = inspectApplyBranchState(requiredBranch, git);

  let note = null;
  if (!git.insideWorktree) {
    note = 'Target is not a git worktree; branch and clean-worktree checks are skipped by apply preflight.';
  } else if (!currentBranch) {
    note = 'Target is on a detached HEAD; apply preflight will reject scaffold writes.';
  } else if (branchMatchesRequired === false) {
    note = 'Current branch does not match the required apply branch; apply preflight will reject scaffold writes.';
  } else if (git.worktreeClean === false) {
    note = 'Current worktree is dirty; apply preflight will reject scaffold writes.';
  }

  return {
    preflightCommand: applyPreflightCommand,
    requiredBranch,
    currentBranch,
    branchMatchesRequired,
    worktreeClean: git.worktreeClean,
    scaffoldDir,
    hasScaffold,
    applyBranchState,
    note,
  };
}

function inspectApplyBranchState(requiredBranch, git) {
  const unknown = {
    applyBranchExists: null,
    applyBranchCommit: null,
    currentCommit: null,
    applyBranchContainsCurrentHead: null,
    currentHeadContainsApplyBranch: null,
  };

  if (!git.insideWorktree || !requiredBranch) {
    return unknown;
  }

  const currentCommitResult = runGit(['rev-parse', 'HEAD']);
  const currentCommit = currentCommitResult.status === 0
    ? currentCommitResult.stdout.trim() || null
    : null;
  const applyBranchResult = runGit(['rev-parse', '--verify', `refs/heads/${requiredBranch}`]);
  const applyBranchCommit = applyBranchResult.status === 0
    ? applyBranchResult.stdout.trim() || null
    : null;

  if (!currentCommit || !applyBranchCommit) {
    return {
      ...unknown,
      applyBranchExists: Boolean(applyBranchCommit),
      applyBranchCommit,
      currentCommit,
    };
  }

  return {
    applyBranchExists: true,
    applyBranchCommit,
    currentCommit,
    applyBranchContainsCurrentHead: isAncestor(currentCommit, applyBranchCommit),
    currentHeadContainsApplyBranch: isAncestor(applyBranchCommit, currentCommit),
  };
}

function isAncestor(ancestorCommit, descendantCommit) {
  const result = runGit(['merge-base', '--is-ancestor', ancestorCommit, descendantCommit]);
  if (result.status === 0) return true;
  if (result.status === 1) return false;
  return null;
}

function inspectGitState() {
  const inside = runGit(['rev-parse', '--is-inside-work-tree']);
  if (inside.status !== 0 || inside.stdout.trim() !== 'true') {
    return {
      insideWorktree: false,
      currentBranch: null,
      worktreeClean: null,
    };
  }

  const branch = runGit(['branch', '--show-current']);
  const statusResult = runGit(['status', '--porcelain=v1', '--untracked-files=all']);

  return {
    insideWorktree: true,
    currentBranch: branch.status === 0 ? branch.stdout.trim() || null : null,
    worktreeClean: statusResult.status === 0 ? statusResult.stdout.trim().length === 0 : null,
  };
}

function runGit(args) {
  const result = spawnSync('git', args, {
    encoding: 'utf8',
  });

  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? '',
  };
}

function formatNullable(value) {
  return typeof value === 'string' && value.length > 0 ? value : 'unknown';
}

function formatBoolean(value) {
  if (value === true) return 'yes';
  if (value === false) return 'no';
  return 'unknown';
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

function fileExists(path) {
  return existsSync(path) && statSync(path).isFile();
}

function dirExists(path) {
  return existsSync(path) && statSync(path).isDirectory();
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.length > 0;
}

function isStringArray(value) {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isSafeRelativeSlashPath(path) {
  if (!isNonEmptyString(path) || path.startsWith('/') || path.includes('\\')) {
    return false;
  }

  return path.split('/').every((part) => part.length > 0 && part !== '.' && part !== '..');
}

function npmRunScriptName(command) {
  const match = command.match(/^npm run ([^\s]+)/);
  return match?.[1] ?? null;
}

function argValue(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return null;
  return process.argv[index + 1] ?? null;
}

function pass(message) {
  passes.push(message);
}

function fail(message) {
  failures.push(message);
}

function formatError(error) {
  return error instanceof Error ? error.message : String(error);
}
