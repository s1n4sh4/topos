import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';

const materializeScript = resolve(process.cwd(), 'scripts/tauri-scaffold-materialize.mjs');

interface MaterializedFile {
  path: string;
  templatePath: string;
  destinationPath: string;
  templateExists: boolean;
  destinationExists: boolean;
}

function runMaterialize(args: string[], cwd = process.cwd()) {
  return spawnSync(process.execPath, [materializeScript, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

function createFixture(name: string): string {
  const root = join(tmpdir(), `tessera-tauri-materialize-${process.pid}-${name}`);
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });
  return root;
}

function writeText(root: string, path: string, text: string): void {
  const fullPath = join(root, path);
  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, text);
}

function writePlan(root: string, overrides: Record<string, unknown> = {}): void {
  writeText(
    root,
    'TAURI_SCAFFOLD_PLAN.json',
    JSON.stringify(
      {
        schemaVersion: 1,
        approvalRequired: true,
        approvalGateCommand: 'npm run tauri:approval:gate',
        applyBranchName: 'codex/tauri-scaffold-real-materialization',
        preApprovalGates: ['npm run tauri:approval:gate'],
        postApprovalRunbook: [
          'npm run tauri:approval:ready',
          'npm run tauri:scaffold:apply-preflight',
          'npm run tauri:scaffold:materialize -- --apply --approval-token APPLY_TAURI_SCAFFOLD',
        ],
        scaffoldFiles: [
          {
            path: 'src-tauri/Cargo.toml',
            requiredTokens: ['tauri'],
          },
          {
            path: 'src/main.tauri.tsx',
            requiredTokens: ['bootstrapToposTauriApp'],
          },
        ],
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
        ...overrides,
      },
      null,
      2,
    ),
  );
}

function writeTemplates(root: string): void {
  writeText(root, 'templates/tauri-scaffold/src-tauri/Cargo.toml', '[dependencies]\ntauri = "2"\n');
  writeText(
    root,
    'templates/tauri-scaffold/src/main.tauri.tsx',
    'bootstrapToposTauriApp({ deps: {} });\n',
  );
}

function writePackage(root: string, overrides: Record<string, unknown> = {}): void {
  writeText(
    root,
    'out/package.json',
    JSON.stringify(
      {
        type: 'module',
        scripts: {
          dev: 'vite',
        },
        dependencies: {
          react: '19',
        },
        ...overrides,
      },
      null,
      2,
    ),
  );
}

function runGit(cwd: string, args: string[]): void {
  const result = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
}

function commitTargetPackage(root: string, branchName = 'codex/tauri-scaffold-real-materialization'): void {
  const target = join(root, 'out');
  runGit(target, ['init']);
  runGit(target, ['add', 'package.json']);
  runGit(target, ['-c', 'user.name=Tessera Test', '-c', 'user.email=tessera@example.test', 'commit', '-m', 'init']);
  runGit(target, ['branch', '-M', branchName]);
}

test('Tauri scaffold materialize lists real planned destinations without writing', () => {
  const result = runMaterialize(['--list']);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  const rows = JSON.parse(result.stdout) as MaterializedFile[];

  assert.deepEqual(
    rows.map((row) => row.path),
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
  assert.ok(rows.every((row) => row.templateExists));
});

test('Tauri scaffold materialize refuses list mode with apply', () => {
  const root = createFixture('list-with-apply');
  writePlan(root);
  writeTemplates(root);
  writePackage(root);

  const result = runMaterialize(
    ['--target', 'out', '--list', '--apply', '--approval-token', 'APPLY_TAURI_SCAFFOLD'],
    root,
  );
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('--list cannot be combined with --apply or --check-apply-target'));
  assert.equal(existsSync(join(root, 'out/src-tauri/Cargo.toml')), false);
  assert.equal(readFileSync(join(root, 'out/package.json'), 'utf8').includes('"@tauri-apps/api"'), false);
});

