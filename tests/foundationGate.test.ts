import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';

const gateScript = resolve(process.cwd(), 'scripts/foundation-gate.mjs');

interface GateStep {
  name: string;
  command: string;
  args: string[];
}

test('foundation gate keeps the Phase 1/2 and Tauri readiness checks together', () => {
  const result = spawnSync(process.execPath, [gateScript, '--list'], {
    cwd: process.cwd(),
    encoding: 'utf8',
  });

  assert.equal(result.status, 0, result.stderr || result.stdout);
  const steps = JSON.parse(result.stdout) as GateStep[];

  assert.deepEqual(
    steps.map((step) => `${step.command} ${step.args.join(' ')}`),
    [
      'npm run issues:gate',
      'npm run strict:boundaries',
      'npm run interaction:hotpath',
      'npm run render:performance',
      'npm run browser:smoke:manifest',
      'npm run browser:smoke:results -- --list-required',
      'npm run browser:smoke:template',
      'npm run browser:smoke:verified',
      'npm run tauri:scaffold:plan',
      'npm run tauri:scaffold:template',
      'npm run tauri:scaffold:materialize',
      'npm run tauri:approval:status',
      'npm run tauri:next-phase',
      'npm run tauri:smoke:manifest',
      'npm run tauri:smoke:required',
      'npm run tauri:smoke:template',
      'npm run typecheck',
      'npm run test',
      'npm run build',
      'npm run tauri:readiness',
    ],
  );
});
