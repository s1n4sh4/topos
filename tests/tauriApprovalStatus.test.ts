import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';

const approvalStatusScript = resolve(process.cwd(), 'scripts/tauri-approval-status.mjs');
const approvalDecisionScript = resolve(process.cwd(), 'scripts/tauri-approval-decision.mjs');
const nextPhaseScript = resolve(process.cwd(), 'scripts/tauri-next-phase.mjs');
const tauriTemplateRoot = resolve(process.cwd(), 'templates/tauri-scaffold');

interface FixtureOptions {
  includeEarlyPackages?: boolean;
  includeEarlyScripts?: boolean;
  missingApprovalToken?: boolean;
  includeScaffold?: boolean;
}

function runStatus(args: string[], cwd = process.cwd()) {
  return spawnSync(process.execPath, [approvalStatusScript, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

function runDecision(args: string[], cwd = process.cwd()) {
  return spawnSync(process.execPath, [approvalDecisionScript, '--template-root', tauriTemplateRoot, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

function runNextPhase(args: string[], cwd = process.cwd()) {
  return spawnSync(process.execPath, [nextPhaseScript, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

function createFixture(name: string, options: FixtureOptions = {}): string {
  const root = join(tmpdir(), `tessera-tauri-approval-status-${process.pid}-${name}`);
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });

  const scripts: Record<string, string> = {
    'issues:gate': 'node scripts/issues-gate.mjs',
    'foundation:gate': 'node scripts/foundation-gate.mjs',
    'browser:smoke:manifest': 'node scripts/browser-smoke-manifest.mjs',
    'browser:smoke:verified': 'node scripts/browser-smoke-results.mjs --result BROWSER_SMOKE_RESULTS.json',
    'tauri:scaffold:plan': 'node scripts/tauri-scaffold-plan.mjs',
    'tauri:approval:status': 'node scripts/tauri-approval-status.mjs',
    'tauri:approval:ready': 'node scripts/tauri-approval-status.mjs --require-apply-ready',
    'tauri:approval:decision': 'node scripts/tauri-approval-decision.mjs',
    'tauri:next-phase': 'node scripts/tauri-next-phase.mjs',
  };
  if (options.includeEarlyScripts || options.includeScaffold) {
    scripts['tauri:dev'] = 'tauri dev';
    scripts['tauri:build'] = 'tauri build';
  }

  const packageJson = {
    type: 'module',
    scripts,
    dependencies: options.includeEarlyPackages || options.includeScaffold
      ? {
          '@tauri-apps/api': '2',
          '@tauri-apps/plugin-dialog': '2',
        }
      : {},
    devDependencies: options.includeEarlyPackages || options.includeScaffold
      ? {
          '@tauri-apps/cli': '2',
        }
      : {},
  };
  writeText(root, 'package.json', JSON.stringify(packageJson, null, 2));
  writeText(
    root,
    'package-lock.json',
    JSON.stringify(packageLock(Boolean(options.includeScaffold || options.includeEarlyPackages)), null, 2),
  );
  writeText(root, 'TAURI_SCAFFOLD_PLAN.json', JSON.stringify(plan(), null, 2));
  writeText(
    root,
    'TAURI_SCAFFOLD_APPROVAL.md',
    options.missingApprovalToken
      ? [
          '# Approval',
          'This scaffold needs explicit approval.',
          'npm run issues:gate',
          'npm run foundation:gate',
          'npm run browser:smoke:manifest',
          'npm run browser:smoke:verified',
          'npm run tauri:scaffold:plan',
          'npm run tauri:approval:status',
          'npm run tauri:approval:decision',
          'codex/tauri-scaffold-real-materialization',
        ].join('\n')
      : [
          '# Approval',
          'This scaffold needs explicit approval.',
          'APPLY_TAURI_SCAFFOLD',
          'npm run tauri:scaffold:materialize -- --apply --approval-token APPLY_TAURI_SCAFFOLD',
          'npm run tauri:approval:decision',
          'npm run issues:gate',
          'npm run foundation:gate',
          'npm run browser:smoke:manifest',
          'npm run browser:smoke:verified',
          'npm run tauri:scaffold:plan',
          'npm run tauri:approval:status',
          'codex/tauri-scaffold-real-materialization',
        ].join('\n'),
  );

  if (options.includeScaffold) {
    writeText(root, 'src/main.tauri.tsx', 'bootstrapToposTauriApp({ deps: {} });\n');
    writeText(root, 'src-tauri/Cargo.toml', '[dependencies]\ntauri = "2"\n');
  }

  return root;
}

function plan() {
  return {
    schemaVersion: 1,
    approvalRequired: true,
    approvalChecklist: 'TAURI_SCAFFOLD_APPROVAL.md',
    approvalDecisionCommand: 'npm run tauri:approval:decision',
    applyBranchName: 'codex/tauri-scaffold-real-materialization',
    preApprovalGates: [
      'npm run issues:gate',
      'npm run foundation:gate',
      'npm run browser:smoke:manifest',
      'npm run browser:smoke:verified',
      'npm run tauri:scaffold:plan',
      'npm run tauri:approval:status',
    ],
    packageChanges: {
      dependencies: {
        '@tauri-apps/api': '2',
        '@tauri-apps/plugin-dialog': '2',
      },
      devDependencies: {
        '@tauri-apps/cli': '2',
      },
      scripts: {
        'tauri:dev': 'tauri dev',
        'tauri:build': 'tauri build',
      },
    },
    scaffoldFiles: [
      { path: 'src/main.tauri.tsx' },
      { path: 'src-tauri/Cargo.toml' },
    ],
  };
}

function packageLock(includeTauriEntries: boolean) {
  const rootPackage: {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  } = {};
  const packages: Record<string, unknown> = { '': rootPackage };
  if (includeTauriEntries) {
    rootPackage.dependencies = {
      '@tauri-apps/api': '2',
      '@tauri-apps/plugin-dialog': '2',
    };
    rootPackage.devDependencies = { '@tauri-apps/cli': '2' };
    packages['node_modules/@tauri-apps/api'] = { version: '2.0.0' };
    packages['node_modules/@tauri-apps/plugin-dialog'] = { version: '2.0.0' };
    packages['node_modules/@tauri-apps/cli'] = { version: '2.0.0', dev: true };
  }
  return { lockfileVersion: 3, packages };
}

function writeText(root: string, path: string, text: string): void {
  const fullPath = join(root, path);
  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, text);
}

function runGit(cwd: string, args: string[]): void {
  const result = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
  });

  assert.equal(result.status, 0, result.stderr || result.stdout);
}

function commitFixture(root: string, branchName = 'codex/tauri-scaffold-real-materialization'): void {
  runGit(root, ['init']);
  runGit(root, ['add', '.']);
  runGit(root, ['-c', 'user.name=Topos Test', '-c', 'user.email=topos@example.test', 'commit', '-m', 'fixture']);
  runGit(root, ['branch', '-M', branchName]);
}

test('Tauri approval status reports the current repo is waiting for explicit scaffold approval', () => {
  const result = runStatus(['--json']);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  const status = JSON.parse(result.stdout) as {
    status: string;
    approvalCommand: string;
    approvalDecisionCommand: string;
    applyReadiness: {
      preflightCommand: string;
      requiredBranch: string | null;
      currentBranch: string | null;
      branchMatchesRequired: boolean | null;
      worktreeClean: boolean | null;
      hasScaffold: boolean;
    };
    applyBranchName: string | null;
    nextStep: {
      stage: string;
      action: string;
      gateCommand: string;
      applyCommand: string | null;
      requiresExplicitApproval: boolean;
    };
    failures: string[];
  };
  assert.equal(status.status, 'waiting-for-explicit-approval');
  assert.equal(status.nextStep.stage, 'approval-boundary');
  assert.equal(status.nextStep.gateCommand, 'npm run tauri:gate');
  assert.equal(status.nextStep.applyCommand, status.approvalCommand);
  assert.equal(status.approvalDecisionCommand, 'npm run tauri:approval:decision');
  assert.equal(status.nextStep.requiresExplicitApproval, true);
  assert.equal(status.applyBranchName, 'codex/tauri-scaffold-real-materialization');
  assert.equal(status.applyReadiness.preflightCommand, 'npm run tauri:scaffold:apply-preflight');
  assert.equal(status.applyReadiness.requiredBranch, 'codex/tauri-scaffold-real-materialization');
  assert.equal(typeof status.applyReadiness.hasScaffold, 'boolean');
  assert.ok(status.nextStep.action.includes('explicit approval'));
  assert.equal(
    status.approvalCommand,
    'npm run tauri:scaffold:materialize -- --apply --approval-token APPLY_TAURI_SCAFFOLD',
  );
  assert.deepEqual(status.failures, []);
});

test('Tauri approval packet prints the scoped scaffold handoff', () => {
  const result = runStatus(['--print-packet']);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok(result.stdout.includes('# Topos Tauri Scaffold Approval Packet'));
  assert.ok(result.stdout.includes('Status: waiting-for-explicit-approval'));
  assert.ok(result.stdout.includes('Explicit approval required: yes'));
  assert.ok(result.stdout.includes('Approval checklist: TAURI_SCAFFOLD_APPROVAL.md'));
  assert.ok(result.stdout.includes('Apply branch: codex/tauri-scaffold-real-materialization'));
  assert.ok(result.stdout.includes('## Current Apply Readiness'));
  assert.ok(result.stdout.includes('## Approval Decision Check'));
  assert.ok(result.stdout.includes('npm run tauri:approval:decision'));
  assert.ok(result.stdout.includes('- Apply preflight command: npm run tauri:scaffold:apply-preflight'));
  assert.ok(result.stdout.includes('- Required apply branch: codex/tauri-scaffold-real-materialization'));
  assert.ok(result.stdout.includes('- Git worktree clean:'));
  assert.ok(result.stdout.includes('- Scaffold directory present: no'));
  assert.ok(result.stdout.includes('- Approval command remains gated by explicit approval token: yes'));
  assert.ok(result.stdout.includes('npm run tauri:scaffold:apply-preflight'));
  assert.ok(result.stdout.includes('npm run tauri:scaffold:materialize -- --apply --approval-token APPLY_TAURI_SCAFFOLD'));
  assert.ok(result.stdout.includes('dependencies.@tauri-apps/api: 2'));
  assert.ok(result.stdout.includes('dependencies.@tauri-apps/plugin-dialog: 2'));
  assert.ok(result.stdout.includes('devDependencies.@tauri-apps/cli: 2'));
  assert.ok(result.stdout.includes('scripts.tauri:dev: tauri dev'));
  assert.ok(result.stdout.includes('src-tauri/Cargo.toml - Rust crate manifest for the Tauri shell and plugins.'));
  assert.ok(result.stdout.includes('topos_read_text_file(path) -> Result<String, String>'));
  assert.ok(result.stdout.includes('npm run tauri:gate'));
  assert.ok(result.stdout.includes('npm run tauri:dev'));
  assert.ok(result.stdout.includes('Phase 3 browser smokes from BROWSER_SMOKE_MANIFEST.json still pass'));
  assert.ok(
    result.stdout.includes(
      'browser smoke runner output starts from `npm run browser:smoke:template` and is validated with `npm run browser:smoke:results -- --result <file>`',
    ),
  );
  assert.ok(result.stdout.includes('plugin loading'));
});

test('Tauri approval status accepts a clean pre-scaffold approval fixture', () => {
  const root = createFixture('clean-pre-scaffold');
  const result = runStatus([], root);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok(result.stdout.includes('status: waiting-for-explicit-approval'));
  assert.ok(result.stdout.includes('next stage: approval-boundary'));
  assert.ok(result.stdout.includes('gate command: npm run tauri:gate'));
  assert.ok(result.stdout.includes('explicit approval required: yes'));
  assert.ok(result.stdout.includes('apply branch name: codex/tauri-scaffold-real-materialization'));
  assert.ok(result.stdout.includes('apply after approval: npm run tauri:scaffold:materialize -- --apply --approval-token APPLY_TAURI_SCAFFOLD'));
  assert.ok(result.stdout.includes('src-tauri/ not present; real scaffold is still pending explicit approval'));
});

test('Tauri approval ready accepts a clean exact apply branch before scaffold apply', () => {
  const root = createFixture('approval-ready');
  commitFixture(root);

  const result = runStatus(['--require-apply-ready'], root);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok(result.stdout.includes('status: waiting-for-explicit-approval'));
  assert.ok(result.stdout.includes('approval apply readiness: exact branch, clean worktree, and pre-scaffold target'));
});

test('Tauri approval ready rejects the wrong apply branch', () => {
  const root = createFixture('approval-ready-wrong-branch');
  commitFixture(root, 'codex/phase2-tauri-pre-scaffold-integration');

  const result = runStatus(['--require-apply-ready'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(
    output.includes(
      'approval apply readiness requires current branch codex/tauri-scaffold-real-materialization (current: codex/phase2-tauri-pre-scaffold-integration)',
    ),
  );
});

test('Tauri approval ready rejects a dirty apply worktree', () => {
  const root = createFixture('approval-ready-dirty-worktree');
  commitFixture(root);
  writeText(root, 'notes.txt', 'uncommitted approval note\n');

  const result = runStatus(['--require-apply-ready'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('approval apply readiness requires a clean git worktree'));
});

test('Tauri approval decision runs the read-only ready, preflight, and packet checks', () => {
  const root = createFixture('approval-decision');
  commitFixture(root);

  const result = runDecision([], root);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok(result.stdout.includes('Topos Tauri approval decision check'));
  assert.ok(result.stdout.includes('> approval ready:'));
  assert.ok(result.stdout.includes('> apply preflight:'));
  assert.ok(result.stdout.includes('> approval packet:'));
  assert.ok(result.stdout.includes('approval decision check passed; explicit approval is still required before scaffold apply'));
});

test('Tauri approval decision stops before preflight on a non-apply branch', () => {
  const root = createFixture('approval-decision-wrong-branch');
  commitFixture(root, 'codex/phase2-tauri-pre-scaffold-integration');

  const result = runDecision([], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('approval decision failed at: approval ready'));
  assert.ok(output.includes('approval apply readiness requires current branch codex/tauri-scaffold-real-materialization'));
  assert.ok(!output.includes('> apply preflight:'));
});

test('Tauri next phase bridge reports read-only handoff on a non-apply branch', () => {
  const root = createFixture('next-phase-non-apply-branch');
  commitFixture(root, 'codex/feature-work');

  const result = runNextPhase(['--json'], root);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  const status = JSON.parse(result.stdout) as {
    mode: string;
    currentBranch: string | null;
    requiredApplyBranch: string | null;
    canApplyHere: boolean;
    nextCommand: string;
    note: string;
  };
  assert.equal(status.mode, 'read-only-handoff');
  assert.equal(status.currentBranch, 'codex/feature-work');
  assert.equal(status.requiredApplyBranch, 'codex/tauri-scaffold-real-materialization');
  assert.equal(status.canApplyHere, false);
  assert.equal(status.nextCommand, 'npm run tauri:gate');
  assert.ok(status.note.includes('real scaffold apply must run from codex/tauri-scaffold-real-materialization'));
});

test('Tauri next phase bridge points apply branch to approval decision', () => {
  const root = createFixture('next-phase-apply-branch');
  commitFixture(root);

  const result = runNextPhase([], root);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok(result.stdout.includes('Topos Tauri next phase bridge'));
  assert.ok(result.stdout.includes('mode: apply-branch-ready'));
  assert.ok(result.stdout.includes('branch may apply now: yes'));
  assert.ok(result.stdout.includes('next command: npm run tauri:approval:decision'));
});

test('Tauri approval status rejects planned packages or scripts before scaffold approval', () => {
  const root = createFixture('early-package-change', {
    includeEarlyPackages: true,
    includeEarlyScripts: true,
  });
  const result = runStatus([], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('planned package entry is present before scaffold approval: dependencies:@tauri-apps/api'));
  assert.ok(output.includes('planned Tauri script is present before scaffold approval: tauri:dev'));
  assert.ok(output.includes('planned Tauri lockfile entries are present before scaffold approval'));
});

test('Tauri approval status rejects missing approval token coverage', () => {
  const root = createFixture('missing-token', { missingApprovalToken: true });
  const result = runStatus([], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('missing approval token: APPLY_TAURI_SCAFFOLD'));
  assert.ok(output.includes('missing approval token: npm run tauri:scaffold:materialize -- --apply --approval-token APPLY_TAURI_SCAFFOLD'));
});

test('Tauri approval status accepts a complete scaffolded fixture', () => {
  const root = createFixture('complete-scaffold', { includeScaffold: true });
  const result = runStatus([], root);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok(result.stdout.includes('status: scaffold-present'));
  assert.ok(result.stdout.includes('next stage: desktop-smoke'));
  assert.ok(result.stdout.includes('explicit approval required: no'));
  assert.ok(result.stdout.includes('scaffold package entry: dependencies:@tauri-apps/api'));
  assert.ok(result.stdout.includes('scaffold file: src-tauri/Cargo.toml'));
});
