import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';

const planScript = resolve(process.cwd(), 'scripts/tauri-scaffold-plan.mjs');

interface PlannedScaffoldFile {
  path: string;
  purpose: string;
  requiredTokens: string[];
}

interface PlannedPackageChanges {
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
  scripts: Record<string, string>;
}

function runPlan(args: string[], cwd = process.cwd()) {
  return spawnSync(process.execPath, [planScript, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

function createFixture(name: string): string {
  const root = join(tmpdir(), `tessera-tauri-plan-${process.pid}-${name}`);
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });
  writeText(
    root,
    'package.json',
    JSON.stringify(
      {
        type: 'module',
        scripts: {
          'tauri:scaffold:plan': 'node scripts/tauri-scaffold-plan.mjs',
          'tauri:scaffold:template': 'node scripts/tauri-scaffold-template.mjs',
          'tauri:scaffold:materialize': 'node scripts/tauri-scaffold-materialize.mjs',
          'tauri:scaffold:apply-preflight': 'node scripts/tauri-scaffold-materialize.mjs --check-apply-target',
          'tauri:approval:status': 'node scripts/tauri-approval-status.mjs',
          'tauri:approval:packet': 'node scripts/tauri-approval-status.mjs --print-packet',
          'tauri:approval:ready': 'node scripts/tauri-approval-status.mjs --require-apply-ready',
          'tauri:approval:decision': 'node scripts/tauri-approval-decision.mjs',
          'tauri:approval:decision:json': 'node scripts/tauri-approval-decision.mjs --json',
          'tauri:approval:gate':
            'npm run tauri:approval:ready && npm run tauri:gate && npm run tauri:approval:decision:json && npm run tauri:approval:decision',
          'issues:gate': 'node scripts/issues-gate.mjs',
          'foundation:gate': 'node scripts/foundation-gate.mjs',
          'browser:smoke:manifest': 'node scripts/browser-smoke-manifest.mjs',
          'browser:smoke:results': 'node scripts/browser-smoke-results.mjs',
          'browser:smoke:template': 'node scripts/browser-smoke-results.mjs --print-template',
          'browser:smoke:verified': 'node scripts/browser-smoke-results.mjs --result BROWSER_SMOKE_RESULTS.json',
          'tauri:readiness': 'node scripts/tauri-readiness.mjs',
          'tauri:gate': 'node scripts/tauri-readiness.mjs --with-web-gates',
          'tauri:smoke:manifest': 'node scripts/browser-smoke-manifest.mjs --file TAURI_DESKTOP_SMOKE_MANIFEST.json',
          'tauri:smoke:template':
            'node scripts/browser-smoke-results.mjs --manifest TAURI_DESKTOP_SMOKE_MANIFEST.json --print-template',
          'tauri:smoke:required':
            'node scripts/browser-smoke-results.mjs --manifest TAURI_DESKTOP_SMOKE_MANIFEST.json --list-required',
          'tauri:smoke:results':
            'node scripts/browser-smoke-results.mjs --manifest TAURI_DESKTOP_SMOKE_MANIFEST.json',
          'tauri:smoke:write-template':
            'node scripts/browser-smoke-results.mjs --manifest TAURI_DESKTOP_SMOKE_MANIFEST.json --write-template TAURI_DESKTOP_SMOKE_RESULTS.json',
          'tauri:smoke:verified':
            'node scripts/browser-smoke-results.mjs --manifest TAURI_DESKTOP_SMOKE_MANIFEST.json --result TAURI_DESKTOP_SMOKE_RESULTS.json',
        },
      },
      null,
      2,
    ),
  );
  writeText(
    root,
    'TAURI_SCAFFOLD_CONTRACT.md',
    [
      '@tauri-apps/api',
      '@tauri-apps/plugin-dialog',
      '@tauri-apps/cli',
      'src/main.tauri.tsx',
      'src-tauri/Cargo.toml',
      'topos_read_text_file',
      'topos_write_text_file',
      'tessera_read_text_file',
      'path',
      'contents',
      'tauri:dev',
      'tauri dev',
      'npm run tauri:approval:packet',
      'npm run tauri:approval:decision',
      'npm run tauri:approval:decision:json',
      'npm run tauri:approval:gate',
      'npm run tauri:approval:ready',
      'npm run tauri:scaffold:apply-preflight',
      'codex/tauri-scaffold-real-materialization',
    ].join('\n'),
  );
  writeText(
    root,
    'TAURI_PLAN.md',
    [
      'npm run issues:gate',
      'npm run foundation:gate',
      'npm run browser:smoke:manifest',
      'npm run browser:smoke:results -- --list-required',
      'npm run browser:smoke:template',
      'npm run browser:smoke:verified',
      'npm run tauri:scaffold:plan',
      'npm run tauri:scaffold:template',
      'npm run tauri:scaffold:materialize',
      'npm run tauri:approval:status',
      'npm run tauri:approval:packet',
      'npm run tauri:approval:decision',
      'npm run tauri:approval:decision:json',
      'npm run tauri:approval:gate',
      'npm run tauri:approval:ready',
      'npm run tauri:smoke:manifest',
      'npm run tauri:smoke:required',
      'npm run tauri:smoke:template',
      'npm run tauri:approval:ready',
      'npm run tauri:scaffold:apply-preflight',
      'npm run tauri:scaffold:materialize -- --apply --approval-token APPLY_TAURI_SCAFFOLD',
      'npm install',
      'npm run tauri:readiness',
      'npm run tauri:gate',
      'npm run tauri:dev',
      'npm run tauri:smoke:template',
      'npm run tauri:smoke:results -- --result <file>',
      'codex/tauri-scaffold-real-materialization',
      'tauri:build',
      'tauri build',
    ].join('\n'),
  );
  writeText(
    root,
    'TAURI_SCAFFOLD_APPROVAL.md',
    [
      '@tauri-apps/api',
      '@tauri-apps/plugin-dialog',
      '@tauri-apps/cli',
      'src/main.tauri.tsx',
      'src-tauri/Cargo.toml',
      'topos_read_text_file',
      'topos_write_text_file',
      'tessera_read_text_file',
      'tessera_write_text_file',
      'path',
      'contents',
      'tauri:dev',
      'tauri dev',
      'tauri:build',
      'tauri build',
      'npm run issues:gate',
      'npm run foundation:gate',
      'npm run browser:smoke:manifest',
      'npm run browser:smoke:results -- --list-required',
      'npm run browser:smoke:template',
      'npm run browser:smoke:verified',
      'npm run tauri:scaffold:plan',
      'npm run tauri:scaffold:template',
      'npm run tauri:scaffold:materialize',
      'npm run tauri:approval:status',
      'npm run tauri:approval:packet',
      'npm run tauri:approval:decision',
      'npm run tauri:approval:decision:json',
      'npm run tauri:approval:gate',
      'npm run tauri:approval:ready',
      'npm run tauri:gate',
      'npm run tauri:smoke:manifest',
      'npm run tauri:smoke:required',
      'npm run tauri:smoke:template',
      'npm run tauri:approval:ready',
      'npm run tauri:scaffold:apply-preflight',
      'npm run tauri:scaffold:materialize -- --apply --approval-token APPLY_TAURI_SCAFFOLD',
      'npm install',
      'npm run tauri:readiness',
      'npm run tauri:dev',
      'npm run tauri:smoke:template',
      'npm run tauri:smoke:results -- --result <file>',
      'codex/tauri-scaffold-real-materialization',
      'sync',
      'APPLY_TAURI_SCAFFOLD',
      'npm run tauri:scaffold:materialize -- --apply --approval-token APPLY_TAURI_SCAFFOLD',
    ].join('\n'),
  );
  writeText(
    root,
    'TAURI_DESKTOP_SMOKE_MANIFEST.json',
    JSON.stringify(
      {
        schemaVersion: 1,
        suites: [
          {
            id: 'tauri-desktop-mvp',
            scenarios: [
              {
                id: 'tauri-shell-launch-native-bridge',
                requiredEvidenceTokens: ['`npm run tauri:gate` passes.'],
                assertions: ['npm run tauri:gate'],
              },
            ],
          },
        ],
      },
      null,
      2,
    ),
  );
  return root;
}

function writeText(root: string, path: string, text: string): void {
  const fullPath = join(root, path);
  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, text);
}