test('Tauri scaffold materialize refuses list mode with apply preflight', () => {
  const root = createFixture('list-with-apply-preflight');
  writePlan(root);
  writeTemplates(root);
  writePackage(root);
  commitTargetPackage(root);

  const result = runMaterialize(['--target', 'out', '--list', '--check-apply-target'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('--list cannot be combined with --apply or --check-apply-target'));
  assert.equal(existsSync(join(root, 'out/src-tauri/Cargo.toml')), false);
  assert.equal(readFileSync(join(root, 'out/package.json'), 'utf8').includes('"@tauri-apps/api"'), false);
});

test('Tauri scaffold materialize refuses to apply without the approval token', () => {
  const root = createFixture('missing-token');
  writePlan(root);
  writeTemplates(root);
  writePackage(root);

  const result = runMaterialize(['--target', 'out', '--apply'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('--apply requires --approval-token APPLY_TAURI_SCAFFOLD'));
});

test('Tauri scaffold materialize rejects unsafe scaffold file paths before writing', () => {
  const root = createFixture('unsafe-path');
  writePlan(root, {
    scaffoldFiles: [
      {
        path: '../escape.txt',
        requiredTokens: ['tauri'],
      },
      {
        path: 'src-tauri/./Cargo.toml',
        requiredTokens: ['tauri'],
      },
    ],
  });
  writePackage(root);

  const result = runMaterialize(
    ['--target', 'out', '--apply', '--approval-token', 'APPLY_TAURI_SCAFFOLD'],
    root,
  );
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('unsafe scaffold file path: ../escape.txt'));
  assert.ok(output.includes('unsafe scaffold file path: src-tauri/./Cargo.toml'));
  assert.equal(existsSync(join(root, 'escape.txt')), false);
  assert.equal(existsSync(join(root, 'out/src-tauri/Cargo.toml')), false);
  assert.equal(readFileSync(join(root, 'out/package.json'), 'utf8').includes('"@tauri-apps/api"'), false);
});

test('Tauri scaffold materialize applies templates to an approved target', () => {
  const root = createFixture('apply');
  writePlan(root);
  writeTemplates(root);
  writePackage(root);

  const result = runMaterialize(
    ['--target', 'out', '--apply', '--approval-token', 'APPLY_TAURI_SCAFFOLD'],
    root,
  );

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(readFileSync(join(root, 'out/src-tauri/Cargo.toml'), 'utf8'), '[dependencies]\ntauri = "2"\n');
  assert.equal(
    readFileSync(join(root, 'out/src/main.tauri.tsx'), 'utf8'),
    'bootstrapToposTauriApp({ deps: {} });\n',
  );
  const packageJson = JSON.parse(readFileSync(join(root, 'out/package.json'), 'utf8')) as {
    dependencies: Record<string, string>;
    devDependencies: Record<string, string>;
    scripts: Record<string, string>;
  };
  assert.equal(packageJson.dependencies.react, '19');
  assert.equal(packageJson.dependencies['@tauri-apps/api'], '2');
  assert.equal(packageJson.devDependencies['@tauri-apps/cli'], '2');
  assert.equal(packageJson.scripts.dev, 'vite');
  assert.equal(packageJson.scripts['tauri:dev'], 'tauri dev');
});

test('Tauri scaffold materialize refuses to apply into a dirty git worktree', () => {
  const root = createFixture('dirty-git-worktree');
  writePlan(root);
  writeTemplates(root);
  writePackage(root);
  commitTargetPackage(root);
  writeText(root, 'out/notes.txt', 'unrelated work in progress\n');

  const result = runMaterialize(
    ['--target', 'out', '--apply', '--approval-token', 'APPLY_TAURI_SCAFFOLD'],
    root,
  );
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('target git worktree must be clean before scaffold apply'));
  assert.equal(existsSync(join(root, 'out/src-tauri/Cargo.toml')), false);
  assert.equal(readFileSync(join(root, 'out/package.json'), 'utf8').includes('"@tauri-apps/api"'), false);
});

