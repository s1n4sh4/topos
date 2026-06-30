import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';

const approvalStatusScript = resolve(process.cwd(), 'scripts/tauri-approval-status.mjs');
const approvalDecisionScript = resolve(process.cwd(), 'scripts/tauri-approval-decision.mjs');
const tauriTemplateRoot = resolve(process.cwd(), 'templates/tauri-scaffold');

interface FixtureOptions {
  includeEarlyPackages?: boolean;
  includeEarlyScripts?: boolean;
  missingApprovalToken?: boolean;
  missingReadOnlyGuard?: boolean;
  includeScaffold?: boolean;
  planOverrides?: Record<string, unknown>;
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

function runDecisionScript(script: string, args: string[], cwd = process.cwd()) {
  return spawnSync(process.execPath, [script, '--template-root', tauriTemplateRoot, ...args], {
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
    'tauri:approval:packet': 'node scripts/tauri-approval-status.mjs --print-packet',
    'tauri:approval:ready': 'node scripts/tauri-approval-status.mjs --require-apply-ready',
    'tauri:approval:decision': 'node scripts/tauri-approval-decision.mjs',
    'tauri:approval:decision:json': 'node scripts/tauri-approval-decision.mjs --json',
    'tauri:approval:gate':
      'npm run tauri:approval:ready && npm run tauri:gate && npm run tauri:approval:decision:json && npm run tauri:approval:decision',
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
  writeText(root, 'TAURI_SCAFFOLD_PLAN.json', JSON.stringify(plan(options.planOverrides ?? {}), null, 2));
  writeText(
    root,
    'TAURI_SCAFFOLD_APPROVAL.md',
    [
      '# Approval',
      'This scaffold needs explicit approval.',
      ...(options.missingApprovalToken
        ? []
        : [
            'APPLY_TAURI_SCAFFOLD',
            'npm run tauri:scaffold:materialize -- --apply --approval-token APPLY_TAURI_SCAFFOLD',
          ]),
      'npm run tauri:approval:packet',
      'npm run tauri:approval:decision',
      'npm run tauri:approval:decision:json',
      'npm run tauri:approval:gate',
      ...(options.missingReadOnlyGuard
        ? []
        : [
            'The approval decision guard checks git status.',
            'The approval decision guard checks git branch and HEAD refs.',
            'The approval decision guard checks TAURI_SCAFFOLD_PLAN.json.',
            'The approval decision guard checks approval checklist.',
            'The approval decision guard checks package.json.',
            'The approval decision guard checks package-lock.json.',
            'The approval decision guard checks planned scaffold file existence.',
          ]),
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

function createDecisionScriptWithBranchDrift(root: string): string {
  const scriptsDir = join(root, 'scripts');
  mkdirSync(scriptsDir, { recursive: true });
  const decisionScript = join(scriptsDir, 'tauri-approval-decision.mjs');
  writeFileSync(decisionScript, readFileSync(approvalDecisionScript, 'utf8'));
  writeFileSync(
    join(scriptsDir, 'tauri-scaffold-materialize.mjs'),
    readFileSync(resolve(process.cwd(), 'scripts/tauri-scaffold-materialize.mjs'), 'utf8'),
  );
  writeText(
    root,
    'scripts/tauri-approval-status.mjs',
    [
      "import { spawnSync } from 'node:child_process';",
      "if (process.argv.includes('--print-packet')) {",
      "  const result = spawnSync('git', ['switch', '-c', 'codex/read-only-drift'], { encoding: 'utf8' });",
      '  if (result.status !== 0) {',
      '    process.stderr.write(result.stderr || result.stdout);',
      '    process.exit(result.status ?? 1);',
      '  }',
      '}',
      "console.log('stub approval status ok');",
      '',
    ].join('\n'),
  );
  return decisionScript;
}

function plan(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    approvalRequired: true,
    approvalChecklist: 'TAURI_SCAFFOLD_APPROVAL.md',
    approvalPacketCommand: 'npm run tauri:approval:packet',
    approvalDecisionCommand: 'npm run tauri:approval:decision',
    approvalDecisionJsonCommand: 'npm run tauri:approval:decision:json',
    approvalGateCommand: 'npm run tauri:approval:gate',
    applyBranchName: 'codex/tauri-scaffold-real-materialization',
    preApprovalGates: [
      'npm run issues:gate',
      'npm run foundation:gate',
      'npm run browser:smoke:manifest',
      'npm run browser:smoke:verified',
      'npm run tauri:scaffold:plan',
      'npm run tauri:approval:status',
      'npm run tauri:approval:decision:json',
      'npm run tauri:approval:gate',
    ],
    postApprovalRunbook: [
      'npm run tauri:approval:ready',
      'npm run tauri:scaffold:apply-preflight',
      'npm run tauri:scaffold:materialize -- --apply --approval-token APPLY_TAURI_SCAFFOLD',
      'npm install',
      'npm run tauri:readiness',
      'npm run tauri:gate',
      'npm run tauri:dev',
      'npm run tauri:smoke:template',
      'npm run tauri:smoke:results -- --result <file>',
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
      {
        path: 'src/main.tauri.tsx',
        purpose: 'Tauri frontend entry.',
        requiredTokens: ['bootstrapToposTauriApp'],
      },
      {
        path: 'src-tauri/Cargo.toml',
        purpose: 'Rust crate manifest.',
        requiredTokens: ['tauri'],
      },
    ],
    nativeCommands: [
      { name: 'topos_read_text_file', args: ['path'], return: 'Result<String, String>' },
      { name: 'topos_write_text_file', args: ['path', 'contents'], return: 'Result<(), String>' },
    ],
    desktopSmoke: [
      'npm run tauri:smoke:template',
      'npm run tauri:smoke:results -- --result <file>',
    ],
    nonGoals: [
      'plugin loading',
      'sync',
    ],
    ...overrides,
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
  const scaffoldPresent = existsSync(resolve(process.cwd(), 'src-tauri'));

  assert.equal(result.status, 0, result.stderr || result.stdout);
  const status = JSON.parse(result.stdout) as {
    status: string;
    approvalCommand: string;
    approvalPacketCommand: string;
    approvalDecisionCommand: string;
    approvalDecisionJsonCommand: string;
    approvalGateCommand: string;
    applyReadiness: {
      preflightCommand: string;
      requiredBranch: string | null;
      currentBranch: string | null;
      branchMatchesRequired: boolean | null;
      worktreeClean: boolean | null;
      hasScaffold: boolean;
      applyBranchState: {
        applyBranchExists: boolean | null;
        applyBranchCommit: string | null;
        currentCommit: string | null;
        applyBranchContainsCurrentHead: boolean | null;
        currentHeadContainsApplyBranch: boolean | null;
      };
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
  assert.equal(status.status, scaffoldPresent ? 'scaffold-present' : 'waiting-for-explicit-approval');
  assert.equal(status.nextStep.stage, scaffoldPresent ? 'desktop-smoke' : 'approval-boundary');
  assert.equal(status.nextStep.gateCommand, scaffoldPresent ? 'npm run tauri:gate' : 'npm run tauri:approval:gate');
  assert.equal(status.nextStep.applyCommand, scaffoldPresent ? null : status.approvalCommand);
  assert.equal(status.approvalPacketCommand, 'npm run tauri:approval:packet');
  assert.equal(status.approvalDecisionCommand, 'npm run tauri:approval:decision');
  assert.equal(status.approvalDecisionJsonCommand, 'npm run tauri:approval:decision:json');
  assert.equal(status.approvalGateCommand, 'npm run tauri:approval:gate');
  assert.equal(status.nextStep.requiresExplicitApproval, !scaffoldPresent);
  assert.equal(status.applyBranchName, 'codex/tauri-scaffold-real-materialization');
  assert.equal(status.applyReadiness.preflightCommand, 'npm run tauri:scaffold:apply-preflight');
  assert.equal(status.applyReadiness.requiredBranch, 'codex/tauri-scaffold-real-materialization');
  assert.equal(typeof status.applyReadiness.hasScaffold, 'boolean');
  assert.equal(status.applyReadiness.hasScaffold, scaffoldPresent);
  assert.equal(typeof status.applyReadiness.applyBranchState, 'object');
  assert.equal(typeof status.applyReadiness.applyBranchState.currentCommit === 'string' || status.applyReadiness.applyBranchState.currentCommit === null, true);
  assert.ok(status.nextStep.action.includes(scaffoldPresent ? 'desktop shell' : 'explicit approval'));
  assert.equal(
    status.approvalCommand,
    'npm run tauri:scaffold:materialize -- --apply --approval-token APPLY_TAURI_SCAFFOLD',
  );
  assert.deepEqual(status.failures, []);
});

test('Tauri approval packet prints the scoped scaffold handoff', () => {
  const result = runStatus(['--print-packet']);
  const scaffoldPresent = existsSync(resolve(process.cwd(), 'src-tauri'));

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok(result.stdout.includes('# Topos Tauri Scaffold Approval Packet'));
  assert.ok(result.stdout.includes(`Status: ${scaffoldPresent ? 'scaffold-present' : 'waiting-for-explicit-approval'}`));
  assert.ok(result.stdout.includes(`Explicit approval required: ${scaffoldPresent ? 'no' : 'yes'}`));
  assert.ok(result.stdout.includes('Approval checklist: TAURI_SCAFFOLD_APPROVAL.md'));
  assert.ok(result.stdout.includes('Apply branch: codex/tauri-scaffold-real-materialization'));
  assert.ok(result.stdout.includes('## Approval Packet Command'));
  assert.ok(result.stdout.includes('Regenerate this approval packet:'));
  assert.ok(result.stdout.includes('npm run tauri:approval:packet'));
  assert.ok(result.stdout.includes('## Current Apply Readiness'));
  assert.ok(result.stdout.includes('## Approval Decision Check'));
  assert.ok(result.stdout.includes('npm run tauri:approval:gate'));
  assert.ok(result.stdout.includes('npm run tauri:approval:decision'));
  assert.ok(result.stdout.includes('Machine-readable summary:'));
  assert.ok(result.stdout.includes('npm run tauri:approval:decision:json'));
  assert.ok(result.stdout.includes('Runs approval-ready, apply-preflight, and approval-packet checks in order.'));
  assert.ok(result.stdout.includes('The JSON variant reports step statuses and keeps scaffoldApplied false before explicit approval.'));
  assert.ok(
    result.stdout.includes(
      'The JSON variant includes the approval checklist, packet/decision/gate commands, apply command handoff, and live apply-readiness state.',
    ),
  );
  assert.ok(
    result.stdout.includes(
      'Confirms target git status, git branch/HEAD refs, TAURI_SCAFFOLD_PLAN.json, approval checklist, package files, and planned scaffold file existence stay unchanged.',
    ),
  );
  assert.ok(result.stdout.includes('- Apply preflight command: npm run tauri:scaffold:apply-preflight'));
  assert.ok(result.stdout.includes('- Required apply branch: codex/tauri-scaffold-real-materialization'));
  assert.ok(result.stdout.includes('- Git worktree clean:'));
  assert.ok(result.stdout.includes(`- Scaffold directory present: ${scaffoldPresent ? 'yes' : 'no'}`));
  assert.ok(result.stdout.includes('- Apply branch exists:'));
  assert.ok(result.stdout.includes('- Apply branch commit:'));
  assert.ok(result.stdout.includes('- Current commit:'));
  assert.ok(result.stdout.includes('- Apply branch contains current HEAD:'));
  assert.ok(result.stdout.includes('- Current HEAD contains apply branch:'));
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
  assert.ok(result.stdout.includes('gate command: npm run tauri:approval:gate'));
  assert.ok(result.stdout.includes('explicit approval required: yes'));
  assert.ok(result.stdout.includes('approval packet command: npm run tauri:approval:packet'));
  assert.ok(result.stdout.includes('approval decision command: npm run tauri:approval:decision'));
  assert.ok(result.stdout.includes('approval decision JSON command: npm run tauri:approval:decision:json'));
  assert.ok(result.stdout.includes('approval gate command: npm run tauri:approval:gate'));
  assert.ok(result.stdout.includes('apply branch name: codex/tauri-scaffold-real-materialization'));
  assert.ok(result.stdout.includes('apply preflight command: npm run tauri:scaffold:apply-preflight'));
  assert.ok(result.stdout.includes('required apply branch: codex/tauri-scaffold-real-materialization'));
  assert.ok(result.stdout.includes('current branch: unknown'));
  assert.ok(result.stdout.includes('branch matches required apply branch: unknown'));
  assert.ok(result.stdout.includes('git worktree clean: unknown'));
  assert.ok(result.stdout.includes('scaffold directory present: no'));
  assert.ok(result.stdout.includes('apply branch exists: unknown'));
  assert.ok(result.stdout.includes('apply branch commit: unknown'));
  assert.ok(result.stdout.includes('current commit: unknown'));
  assert.ok(result.stdout.includes('apply branch contains current HEAD: unknown'));
  assert.ok(result.stdout.includes('current HEAD contains apply branch: unknown'));
  assert.ok(
    result.stdout.includes(
      'apply readiness note: Target is not a git worktree; branch and clean-worktree checks are skipped by apply preflight.',
    ),
  );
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

test('Tauri approval status shows why a non-apply branch is not ready for scaffold apply', () => {
  const root = createFixture('approval-status-wrong-branch');
  commitFixture(root, 'codex/phase2-tauri-pre-scaffold-integration');

  const result = runStatus([], root);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok(result.stdout.includes('status: waiting-for-explicit-approval'));
  assert.ok(result.stdout.includes('required apply branch: codex/tauri-scaffold-real-materialization'));
  assert.ok(result.stdout.includes('current branch: codex/phase2-tauri-pre-scaffold-integration'));
  assert.ok(result.stdout.includes('branch matches required apply branch: no'));
  assert.ok(result.stdout.includes('git worktree clean: yes'));
  assert.ok(result.stdout.includes('scaffold directory present: no'));
  assert.ok(result.stdout.includes('apply branch exists: no'));
  assert.ok(result.stdout.includes('apply branch commit: unknown'));
  assert.ok(result.stdout.includes('apply branch contains current HEAD: unknown'));
  assert.ok(result.stdout.includes('current HEAD contains apply branch: unknown'));
  assert.ok(
    result.stdout.includes(
      'apply readiness note: Current branch does not match the required apply branch; apply preflight will reject scaffold writes.',
    ),
  );
});

test('Tauri approval status reports when the apply branch does not contain the current pre-scaffold HEAD', () => {
  const root = createFixture('approval-status-stale-apply-branch');
  commitFixture(root);
  runGit(root, ['switch', '-c', 'codex/current-pre-scaffold']);
  writeText(root, 'notes.txt', 'new pre-scaffold check\n');
  runGit(root, ['add', 'notes.txt']);
  runGit(root, ['-c', 'user.name=Topos Test', '-c', 'user.email=topos@example.test', 'commit', '-m', 'advance pre-scaffold']);

  const result = runStatus([], root);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok(result.stdout.includes('current branch: codex/current-pre-scaffold'));
  assert.ok(result.stdout.includes('branch matches required apply branch: no'));
  assert.ok(result.stdout.includes('apply branch exists: yes'));
  assert.ok(result.stdout.includes('apply branch contains current HEAD: no'));
  assert.ok(result.stdout.includes('current HEAD contains apply branch: yes'));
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
  assert.ok(
    result.stdout.includes(
      'ok read-only guard: target git status, git branch/HEAD refs, scaffold plan, approval checklist, package files, and planned scaffold files unchanged',
    ),
  );
  assert.ok(result.stdout.includes('approval decision check passed; explicit approval is still required before scaffold apply'));
});

test('Tauri approval decision JSON reports the read-only go/no-go summary', () => {
  const root = createFixture('approval-decision-json');
  commitFixture(root);

  const result = runDecision(['--json'], root);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  const summary = JSON.parse(result.stdout) as {
    status: string;
    mode: string;
    explicitApprovalStillRequired: boolean;
    scaffoldApplied: boolean;
    approval: {
      approvalChecklist: string;
      approvalPacketCommand: string;
      approvalDecisionCommand: string;
      approvalDecisionJsonCommand: string;
      approvalGateCommand: string;
      applyBranchName: string;
      applyPreflightCommand: string;
      applyCommand: string;
      approvalToken: string;
    };
    applyReadiness: {
      preflightCommand: string;
      requiredBranch: string | null;
      currentBranch: string | null;
      branchMatchesRequired: boolean | null;
      worktreeClean: boolean | null;
      scaffoldDir: string;
      hasScaffold: boolean;
      applyBranchState: {
        applyBranchExists: boolean | null;
        applyBranchCommit: string | null;
        currentCommit: string | null;
        applyBranchContainsCurrentHead: boolean | null;
        currentHeadContainsApplyBranch: boolean | null;
      };
      note: string | null;
    };
    steps: Array<{ name: string; ok: boolean; status: number }>;
    readOnlyGuard: { ok: boolean; failures: string[]; checked: string[] };
  };

  assert.equal(summary.status, 'passed');
  assert.equal(summary.mode, 'read-only');
  assert.equal(summary.explicitApprovalStillRequired, true);
  assert.equal(summary.scaffoldApplied, false);
  assert.equal(summary.approval.approvalChecklist, 'TAURI_SCAFFOLD_APPROVAL.md');
  assert.equal(summary.approval.approvalPacketCommand, 'npm run tauri:approval:packet');
  assert.equal(summary.approval.approvalDecisionCommand, 'npm run tauri:approval:decision');
  assert.equal(summary.approval.approvalDecisionJsonCommand, 'npm run tauri:approval:decision:json');
  assert.equal(summary.approval.approvalGateCommand, 'npm run tauri:approval:gate');
  assert.equal(summary.approval.applyBranchName, 'codex/tauri-scaffold-real-materialization');
  assert.equal(summary.approval.applyPreflightCommand, 'npm run tauri:scaffold:apply-preflight');
  assert.equal(
    summary.approval.applyCommand,
    'npm run tauri:scaffold:materialize -- --apply --approval-token APPLY_TAURI_SCAFFOLD',
  );
  assert.equal(summary.approval.approvalToken, 'APPLY_TAURI_SCAFFOLD');
  assert.equal(summary.applyReadiness.preflightCommand, 'npm run tauri:scaffold:apply-preflight');
  assert.equal(summary.applyReadiness.requiredBranch, 'codex/tauri-scaffold-real-materialization');
  assert.equal(summary.applyReadiness.currentBranch, 'codex/tauri-scaffold-real-materialization');
  assert.equal(summary.applyReadiness.branchMatchesRequired, true);
  assert.equal(summary.applyReadiness.worktreeClean, true);
  assert.equal(summary.applyReadiness.scaffoldDir, 'src-tauri');
  assert.equal(summary.applyReadiness.hasScaffold, false);
  assert.equal(summary.applyReadiness.applyBranchState.applyBranchExists, true);
  assert.equal(summary.applyReadiness.applyBranchState.applyBranchCommit, summary.applyReadiness.applyBranchState.currentCommit);
  assert.equal(summary.applyReadiness.applyBranchState.applyBranchContainsCurrentHead, true);
  assert.equal(summary.applyReadiness.applyBranchState.currentHeadContainsApplyBranch, true);
  assert.equal(summary.applyReadiness.note, null);
  assert.deepEqual(
    summary.steps.map((step) => step.name),
    ['approval ready', 'apply preflight', 'approval packet'],
  );
  assert.ok(summary.steps.every((step) => step.ok && step.status === 0));
  assert.equal(summary.readOnlyGuard.ok, true);
  assert.deepEqual(summary.readOnlyGuard.failures, []);
  assert.ok(summary.readOnlyGuard.checked.includes('target git status'));
  assert.ok(summary.readOnlyGuard.checked.includes('git branch and commit refs'));
  assert.ok(summary.readOnlyGuard.checked.includes('planned scaffold file existence'));
  assert.equal(result.stdout.includes('Topos Tauri approval decision check'), false);
});

test('Tauri approval decision read-only guard rejects git ref drift from substeps', () => {
  const root = createFixture('approval-decision-ref-drift');
  const decisionScript = createDecisionScriptWithBranchDrift(root);
  commitFixture(root);

  const result = runDecisionScript(decisionScript, ['--json'], root);

  assert.ok(result.status !== 0, result.stderr || result.stdout);
  const summary = JSON.parse(result.stdout) as {
    status: string;
    failedStep: string;
    failure: string;
    steps: Array<{ name: string; ok: boolean; status: number }>;
    readOnlyGuard: { ok: boolean; failures: string[]; checked: string[] };
  };

  assert.equal(summary.status, 'failed');
  assert.equal(summary.failedStep, 'read-only guard');
  assert.ok(summary.failure.includes('read-only boundary was violated'));
  assert.deepEqual(
    summary.steps.map((step) => step.name),
    ['approval ready', 'apply preflight', 'approval packet'],
  );
  assert.ok(summary.steps.every((step) => step.ok && step.status === 0));
  assert.equal(summary.readOnlyGuard.ok, false);
  assert.ok(summary.readOnlyGuard.checked.includes('git branch and commit refs'));
  assert.ok(summary.readOnlyGuard.failures.includes('approval decision read-only violation: git current branch changed'));
  assert.equal(existsSync(join(root, 'src-tauri/Cargo.toml')), false);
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

test('Tauri approval decision JSON reports the failed step without running later checks', () => {
  const root = createFixture('approval-decision-json-wrong-branch');
  commitFixture(root, 'codex/phase2-tauri-pre-scaffold-integration');

  const result = runDecision(['--json'], root);

  assert.ok(result.status !== 0, result.stderr || result.stdout);
  const summary = JSON.parse(result.stdout) as {
    status: string;
    failedStep: string;
    failure: string;
    explicitApprovalStillRequired: boolean;
    scaffoldApplied: boolean;
    approval: {
      approvalPacketCommand: string;
      approvalDecisionCommand: string;
      approvalDecisionJsonCommand: string;
      approvalGateCommand: string;
      applyBranchName: string;
      applyCommand: string;
    };
    applyReadiness: {
      preflightCommand: string;
      requiredBranch: string | null;
      currentBranch: string | null;
      branchMatchesRequired: boolean | null;
      worktreeClean: boolean | null;
      scaffoldDir: string;
      hasScaffold: boolean;
      applyBranchState: {
        applyBranchExists: boolean | null;
        applyBranchCommit: string | null;
        currentCommit: string | null;
        applyBranchContainsCurrentHead: boolean | null;
        currentHeadContainsApplyBranch: boolean | null;
      };
      note: string | null;
    };
    steps: Array<{ name: string; ok: boolean; status: number; stderrTail?: string }>;
    readOnlyGuard: null;
  };

  assert.equal(summary.status, 'failed');
  assert.equal(summary.failedStep, 'approval ready');
  assert.ok(summary.failure.includes('approval decision failed at: approval ready'));
  assert.equal(summary.explicitApprovalStillRequired, true);
  assert.equal(summary.scaffoldApplied, false);
  assert.equal(summary.approval.approvalPacketCommand, 'npm run tauri:approval:packet');
  assert.equal(summary.approval.approvalDecisionCommand, 'npm run tauri:approval:decision');
  assert.equal(summary.approval.approvalDecisionJsonCommand, 'npm run tauri:approval:decision:json');
  assert.equal(summary.approval.approvalGateCommand, 'npm run tauri:approval:gate');
  assert.equal(summary.approval.applyBranchName, 'codex/tauri-scaffold-real-materialization');
  assert.equal(
    summary.approval.applyCommand,
    'npm run tauri:scaffold:materialize -- --apply --approval-token APPLY_TAURI_SCAFFOLD',
  );
  assert.equal(summary.applyReadiness.preflightCommand, 'npm run tauri:scaffold:apply-preflight');
  assert.equal(summary.applyReadiness.requiredBranch, 'codex/tauri-scaffold-real-materialization');
  assert.equal(summary.applyReadiness.currentBranch, 'codex/phase2-tauri-pre-scaffold-integration');
  assert.equal(summary.applyReadiness.branchMatchesRequired, false);
  assert.equal(summary.applyReadiness.worktreeClean, true);
  assert.equal(summary.applyReadiness.scaffoldDir, 'src-tauri');
  assert.equal(summary.applyReadiness.hasScaffold, false);
  assert.equal(summary.applyReadiness.applyBranchState.applyBranchExists, false);
  assert.equal(summary.applyReadiness.applyBranchState.applyBranchCommit, null);
  assert.equal(typeof summary.applyReadiness.applyBranchState.currentCommit, 'string');
  assert.equal(summary.applyReadiness.applyBranchState.applyBranchContainsCurrentHead, null);
  assert.equal(summary.applyReadiness.applyBranchState.currentHeadContainsApplyBranch, null);
  assert.equal(
    summary.applyReadiness.note,
    'Current branch does not match the required apply branch; apply preflight will reject scaffold writes.',
  );
  assert.deepEqual(summary.steps.map((step) => step.name), ['approval ready']);
  assert.equal(summary.steps[0]?.ok, false);
  assert.ok(summary.steps[0]?.stderrTail?.includes('approval apply readiness requires current branch'));
  assert.equal(summary.readOnlyGuard, null);
  assert.equal(existsSync(join(root, 'src-tauri/Cargo.toml')), false);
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

test('Tauri approval status rejects unsafe planned scaffold paths', () => {
  const root = createFixture('unsafe-scaffold-paths', {
    planOverrides: {
      scaffoldFiles: [
        { path: '../escape.txt', requiredTokens: ['escape'] },
        { path: 'src-tauri/./Cargo.toml', requiredTokens: ['tauri'] },
      ],
    },
  });
  const result = runStatus([], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('planned scaffold path must be a safe relative slash path: ../escape.txt'));
  assert.ok(output.includes('planned scaffold path must be a safe relative slash path: src-tauri/./Cargo.toml'));
});

test('Tauri approval status rejects weak scaffold tokens and package specs', () => {
  const root = createFixture('weak-plan-shape', {
    planOverrides: {
      packageChanges: {
        dependencies: {
          '@tauri-apps/api': '',
        },
        devDependencies: {},
        scripts: {
          'tauri:dev': 'tauri dev',
        },
      },
      scaffoldFiles: [
        { path: 'src/main.tauri.tsx', requiredTokens: [] },
      ],
    },
  });
  const result = runStatus([], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('packageChanges.dependencies entries must be non-empty string values'));
  assert.ok(output.includes('packageChanges.devDependencies must be a non-empty object'));
  assert.ok(output.includes('planned scaffold file must include requiredTokens: src/main.tauri.tsx'));
  assert.ok(output.includes('planned scaffold file must include purpose: src/main.tauri.tsx'));
});

test('Tauri approval status rejects non-npm approval packet command', () => {
  const root = createFixture('non-npm-packet-command', {
    planOverrides: {
      approvalPacketCommand: 'node scripts/tauri-approval-status.mjs --print-packet',
    },
  });
  const result = runStatus([], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('approvalPacketCommand must be an npm run command'));
});

test('Tauri approval status rejects approval packet command without package script', () => {
  const root = createFixture('missing-packet-package-script', {
    planOverrides: {
      approvalPacketCommand: 'npm run missing:approval:packet',
    },
  });
  const result = runStatus([], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('approval packet package script missing: missing:approval:packet'));
});

test('Tauri approval status rejects non-npm approval decision commands', () => {
  const root = createFixture('non-npm-decision-commands', {
    planOverrides: {
      approvalDecisionCommand: 'node scripts/tauri-approval-decision.mjs',
      approvalDecisionJsonCommand: 'node scripts/tauri-approval-decision.mjs --json',
    },
  });
  const result = runStatus([], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('approvalDecisionCommand must be an npm run command'));
  assert.ok(output.includes('approvalDecisionJsonCommand must be an npm run command'));
});

test('Tauri approval status rejects approval decision commands without package scripts', () => {
  const root = createFixture('missing-decision-package-scripts', {
    planOverrides: {
      approvalDecisionCommand: 'npm run missing:approval:decision',
      approvalDecisionJsonCommand: 'npm run missing:approval:decision:json',
    },
  });
  const result = runStatus([], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('approval decision package script missing: missing:approval:decision'));
  assert.ok(output.includes('approval decision JSON package script missing: missing:approval:decision:json'));
});

test('Tauri approval status rejects approval gate command drift', () => {
  const root = createFixture('non-npm-approval-gate', {
    planOverrides: {
      approvalGateCommand: 'node scripts/final-approval-gate.mjs',
    },
  });
  const nonNpmResult = runStatus([], root);
  const nonNpmOutput = nonNpmResult.stdout + nonNpmResult.stderr;

  assert.ok(nonNpmResult.status !== 0, nonNpmOutput);
  assert.ok(nonNpmOutput.includes('approvalGateCommand must be an npm run command'));

  const missingScriptRoot = createFixture('missing-approval-gate-script', {
    planOverrides: {
      approvalGateCommand: 'npm run missing:approval:gate',
    },
  });
  const missingScriptResult = runStatus([], missingScriptRoot);
  const missingScriptOutput = missingScriptResult.stdout + missingScriptResult.stderr;

  assert.ok(missingScriptResult.status !== 0, missingScriptOutput);
  assert.ok(missingScriptOutput.includes('approval gate package script missing: missing:approval:gate'));
});

test('Tauri approval status rejects pre-approval gates missing the approval gate', () => {
  const root = createFixture('preapproval-gate-missing-approval-gate', {
    planOverrides: {
      preApprovalGates: [
        'npm run issues:gate',
        'npm run foundation:gate',
        'npm run browser:smoke:manifest',
        'npm run browser:smoke:verified',
        'npm run tauri:scaffold:plan',
        'npm run tauri:approval:status',
      ],
    },
  });
  const result = runStatus([], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('preApprovalGates must include approvalGateCommand: npm run tauri:approval:gate'));
});

test('Tauri approval status rejects pre-approval gates missing the approval decision JSON gate', () => {
  const root = createFixture('preapproval-gate-missing-decision-json-gate', {
    planOverrides: {
      preApprovalGates: [
        'npm run issues:gate',
        'npm run foundation:gate',
        'npm run browser:smoke:manifest',
        'npm run browser:smoke:verified',
        'npm run tauri:scaffold:plan',
        'npm run tauri:approval:status',
        'npm run tauri:approval:gate',
      ],
    },
  });
  const result = runStatus([], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(
    output.includes(
      'preApprovalGates must include approvalDecisionJsonCommand: npm run tauri:approval:decision:json',
    ),
  );
});

test('Tauri approval status rejects missing approval token coverage', () => {
  const root = createFixture('missing-token', { missingApprovalToken: true });
  const result = runStatus([], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('missing approval token: APPLY_TAURI_SCAFFOLD'));
  assert.ok(output.includes('missing approval token: npm run tauri:scaffold:materialize -- --apply --approval-token APPLY_TAURI_SCAFFOLD'));
});

test('Tauri approval status rejects missing approval decision read-only guard coverage', () => {
  const root = createFixture('missing-read-only-guard', { missingReadOnlyGuard: true });
  const result = runStatus([], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('missing approval token: git status'));
  assert.ok(output.includes('missing approval token: git branch'));
  assert.ok(output.includes('missing approval token: TAURI_SCAFFOLD_PLAN.json'));
  assert.ok(output.includes('missing approval token: approval checklist'));
  assert.ok(output.includes('missing approval token: package.json'));
  assert.ok(output.includes('missing approval token: package-lock.json'));
  assert.ok(output.includes('missing approval token: planned scaffold file'));
});

test('Tauri approval status rejects missing approval packet sections', () => {
  const root = createFixture('missing-packet-sections', {
    planOverrides: {
      postApprovalRunbook: ['npm run tauri:gate'],
      nativeCommands: [],
      desktopSmoke: [],
      nonGoals: [],
    },
  });
  const result = runStatus([], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('postApprovalRunbook must contain exactly 9 steps'));
  assert.ok(output.includes('postApprovalRunbook[0] must be npm run tauri:approval:ready'));
  assert.ok(output.includes('nativeCommands must be a non-empty array'));
  assert.ok(output.includes('desktopSmoke must be a non-empty string array'));
  assert.ok(output.includes('nonGoals must be a non-empty string array'));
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
