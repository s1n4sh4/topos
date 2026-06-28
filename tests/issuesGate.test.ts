import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';

const gateScript = resolve(process.cwd(), 'scripts/issues-gate.mjs');
const realIssues = resolve(process.cwd(), 'ISSUES.md');
const realPhaseIntegration = resolve(process.cwd(), 'PHASE_INTEGRATION.md');

function runGate(args: string[], cwd = process.cwd()) {
  return spawnSync(process.execPath, [gateScript, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

function tempRoot(name: string) {
  const root = join(tmpdir(), `tessera-issues-gate-${process.pid}-${name}`);
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });
  return root;
}

function writeManifest(root: string, issues: string[]) {
  const manifest = {
    schemaVersion: 1,
    runtime: {
      devServerUrl: 'http://127.0.0.1:5173/',
      resetState: 'clear IndexedDB before each scenario',
    },
    suites: [
      {
        id: 'phase2-interaction-regressions',
        phase: 'Phase 2',
        sourceDocument: 'PHASE2_VERIFICATION.md',
        scenarios: [
          {
            id: 'fixture-scenario',
            title: 'Fixture scenario',
            issues,
            requiredEvidenceTokens: ['fixture evidence'],
            assertions: ['fixture assertion'],
          },
        ],
      },
    ],
  };
  const path = join(root, 'manifest.json');
  writeFileSync(path, JSON.stringify(manifest, null, 2));
  return path;
}

test('issue registry gate accepts the current issue list and browser smoke manifest', () => {
  const result = runGate([]);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok(result.stdout.includes('Topos issue registry gate passed'));
  assert.ok(result.stdout.includes('TESS-004 covered by browser smoke manifest'));
  assert.ok(result.stdout.includes('browser smoke scenario links done issue: phase2-line-arrow-body-drag-endpoint-resize -> TESS-001'));
  assert.ok(result.stdout.includes('TESS-013 covered by browser smoke manifest'));
  assert.ok(result.stdout.includes('browser smoke scenario links done issue: phase2-text-content-hit-target -> TESS-013'));
  assert.ok(result.stdout.includes('browser smoke scenario links done issue: phase3-resize-handle-admission -> TESS-014'));
  assert.ok(result.stdout.includes('TESS-014 has verification'));
  assert.ok(result.stdout.includes('next candidate branch not already registered: codex/tauri-scaffold-real-materialization'));
});

test('issue registry gate rejects done Phase 2 issues missing browser smoke coverage', () => {
  const root = tempRoot('missing-smoke');
  const manifestPath = writeManifest(root, ['TESS-003']);
  const result = runGate([
    '--issues',
    realIssues,
    '--phase-integration',
    realPhaseIntegration,
    '--manifest',
    manifestPath,
  ]);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('TESS-002 done Phase 2 issue missing browser smoke scenario'));
});

test('issue registry gate rejects browser smoke scenarios linked to open issues', () => {
  const root = tempRoot('open-linked');
  const issuesPath = join(root, 'ISSUES.md');
  writeFileSync(
    issuesPath,
    `${readFileSync(realIssues, 'utf8')}\n### TESS-999 — Fixture open issue\n\n- Status: open\n- 完成状态: [ ] 未完成\n- Phase: Phase 3\n- Source: fixture\n- Summary: fixture open issue.\n- Expected: fixture expected behavior.\n`,
  );
  const manifestPath = writeManifest(root, ['TESS-999']);
  const result = runGate([
    '--issues',
    issuesPath,
    '--phase-integration',
    realPhaseIntegration,
    '--manifest',
    manifestPath,
  ]);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('browser smoke scenario references non-done issue: fixture-scenario -> TESS-999'));
});

test('issue registry gate rejects issue status and section drift', () => {
  const root = tempRoot('section-drift');
  const issuesPath = join(root, 'ISSUES.md');
  const phaseIntegrationPath = join(root, 'PHASE_INTEGRATION.md');
  const manifestPath = writeManifest(root, []);

  writeFileSync(
    issuesPath,
    `# Topos Issue List

## Done

### TESS-099 - Fixture drift

- Status: open
- Phase: Phase 3
- Source: \`codex/fixture-branch\`
- Summary: Fixture summary.
- Expected: Fixture expected.
`,
  );
  writeFileSync(phaseIntegrationPath, '`codex/fixture-branch`');

  const result = runGate([
    '--issues',
    issuesPath,
    '--phase-integration',
    phaseIntegrationPath,
    '--manifest',
    manifestPath,
  ]);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('TESS-099 is in Done but status is open'));
});

test('issue registry gate rejects stale next-candidate branches already registered as current', () => {
  const root = tempRoot('stale-candidate');
  const issuesPath = join(root, 'ISSUES.md');
  const phaseIntegrationPath = join(root, 'PHASE_INTEGRATION.md');
  const manifestPath = writeManifest(root, []);

  writeFileSync(
    issuesPath,
    `# Topos Issue List

## Open

### TESS-099 - Fixture open

- Status: open
- Phase: Phase 3
- Source: \`codex/current-branch\`
- Summary: Fixture summary.
- Expected: Fixture expected.
`,
  );
  writeFileSync(
    phaseIntegrationPath,
    `# Topos Clean Phase Integration

## Branches

- Current fixture: \`codex/current-branch\`

## Next Candidate Slices

- \`codex/current-branch\`, stale duplicate candidate.
- \`codex/future-branch\`, valid future candidate.
`,
  );

  const result = runGate([
    '--issues',
    issuesPath,
    '--phase-integration',
    phaseIntegrationPath,
    '--manifest',
    manifestPath,
  ]);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('next candidate branch is already registered before Next Candidate Slices: codex/current-branch'));
});

test('issue registry gate allows next-candidate branches mentioned only in verification prose', () => {
  const root = tempRoot('candidate-prose');
  const issuesPath = join(root, 'ISSUES.md');
  const phaseIntegrationPath = join(root, 'PHASE_INTEGRATION.md');
  const manifestPath = writeManifest(root, []);

  writeFileSync(
    issuesPath,
    `# Topos Issue List

## Open

### TESS-099 - Fixture open

- Status: open
- Phase: Phase 3
- Source: \`codex/current-branch\`
- Summary: Fixture summary.
- Expected: Fixture expected.
`,
  );
  writeFileSync(
    phaseIntegrationPath,
    `# Topos Clean Phase Integration

## Branches

- Current fixture: \`codex/current-branch\`

## Tauri Verification Slices

| Slice | Status | Verification |
| --- | --- | --- |
| \`codex/guard-branch\` | verified separately | The guarded apply branch is \`codex/future-branch\`, but this prose mention is not a completed slice registration. |

## Next Candidate Slices

- \`codex/future-branch\`, valid future candidate.
`,
  );

  const result = runGate([
    '--issues',
    issuesPath,
    '--phase-integration',
    phaseIntegrationPath,
    '--manifest',
    manifestPath,
  ]);
  const output = result.stdout + result.stderr;

  assert.equal(result.status, 0, output);
  assert.ok(output.includes('next candidate branch not already registered: codex/future-branch'));
});
