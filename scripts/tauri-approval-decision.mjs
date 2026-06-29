#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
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
const outputJson = process.argv.includes('--json');
const approvalToken = 'APPLY_TAURI_SCAFFOLD';
const applyCommand = `npm run tauri:scaffold:materialize -- --apply --approval-token ${approvalToken}`;
const applyPreflightCommand = 'npm run tauri:scaffold:apply-preflight';
const readOnlyChecked = [
  'target git status',
  'git branch and commit refs',
  'TAURI_SCAFFOLD_PLAN.json',
  'approval checklist',
  'package.json',
  'package-lock.json',
  'planned scaffold file existence',
];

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

const scaffoldPlan = readJsonIfExists(resolve(targetRoot, planPath));
const hasScaffold = dirExists(resolve(targetRoot, scaffoldDir));
const summary = {
  status: 'running',
  target: targetRoot,
  mode: 'read-only',
  explicitApprovalStillRequired: true,
  scaffoldApplied: false,
  approval: approvalSummary(scaffoldPlan),
  applyReadiness: getApplyReadiness(scaffoldPlan, inspectGitState()),
  plan: planPath,
  packageJson: packageJsonPath,
  packageLock: packageLockPath,
  scaffoldDir,
  templateRoot,
  steps: [],
  readOnlyGuard: null,
};

if (!outputJson) {
  console.log('Topos Tauri approval decision check');
  console.log(`target: ${targetRoot}`);
  console.log('mode: read-only');
}

const readOnlyBefore = inspectReadOnlyState();

for (const step of steps) {
  const command = formatCommand(process.execPath, step.args);
  if (!outputJson) {
    console.log('');
    console.log(`> ${step.name}: ${command}`);
  }
  const result = spawnSync(process.execPath, step.args, {
    cwd: targetRoot,
    encoding: 'utf8',
  });

  if (!outputJson) {
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
  }

  const stepSummary = {
    name: step.name,
    command,
    status: result.status ?? 1,
    ok: !result.error && result.status === 0,
  };
  if (result.error instanceof Error) {
    stepSummary.error = result.error.message;
  }
  if (outputJson && result.stdout) {
    stepSummary.stdoutTail = tailLines(result.stdout, 20);
  }
  if (outputJson && result.stderr) {
    stepSummary.stderrTail = tailLines(result.stderr, 20);
  }
  summary.steps.push(stepSummary);

  if (result.error || result.status !== 0) {
    const detail = result.error instanceof Error ? `: ${result.error.message}` : '';
    summary.status = 'failed';
    summary.failedStep = step.name;
    summary.failure = `approval decision failed at: ${step.name}${detail}`;
    printSummary(summary);
    if (!outputJson) {
      console.error(summary.failure);
    }
    process.exit(result.status ?? 1);
  }
}

const readOnlyFailures = compareReadOnlyState(readOnlyBefore, inspectReadOnlyState());
if (readOnlyFailures.length > 0) {
  summary.status = 'failed';
  summary.failedStep = 'read-only guard';
  summary.readOnlyGuard = {
    ok: false,
    failures: readOnlyFailures,
    checked: readOnlyChecked,
  };
  summary.failure = 'approval decision failed: read-only boundary was violated';
  printSummary(summary);
  if (!outputJson) {
    for (const failure of readOnlyFailures) {
      console.error(failure);
    }
    console.error(summary.failure);
  }
  process.exit(1);
}

summary.status = 'passed';
summary.readOnlyGuard = {
  ok: true,
  failures: [],
  checked: readOnlyChecked,
};
printSummary(summary);

if (!outputJson) {
  console.log('');
  console.log(
    'ok read-only guard: target git status, git branch/HEAD refs, scaffold plan, approval checklist, package files, and planned scaffold files unchanged',
  );
  console.log('');
  console.log('approval decision check passed; explicit approval is still required before scaffold apply');
}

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

function printSummary(value) {
  if (outputJson) {
    console.log(JSON.stringify(value, null, 2));
  }
}

function tailLines(text, count) {
  return text.trimEnd().split('\n').slice(-count).join('\n');
}

function approvalSummary(plan) {
  return {
    approvalChecklist: typeof plan?.approvalChecklist === 'string' ? plan.approvalChecklist : null,
    approvalPacketCommand: typeof plan?.approvalPacketCommand === 'string' ? plan.approvalPacketCommand : null,
    approvalDecisionCommand: typeof plan?.approvalDecisionCommand === 'string' ? plan.approvalDecisionCommand : null,
    approvalDecisionJsonCommand: typeof plan?.approvalDecisionJsonCommand === 'string' ? plan.approvalDecisionJsonCommand : null,
    approvalGateCommand: typeof plan?.approvalGateCommand === 'string' ? plan.approvalGateCommand : null,
    applyBranchName: typeof plan?.applyBranchName === 'string' ? plan.applyBranchName : null,
    applyPreflightCommand,
    applyCommand,
    approvalToken,
  };
}

function getApplyReadiness(plan, git) {
  const requiredBranch = typeof plan?.applyBranchName === 'string' ? plan.applyBranchName : null;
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

function inspectReadOnlyState() {
  const planFile = resolve(targetRoot, planPath);
  const plan = readJsonIfExists(planFile);

  return {
    gitStatus: inspectGitStatus(),
    gitRefs: inspectGitRefs(plan),
    planText: readIfExists(planFile),
    approvalChecklistText: readApprovalChecklistIfExists(plan),
    packageJsonText: readIfExists(resolve(targetRoot, packageJsonPath)),
    packageLockText: readIfExists(resolve(targetRoot, packageLockPath)),
    plannedScaffoldFiles: collectPlannedScaffoldFileStates(plan),
  };
}

function inspectGitRefs(plan) {
  const requiredBranch = typeof plan?.applyBranchName === 'string' ? plan.applyBranchName : null;
  const git = inspectGitState();

  if (!git.insideWorktree) {
    return {
      insideWorktree: false,
      currentBranch: null,
      headCommit: null,
      applyBranchName: requiredBranch,
      applyBranchCommit: null,
    };
  }

  const headResult = runGit(['rev-parse', 'HEAD']);
  const applyBranchResult = requiredBranch
    ? runGit(['rev-parse', '--verify', `refs/heads/${requiredBranch}`])
    : null;

  return {
    insideWorktree: true,
    currentBranch: git.currentBranch,
    headCommit: headResult.status === 0 ? headResult.stdout.trim() || null : null,
    applyBranchName: requiredBranch,
    applyBranchCommit: applyBranchResult?.status === 0 ? applyBranchResult.stdout.trim() || null : null,
  };
}

function runGit(args) {
  const result = spawnSync('git', args, {
    cwd: targetRoot,
    encoding: 'utf8',
  });

  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? '',
  };
}

function dirExists(path) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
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

  failures.push(...compareGitRefs(before.gitRefs, after.gitRefs));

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

function compareGitRefs(before, after) {
  const failures = [];

  if (before.insideWorktree !== after.insideWorktree) {
    failures.push('approval decision read-only violation: git worktree state changed');
  }

  if (before.currentBranch !== after.currentBranch) {
    failures.push('approval decision read-only violation: git current branch changed');
  }

  if (before.headCommit !== after.headCommit) {
    failures.push('approval decision read-only violation: git HEAD changed');
  }

  if (before.applyBranchName !== after.applyBranchName) {
    failures.push('approval decision read-only violation: configured apply branch changed');
  }

  if (before.applyBranchCommit !== after.applyBranchCommit) {
    failures.push(`approval decision read-only violation: apply branch ref changed: ${before.applyBranchName ?? 'unknown'}`);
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