function writePlan(root: string, overrides: Record<string, unknown> = {}): void {
  const plan = {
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
      'npm run browser:smoke:results -- --list-required',
      'npm run browser:smoke:template',
      'npm run browser:smoke:verified',
      'npm run tauri:scaffold:plan',
      'npm run tauri:scaffold:template',
      'npm run tauri:scaffold:materialize',
      'npm run tauri:approval:status',
      'npm run tauri:smoke:manifest',
      'npm run tauri:smoke:required',
      'npm run tauri:smoke:template',
      'npm run tauri:readiness',
      'npm run tauri:gate',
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
        purpose: 'entry',
        requiredTokens: ['bootstrapToposTauriApp'],
      },
      {
        path: 'src-tauri/Cargo.toml',
        purpose: 'manifest',
        requiredTokens: ['tauri'],
      },
    ],
    nativeCommands: [
      {
        name: 'topos_read_text_file',
        args: ['path'],
        return: 'Result<String, String>',
      },
      {
        name: 'topos_write_text_file',
        args: ['path', 'contents'],
        return: 'Result<(), String>',
      },
      {
        name: 'tessera_read_text_file',
        args: ['path'],
        return: 'Result<String, String>',
        compatibility: 'legacy alias',
      },
      {
        name: 'tessera_write_text_file',
        args: ['path', 'contents'],
        return: 'Result<(), String>',
        compatibility: 'legacy alias',
      },
    ],
    desktopSmoke: ['npm run tauri:gate'],
    nonGoals: ['sync'],
    ...overrides,
  };

  writeText(root, 'TAURI_SCAFFOLD_PLAN.json', JSON.stringify(plan, null, 2));
}

