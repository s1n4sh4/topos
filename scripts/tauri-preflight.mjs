import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import process from 'node:process';

const checks = [
  {
    name: 'Node.js',
    command: 'node',
    args: ['--version'],
    required: true,
  },
  {
    name: 'npm',
    command: 'npm',
    args: ['--version'],
    required: true,
  },
  {
    name: 'Rust compiler',
    command: 'rustc',
    args: ['--version'],
    required: true,
  },
  {
    name: 'Cargo',
    command: 'cargo',
    args: ['--version'],
    required: true,
  },
  {
    name: 'rustup',
    command: 'rustup',
    args: ['--version'],
    required: false,
  },
];

if (process.platform === 'darwin') {
  checks.push({
    name: 'Xcode developer tools',
    command: 'xcode-select',
    args: ['-p'],
    required: true,
  });
}

const rows = checks.map(runCheck);
const missingRequired = rows.filter((row) => row.required && !row.ok);

console.log('Tessera Tauri preflight');
for (const row of rows) {
  const status = row.ok ? 'ok' : row.required ? 'missing' : 'optional-missing';
  const suffix = row.output ? ` - ${row.output}` : '';
  console.log(`- ${status}: ${row.name}${suffix}`);
}

console.log(`- info: src-tauri ${existsSync('src-tauri') ? 'exists' : 'not created yet'}`);
console.log('- info: this script does not install packages or scaffold Tauri files');

if (missingRequired.length > 0) {
  console.error('');
  console.error('Missing required Tauri prerequisites:');
  for (const row of missingRequired) console.error(`- ${row.name}`);
  process.exit(1);
}

function runCheck(check) {
  const result = spawnSync(check.command, check.args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const output = `${result.stdout}${result.stderr}`.trim().split('\n')[0] ?? '';
  return {
    ...check,
    ok: result.status === 0,
    output,
  };
}
