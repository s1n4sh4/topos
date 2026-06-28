#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import process from 'node:process';

const steps = [
  ['issue registry', 'npm', ['run', 'issues:gate']],
  ['strict boundaries', 'npm', ['run', 'strict:boundaries']],
  ['interaction hot path', 'npm', ['run', 'interaction:hotpath']],
  ['render performance', 'npm', ['run', 'render:performance']],
  ['browser smoke manifest', 'npm', ['run', 'browser:smoke:manifest']],
  ['browser smoke result contract', 'npm', ['run', 'browser:smoke:results', '--', '--list-required']],
  ['browser smoke result template', 'npm', ['run', 'browser:smoke:template']],
  ['browser smoke verified result', 'npm', ['run', 'browser:smoke:verified']],
  ['Tauri scaffold plan', 'npm', ['run', 'tauri:scaffold:plan']],
  ['Tauri scaffold template', 'npm', ['run', 'tauri:scaffold:template']],
  ['Tauri scaffold materialize dry-run', 'npm', ['run', 'tauri:scaffold:materialize']],
  ['Tauri scaffold approval status', 'npm', ['run', 'tauri:approval:status']],
  ['Tauri next phase bridge', 'npm', ['run', 'tauri:next-phase']],
  ['Tauri desktop smoke manifest', 'npm', ['run', 'tauri:smoke:manifest']],
  ['Tauri desktop smoke result contract', 'npm', ['run', 'tauri:smoke:required']],
  ['Tauri desktop smoke result template', 'npm', ['run', 'tauri:smoke:template']],
  ['typecheck', 'npm', ['run', 'typecheck']],
  ['tests', 'npm', ['run', 'test']],
  ['build', 'npm', ['run', 'build']],
  ['Tauri readiness', 'npm', ['run', 'tauri:readiness']],
];

if (process.argv.includes('--list')) {
  console.log(JSON.stringify(steps.map(([name, command, args]) => ({ name, command, args })), null, 2));
  process.exit(0);
}

console.log('Topos foundation gate');

for (const [name, command, args] of steps) {
  console.log(`\n> ${name}: ${command} ${args.join(' ')}`);
  const result = spawnSync(command, args, {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });

  if (result.error) {
    console.error(result.error instanceof Error ? result.error.message : String(result.error));
    process.exit(1);
  }

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}