test('Tauri scaffold plan lists planned files and package changes', () => {
  const validationResult = runPlan([]);
  const filesResult = runPlan(['--list-files']);
  const packageResult = runPlan(['--list-package-changes']);
  const runbookResult = runPlan(['--list-post-approval-runbook']);

  assert.equal(validationResult.status, 0, validationResult.stderr || validationResult.stdout);
  assert.equal(filesResult.status, 0, filesResult.stderr || filesResult.stdout);
  assert.equal(packageResult.status, 0, packageResult.stderr || packageResult.stdout);
  assert.equal(runbookResult.status, 0, runbookResult.stderr || runbookResult.stdout);

  assert.ok(
    validationResult.stdout.includes(
      'approval desktop smoke documented: Phase 3 browser smokes from BROWSER_SMOKE_MANIFEST.json still pass',
    ),
  );
  assert.ok(
    validationResult.stdout.includes(
      'approval desktop smoke documented: browser smoke runner output starts from `npm run browser:smoke:template` and is validated with `npm run browser:smoke:results -- --result <file>`',
    ),
  );
  assert.ok(
    validationResult.stdout.includes(
      'approval desktop smoke documented: npm run tauri:bundle:gate',
    ),
  );
  assert.ok(
    validationResult.stdout.includes(
      'approval desktop smoke documented: npm run tauri:bundle:smoke',
    ),
  );
  assert.ok(
    validationResult.stdout.includes(
      'desktop smoke manifest covers: Topos.app is generated with local.topos.desktop as its bundle identifier',
    ),
  );
  assert.ok(
    validationResult.stdout.includes(
      'desktop smoke manifest covers: Topos.app release bundle executable records the native bridge startup smoke',
    ),
  );
  assert.ok(
    validationResult.stdout.includes(
      'apply branch name documented: codex/tauri-scaffold-real-materialization',
    ),
  );
  assert.ok(
    validationResult.stdout.includes(
      'approval apply branch name documented: codex/tauri-scaffold-real-materialization',
    ),
  );
  assert.ok(
    validationResult.stdout.includes(
      'approval packet command documented: npm run tauri:approval:packet',
    ),
  );
  assert.ok(validationResult.stdout.includes('approvalPacketCommand npm script: tauri:approval:packet'));
  assert.ok(
    validationResult.stdout.includes(
      'approval packet package script exists: tauri:approval:packet',
    ),
  );
  assert.ok(
    validationResult.stdout.includes(
      'approval decision command documented: npm run tauri:approval:decision',
    ),
  );
  assert.ok(validationResult.stdout.includes('approvalDecisionCommand npm script: tauri:approval:decision'));
  assert.ok(
    validationResult.stdout.includes(
      'approval decision package script exists: tauri:approval:decision',
    ),
  );
  assert.ok(
    validationResult.stdout.includes(
      'approval decision JSON command documented: npm run tauri:approval:decision:json',
    ),
  );
  assert.ok(validationResult.stdout.includes('approvalDecisionJsonCommand npm script: tauri:approval:decision:json'));
  assert.ok(
    validationResult.stdout.includes(
      'approval decision JSON package script exists: tauri:approval:decision:json',
    ),
  );
  assert.ok(
    validationResult.stdout.includes(
      'approval gate command documented: npm run tauri:approval:gate',
    ),
  );
  assert.ok(validationResult.stdout.includes('approvalGateCommand npm script: tauri:approval:gate'));
  assert.ok(
    validationResult.stdout.includes(
      'approval gate package script exists: tauri:approval:gate',
    ),
  );
  assert.ok(
    validationResult.stdout.includes(
      'desktop smoke manifest covers: Phase 3 browser smokes from BROWSER_SMOKE_MANIFEST.json still pass',
    ),
  );

  const files = JSON.parse(filesResult.stdout) as PlannedScaffoldFile[];
  const packageChanges = JSON.parse(packageResult.stdout) as PlannedPackageChanges;
  const postApprovalRunbook = JSON.parse(runbookResult.stdout) as string[];

  assert.deepEqual(
    files.map((file) => file.path),
    [
      'src-tauri/Cargo.toml',
      'src-tauri/build.rs',
      'src-tauri/capabilities/default.json',
      'src-tauri/Info.plist',
      'src-tauri/icons/32x32.png',
      'src-tauri/icons/128x128.png',
      'src-tauri/icons/128x128@2x.png',
      'src-tauri/icons/icon.icns',
      'src-tauri/icons/icon.png',
      'src-tauri/tauri.conf.json',
      'src-tauri/src/lib.rs',
      'src-tauri/src/main.rs',
      'src/main.tauri.tsx',
    ],
  );
  assert.equal(packageChanges.dependencies['@tauri-apps/api'], '2');
  assert.equal(packageChanges.dependencies['@tauri-apps/plugin-dialog'], '2');
  assert.equal(packageChanges.devDependencies['@tauri-apps/cli'], '2');
  assert.equal(packageChanges.scripts['tauri:dev'], 'tauri dev');
  assert.equal(packageChanges.scripts['tauri:build'], 'tauri build');
  assert.deepEqual(postApprovalRunbook, [
    'npm run tauri:approval:ready',
    'npm run tauri:scaffold:apply-preflight',
    'npm run tauri:scaffold:materialize -- --apply --approval-token APPLY_TAURI_SCAFFOLD',
    'npm install',
    'npm run tauri:readiness',
    'npm run tauri:gate',
    'npm run tauri:dev',
    'npm run tauri:smoke:template',
    'npm run tauri:smoke:results -- --result <file>',
  ]);
});