test('Tauri scaffold materialize applies into a clean git worktree', () => {
  const root = createFixture('clean-git-worktree');
  writePlan(root);
  writeTemplates(root);
  writePackage(root);
  commitTargetPackage(root);

  const result = runMaterialize(
    ['--target', 'out', '--apply', '--approval-token', 'APPLY_TAURI_SCAFFOLD'],
    root,
  );
  const output = result.stdout + result.stderr;

  assert.equal(result.status, 0, output);
  assert.ok(output.includes('target git branch allowed for scaffold apply: codex/tauri-scaffold-real-materialization'));
  assert.ok(output.includes('target git worktree clean before scaffold apply'));
  assert.equal(readFileSync(join(root, 'out/src-tauri/Cargo.toml'), 'utf8'), '[dependencies]\ntauri = "2"\n');
});

test('Tauri scaffold materialize apply preflight checks target without writing', () => {
  const root = createFixture('apply-preflight-clean-git-worktree');
  writePlan(root);
  writeTemplates(root);
  writePackage(root);
  commitTargetPackage(root);

  const result = runMaterialize(['--target', 'out', '--check-apply-target'], root);
  const output = result.stdout + result.stderr;

  assert.equal(result.status, 0, output);
  assert.ok(output.includes('mode: apply-preflight'));
  assert.ok(output.includes('target git branch allowed for scaffold apply: codex/tauri-scaffold-real-materialization'));
  assert.ok(output.includes('target git worktree clean before scaffold apply'));
  assert.ok(output.includes('apply-preflight only; no scaffold files or package.json changes were written'));
  assert.equal(existsSync(join(root, 'out/src-tauri/Cargo.toml')), false);
  assert.equal(readFileSync(join(root, 'out/package.json'), 'utf8').includes('"@tauri-apps/api"'), false);
});