test('Tauri scaffold plan rejects non-npm approval packet command', () => {
  const root = createFixture('non-npm-packet-command');
  writePlan(root, {
    approvalPacketCommand: 'node scripts/tauri-approval-status.mjs --print-packet',
  });

  const result = runPlan(['--plan', 'TAURI_SCAFFOLD_PLAN.json'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('approvalPacketCommand must be an npm run command'));
});

test('Tauri scaffold plan rejects approval packet command without package script', () => {
  const root = createFixture('missing-packet-package-script');
  writePlan(root, {
    approvalPacketCommand: 'npm run missing:approval:packet',
  });

  const result = runPlan(['--plan', 'TAURI_SCAFFOLD_PLAN.json'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('approval packet package script missing: missing:approval:packet'));
});

test('Tauri scaffold plan rejects non-npm approval decision commands', () => {
  const root = createFixture('non-npm-decision-commands');
  writePlan(root, {
    approvalDecisionCommand: 'node scripts/tauri-approval-decision.mjs',
    approvalDecisionJsonCommand: 'node scripts/tauri-approval-decision.mjs --json',
  });

  const result = runPlan(['--plan', 'TAURI_SCAFFOLD_PLAN.json'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('approvalDecisionCommand must be an npm run command'));
  assert.ok(output.includes('approvalDecisionJsonCommand must be an npm run command'));
});

test('Tauri scaffold plan rejects approval decision commands without package scripts', () => {
  const root = createFixture('missing-decision-package-scripts');
  writePlan(root, {
    approvalDecisionCommand: 'npm run missing:approval:decision',
    approvalDecisionJsonCommand: 'npm run missing:approval:decision:json',
  });

  const result = runPlan(['--plan', 'TAURI_SCAFFOLD_PLAN.json'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('approval decision package script missing: missing:approval:decision'));
  assert.ok(output.includes('approval decision JSON package script missing: missing:approval:decision:json'));
});

test('Tauri scaffold plan rejects approval gate command drift', () => {
  const root = createFixture('approval-gate-command-drift');
  writePlan(root, {
    approvalGateCommand: 'node scripts/final-approval-gate.mjs',
  });

  const nonNpmResult = runPlan(['--plan', 'TAURI_SCAFFOLD_PLAN.json'], root);
  const nonNpmOutput = nonNpmResult.stdout + nonNpmResult.stderr;

  assert.ok(nonNpmResult.status !== 0, nonNpmOutput);
  assert.ok(nonNpmOutput.includes('approvalGateCommand must be an npm run command'));

  writePlan(root, {
    approvalGateCommand: 'npm run missing:approval:gate',
  });

  const missingScriptResult = runPlan(['--plan', 'TAURI_SCAFFOLD_PLAN.json'], root);
  const missingScriptOutput = missingScriptResult.stdout + missingScriptResult.stderr;

  assert.ok(missingScriptResult.status !== 0, missingScriptOutput);
  assert.ok(missingScriptOutput.includes('approval gate package script missing: missing:approval:gate'));
});

test('Tauri scaffold plan rejects pre-approval gates missing the approval gate', () => {
  const root = createFixture('preapproval-gate-missing-approval-gate');
  writePlan(root, {
    preApprovalGates: [
      'npm run issues:gate',
      'npm run foundation:gate',
      'npm run browser:smoke:manifest',
      'npm run browser:smoke:results -- --list-required',
      'npm run browser:smoke:template',
      'npm run browser:smoke:verified',
      'npm run tauri:scaffold:plan',
      'npm run tauri:scaffold:template',
      'npm run tauri:scaffold:materialize',
      'npm run tauri:approval:status',
      'npm run tauri:smoke:manifest',
      'npm run tauri:smoke:required',
      'npm run tauri:smoke:template',
      'npm run tauri:readiness',
      'npm run tauri:gate',
      'npm run tauri:approval:decision:json',
    ],
  });

  const result = runPlan(['--plan', 'TAURI_SCAFFOLD_PLAN.json'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('preApprovalGates must include approvalGateCommand: npm run tauri:approval:gate'));
});

test('Tauri scaffold plan rejects pre-approval gates missing the approval decision JSON gate', () => {
  const root = createFixture('preapproval-gate-missing-decision-json-gate');
  writePlan(root, {
    preApprovalGates: [
      'npm run issues:gate',
      'npm run foundation:gate',
      'npm run browser:smoke:manifest',
      'npm run browser:smoke:results -- --list-required',
      'npm run browser:smoke:template',
      'npm run browser:smoke:verified',
      'npm run tauri:scaffold:plan',
      'npm run tauri:scaffold:template',
      'npm run tauri:scaffold:materialize',
      'npm run tauri:approval:status',
      'npm run tauri:smoke:manifest',
      'npm run tauri:smoke:required',
      'npm run tauri:smoke:template',
      'npm run tauri:readiness',
      'npm run tauri:gate',
      'npm run tauri:approval:gate',
    ],
  });

  const result = runPlan(['--plan', 'TAURI_SCAFFOLD_PLAN.json'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(
    output.includes(
      'preApprovalGates must include approvalDecisionJsonCommand: npm run tauri:approval:decision:json',
    ),
  );
});

test('Tauri scaffold plan rejects desktop smoke manifest drift', () => {
  const root = createFixture('desktop-smoke-manifest-drift');
  writePlan(root, {
    desktopSmoke: ['new desktop-only smoke behavior'],
  });

  const result = runPlan(['--plan', 'TAURI_SCAFFOLD_PLAN.json'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(
    output.includes(
      'desktopSmoke entry missing from TAURI_DESKTOP_SMOKE_MANIFEST.json: new desktop-only smoke behavior',
    ),
  );
});

test('Tauri scaffold plan rejects duplicate scaffold files', () => {
  const root = createFixture('duplicate-files');
  writePlan(root, {
    scaffoldFiles: [
      {
        path: 'src/main.tauri.tsx',
        purpose: 'entry',
        requiredTokens: ['bootstrapToposTauriApp'],
      },
      {
        path: 'src/main.tauri.tsx',
        purpose: 'entry copy',
        requiredTokens: ['bootstrapToposTauriApp'],
      },
    ],
  });

  const result = runPlan(['--plan', 'TAURI_SCAFFOLD_PLAN.json'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('Duplicate scaffold file path: src/main.tauri.tsx'));
});

test('Tauri scaffold plan rejects unsafe scaffold file paths', () => {
  const root = createFixture('unsafe-file-paths');
  writePlan(root, {
    scaffoldFiles: [
      {
        path: '../src-tauri/Cargo.toml',
        purpose: 'parent traversal',
        requiredTokens: ['tauri'],
      },
      {
        path: '/tmp/src-tauri/Cargo.toml',
        purpose: 'absolute path',
        requiredTokens: ['tauri'],
      },
      {
        path: 'src-tauri/./Cargo.toml',
        purpose: 'dot segment',
        requiredTokens: ['tauri'],
      },
      {
        path: 'src-tauri\\Cargo.toml',
        purpose: 'backslash path',
        requiredTokens: ['tauri'],
      },
    ],
  });

  const result = runPlan(['--plan', 'TAURI_SCAFFOLD_PLAN.json'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(
    output.includes(
      'scaffoldFiles[0].path must be a safe relative slash path without absolute roots, dot segments, or parent traversal: ../src-tauri/Cargo.toml',
    ),
  );
  assert.ok(
    output.includes(
      'scaffoldFiles[1].path must be a safe relative slash path without absolute roots, dot segments, or parent traversal: /tmp/src-tauri/Cargo.toml',
    ),
  );
  assert.ok(
    output.includes(
      'scaffoldFiles[2].path must be a safe relative slash path without absolute roots, dot segments, or parent traversal: src-tauri/./Cargo.toml',
    ),
  );
  assert.ok(
    output.includes(
      'scaffoldFiles[3].path must be a safe relative slash path without absolute roots, dot segments, or parent traversal: src-tauri\\Cargo.toml',
    ),
  );
});

test('Tauri scaffold plan rejects post-approval runbook order drift', () => {
  const root = createFixture('runbook-order-drift');
  writePlan(root, {
    postApprovalRunbook: [
      'npm run tauri:scaffold:materialize -- --apply --approval-token APPLY_TAURI_SCAFFOLD',
      'npm install',
      'npm run tauri:gate',
      'npm run tauri:readiness',
      'npm run tauri:dev',
      'npm run tauri:smoke:template',
      'npm run tauri:smoke:results -- --result <file>',
    ],
  });

  const result = runPlan(['--plan', 'TAURI_SCAFFOLD_PLAN.json'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('postApprovalRunbook[0] must be npm run tauri:approval:ready'));
  assert.ok(output.includes('postApprovalRunbook[3] must be npm install'));
  assert.ok(output.includes('postApprovalRunbook[5] must be npm run tauri:gate'));
});

test('Tauri scaffold plan rejects contract and package drift', () => {
  const root = createFixture('contract-drift');
  writePlan(root, {
    preApprovalGates: ['npm run missing:gate'],
    postApprovalRunbook: ['npm run missing:after'],
    packageChanges: {
      dependencies: {
        '@tauri-apps/api': '2',
      },
      devDependencies: {
        '@tauri-apps/cli': '2',
      },
      scripts: {
        'tauri:dev': 'tauri dev',
      },
    },
    nativeCommands: [
      {
        name: 'tessera_missing_command',
        args: ['path'],
        return: 'Result<String, String>',
      },
    ],
  });

  const result = runPlan(['--plan', 'TAURI_SCAFFOLD_PLAN.json'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('missing documentation token: npm run missing:gate'));
  assert.ok(output.includes('pre-approval package script missing: missing:gate'));
  assert.ok(output.includes('missing documentation token: npm run missing:after'));
  assert.ok(output.includes('post-approval package script missing or unplanned: missing:after'));
  assert.ok(output.includes('missing documentation token: tessera_missing_command'));
});

test('Tauri scaffold plan rejects approval checklist drift', () => {
  const root = createFixture('approval-drift');
  writeText(root, 'TAURI_SCAFFOLD_APPROVAL.md', 'npm run foundation:gate\n');
  writePlan(root);

  const result = runPlan(['--plan', 'TAURI_SCAFFOLD_PLAN.json'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('missing documentation token: APPLY_TAURI_SCAFFOLD'));
  assert.ok(output.includes('missing documentation token: codex/tauri-scaffold-real-materialization'));
  assert.ok(output.includes('missing documentation token: @tauri-apps/api'));
  assert.ok(output.includes('missing documentation token: src/main.tauri.tsx'));
});