test('Tauri scaffold materialize apply preflight rejects template required token drift', () => {
  const root = createFixture('apply-preflight-template-token-drift');
  writePlan(root);
  writeTemplates(root);
  writeText(root, 'templates/tauri-scaffold/src/main.tauri.tsx', 'mountToposApp();\n');
  writePackage(root);
  commitTargetPackage(root);

  const result = runMaterialize(['--target', 'out', '--check-apply-target'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(
    output.includes(
      'template missing required token: templates/tauri-scaffold/src/main.tauri.tsx -> bootstrapToposTauriApp',
    ),
  );
  assert.equal(existsSync(join(root, 'out/src/main.tauri.tsx')), false);
  assert.equal(readFileSync(join(root, 'out/package.json'), 'utf8').includes('"@tauri-apps/api"'), false);
});

test('Tauri scaffold materialize apply preflight refuses a non-apply branch without requiring token', () => {
  const root = createFixture('apply-preflight-wrong-branch');
  writePlan(root);
  writeTemplates(root);
  writePackage(root);
  commitTargetPackage(root, 'codex/tauri-scaffold-branch-guard');

  const result = runMaterialize(['--target', 'out', '--check-apply-target'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(!output.includes('--apply requires --approval-token APPLY_TAURI_SCAFFOLD'));
  assert.ok(
    output.includes(
      'target git branch must be codex/tauri-scaffold-real-materialization before scaffold apply (current: codex/tauri-scaffold-branch-guard)',
    ),
  );
  assert.equal(existsSync(join(root, 'out/src-tauri/Cargo.toml')), false);
  assert.equal(readFileSync(join(root, 'out/package.json'), 'utf8').includes('"@tauri-apps/api"'), false);
});

test('Tauri scaffold materialize apply preflight refuses pre-existing planned package entries', () => {
  const root = createFixture('apply-preflight-premature-package');
  writePlan(root);
  writeTemplates(root);
  writePackage(root, {
    dependencies: {
      react: '19',
      '@tauri-apps/api': '2',
    },
  });
  commitTargetPackage(root);

  const result = runMaterialize(['--target', 'out', '--check-apply-target'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('planned package entry already exists before scaffold apply: dependencies.@tauri-apps/api'));
  assert.equal(existsSync(join(root, 'out/src-tauri/Cargo.toml')), false);
});

test('Tauri scaffold materialize apply preflight rejects missing final approval gate coverage', () => {
  const root = createFixture('apply-preflight-missing-approval-gate');
  writePlan(root, {
    approvalGateCommand: 'npm run missing:approval:gate',
    preApprovalGates: ['npm run tauri:gate'],
  });
  writeTemplates(root);
  writePackage(root);
  commitTargetPackage(root);

  const result = runMaterialize(['--target', 'out', '--check-apply-target'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('approvalGateCommand must be npm run tauri:approval:gate before scaffold apply'));
  assert.ok(output.includes('preApprovalGates must include npm run tauri:approval:gate before scaffold apply'));
  assert.equal(existsSync(join(root, 'out/src-tauri/Cargo.toml')), false);
  assert.equal(readFileSync(join(root, 'out/package.json'), 'utf8').includes('"@tauri-apps/api"'), false);
});

test('Tauri scaffold materialize apply rejects post-approval runbook apply command drift', () => {
  const root = createFixture('apply-runbook-command-drift');
  writePlan(root, {
    postApprovalRunbook: [
      'npm run tauri:approval:ready',
      'npm run tauri:scaffold:apply-preflight',
      'npm run tauri:scaffold:materialize -- --apply',
    ],
  });
  writeTemplates(root);
  writePackage(root);

  const result = runMaterialize(
    ['--target', 'out', '--apply', '--approval-token', 'APPLY_TAURI_SCAFFOLD'],
    root,
  );
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(
    output.includes(
      'postApprovalRunbook[2] must be npm run tauri:scaffold:materialize -- --apply --approval-token APPLY_TAURI_SCAFFOLD before scaffold apply',
    ),
  );
  assert.equal(existsSync(join(root, 'out/src-tauri/Cargo.toml')), false);
  assert.equal(readFileSync(join(root, 'out/package.json'), 'utf8').includes('"@tauri-apps/api"'), false);
});

test('Tauri scaffold materialize rejects combining apply and apply preflight', () => {
  const root = createFixture('apply-preflight-with-apply');
  writePlan(root);
  writeTemplates(root);
  writePackage(root);

  const result = runMaterialize(
    ['--target', 'out', '--apply', '--check-apply-target', '--approval-token', 'APPLY_TAURI_SCAFFOLD'],
    root,
  );
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('--check-apply-target cannot be combined with --apply'));
  assert.equal(existsSync(join(root, 'out/src-tauri/Cargo.toml')), false);
  assert.equal(readFileSync(join(root, 'out/package.json'), 'utf8').includes('"@tauri-apps/api"'), false);
});

test('Tauri scaffold materialize refuses to apply from a non-scaffold git branch', () => {
  const root = createFixture('wrong-git-branch');
  writePlan(root);
  writeTemplates(root);
  writePackage(root);
  commitTargetPackage(root, 'codex/phase2-tauri-pre-scaffold-integration');

  const result = runMaterialize(
    ['--target', 'out', '--apply', '--approval-token', 'APPLY_TAURI_SCAFFOLD'],
    root,
  );
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(
    output.includes(
      'target git branch must be codex/tauri-scaffold-real-materialization before scaffold apply (current: codex/phase2-tauri-pre-scaffold-integration)',
    ),
  );
  assert.equal(existsSync(join(root, 'out/src-tauri/Cargo.toml')), false);
  assert.equal(readFileSync(join(root, 'out/package.json'), 'utf8').includes('"@tauri-apps/api"'), false);
});

test('Tauri scaffold materialize refuses to apply from the preflight branch guard branch', () => {
  const root = createFixture('branch-guard-branch');
  writePlan(root);
  writeTemplates(root);
  writePackage(root);
  commitTargetPackage(root, 'codex/tauri-scaffold-branch-guard');

  const result = runMaterialize(
    ['--target', 'out', '--apply', '--approval-token', 'APPLY_TAURI_SCAFFOLD'],
    root,
  );
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(
    output.includes(
      'target git branch must be codex/tauri-scaffold-real-materialization before scaffold apply (current: codex/tauri-scaffold-branch-guard)',
    ),
  );
  assert.equal(existsSync(join(root, 'out/src-tauri/Cargo.toml')), false);
  assert.equal(readFileSync(join(root, 'out/package.json'), 'utf8').includes('"@tauri-apps/api"'), false);
});

test('Tauri scaffold materialize refuses to overwrite existing target files', () => {
  const root = createFixture('overwrite');
  writePlan(root);
  writeTemplates(root);
  writePackage(root);
  writeText(root, 'out/src-tauri/Cargo.toml', 'existing\n');

  const result = runMaterialize(
    ['--target', 'out', '--apply', '--approval-token', 'APPLY_TAURI_SCAFFOLD'],
    root,
  );
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('destination already exists: out/src-tauri/Cargo.toml'));
});

test('Tauri scaffold materialize requires target package.json before apply', () => {
  const root = createFixture('missing-package');
  writePlan(root);
  writeTemplates(root);

  const result = runMaterialize(
    ['--target', 'out', '--apply', '--approval-token', 'APPLY_TAURI_SCAFFOLD'],
    root,
  );
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('target package.json missing: out/package.json'));
});

test('Tauri scaffold materialize refuses package conflicts before writing files', () => {
  const root = createFixture('package-conflict');
  writePlan(root);
  writeTemplates(root);
  writePackage(root, {
    dependencies: {
      '@tauri-apps/api': '1',
    },
  });

  const result = runMaterialize(
    ['--target', 'out', '--apply', '--approval-token', 'APPLY_TAURI_SCAFFOLD'],
    root,
  );
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('package dependencies.@tauri-apps/api already exists with a different value'));
  assert.equal(readFileSync(join(root, 'out/package.json'), 'utf8').includes('"@tauri-apps/cli"'), false);
  assert.equal(existsSync(join(root, 'out/src-tauri/Cargo.toml')), false);
});

test('Tauri scaffold materialize refuses pre-existing planned package entries before writing files', () => {
  const root = createFixture('premature-package');
  writePlan(root);
  writeTemplates(root);
  writePackage(root, {
    dependencies: {
      react: '19',
      '@tauri-apps/api': '2',
    },
  });

  const result = runMaterialize(
    ['--target', 'out', '--apply', '--approval-token', 'APPLY_TAURI_SCAFFOLD'],
    root,
  );
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('planned package entry already exists before scaffold apply: dependencies.@tauri-apps/api'));
  assert.equal(existsSync(join(root, 'out/src-tauri/Cargo.toml')), false);
});

test('Tauri scaffold materialize dry-run validates existing scaffold files and package values', () => {
  const root = createFixture('dry-run-existing-match');
  writePlan(root);
  writeTemplates(root);
  writePackage(root, {
    scripts: {
      dev: 'vite',
      'tauri:dev': 'tauri dev',
    },
    dependencies: {
      react: '19',
      '@tauri-apps/api': '2',
    },
    devDependencies: {
      '@tauri-apps/cli': '2',
    },
  });
  writeText(root, 'out/src-tauri/Cargo.toml', '[dependencies]\ntauri = "2"\n');
  writeText(root, 'out/src/main.tauri.tsx', 'bootstrapToposTauriApp({ deps: {} });\n');

  const result = runMaterialize(['--target', 'out'], root);
  const output = result.stdout + result.stderr;

  assert.equal(result.status, 0, output);
  assert.ok(output.includes('destination matches template: out/src-tauri/Cargo.toml'));
  assert.ok(output.includes('package matches plan: dependencies.@tauri-apps/api'));
  assert.ok(output.includes('package matches plan: devDependencies.@tauri-apps/cli'));
  assert.ok(output.includes('package matches plan: scripts.tauri:dev'));
});

test('Tauri scaffold materialize dry-run rejects existing scaffold file drift', () => {
  const root = createFixture('dry-run-file-drift');
  writePlan(root);
  writeTemplates(root);
  writePackage(root);
  writeText(root, 'out/src-tauri/Cargo.toml', '[dependencies]\ntauri = "1"\n');

  const result = runMaterialize(['--target', 'out'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('destination differs from template: out/src-tauri/Cargo.toml'));
});

test('Tauri scaffold materialize dry-run rejects package value drift', () => {
  const root = createFixture('dry-run-package-drift');
  writePlan(root);
  writeTemplates(root);
  writePackage(root, {
    dependencies: {
      react: '19',
      '@tauri-apps/api': '1',
    },
  });

  const result = runMaterialize(['--target', 'out'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('package dependencies.@tauri-apps/api already exists with a different value'));
});
