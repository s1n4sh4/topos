import { existsSync, readFileSync } from 'node:fs';
import process from 'node:process';

const requiredRuntimeDeps = ['@tauri-apps/api', '@tauri-apps/plugin-dialog'];
const requiredDevDeps = ['@tauri-apps/cli'];
const requiredPreScaffoldFiles = [
  'TAURI_PLAN.md',
  'TAURI_SCAFFOLD_CONTRACT.md',
  'scripts/tauri-preflight.mjs',
  'src/platform/tauriBootstrap.ts',
  'src/platform/tauriNativeFileBridge.ts',
  'src/ui/mountApp.tsx',
];
const requiredScaffoldFiles = [
  'src-tauri/Cargo.toml',
  'src-tauri/tauri.conf.json',
  'src-tauri/src/main.rs',
  'src-tauri/src/lib.rs',
  'src/platform/tauriRuntimeAdapter.ts',
];

const findings = [];

for (const file of requiredPreScaffoldFiles) {
  check(existsSync(file), 'pre-scaffold file', `${file} exists`);
}

const packageJson = readJson('package.json');
check(Boolean(packageJson), 'package', 'package.json parses as JSON');
check(
  packageJson?.scripts?.['tauri:preflight'] === 'node scripts/tauri-preflight.mjs',
  'package',
  'package.json exposes npm run tauri:preflight',
);
check(
  packageJson?.scripts?.['tauri:audit'] === 'node scripts/tauri-scaffold-audit.mjs',
  'package',
  'package.json exposes npm run tauri:audit',
);

const hasScaffold = existsSync('src-tauri');
if (!hasScaffold) {
  note('scaffold', 'src-tauri not present yet; dependency and Rust audits are pending approval');
  report();
  process.exit(hasFailures() ? 1 : 0);
}

for (const dep of requiredRuntimeDeps) {
  check(Boolean(packageJson?.dependencies?.[dep]), 'dependency', `${dep} is in dependencies`);
}
for (const dep of requiredDevDeps) {
  check(Boolean(packageJson?.devDependencies?.[dep]), 'dependency', `${dep} is in devDependencies`);
}
for (const file of requiredScaffoldFiles) {
  check(existsSync(file), 'scaffold file', `${file} exists`);
}

const tauriConfig = readJson('src-tauri/tauri.conf.json');
check(Boolean(tauriConfig), 'tauri config', 'src-tauri/tauri.conf.json parses as JSON');
check(
  stringIncludes(tauriConfig?.build?.devUrl, 'localhost') || stringIncludes(tauriConfig?.build?.devUrl, '127.0.0.1'),
  'tauri config',
  'build.devUrl points to the Vite dev server',
);
check(
  tauriConfig?.build?.frontendDist === '../dist',
  'tauri config',
  'build.frontendDist points to ../dist',
);
check(
  tauriConfig?.build?.beforeDevCommand === 'npm run dev',
  'tauri config',
  'build.beforeDevCommand runs npm run dev',
);
check(
  tauriConfig?.build?.beforeBuildCommand === 'npm run build',
  'tauri config',
  'build.beforeBuildCommand runs npm run build',
);

const rustSources = ['src-tauri/src/main.rs', 'src-tauri/src/lib.rs']
  .map((file) => (existsSync(file) ? readFileSync(file, 'utf8') : ''))
  .join('\n');
for (const token of [
  'tessera_read_text_file',
  'tessera_write_text_file',
  'tauri::command',
  'tauri::generate_handler!',
  'tauri_plugin_dialog',
]) {
  check(rustSources.includes(token), 'rust contract', `Rust source contains ${token}`);
}

const adapter = existsSync('src/platform/tauriRuntimeAdapter.ts')
  ? readFileSync('src/platform/tauriRuntimeAdapter.ts', 'utf8')
  : '';
for (const token of [
  '@tauri-apps/api/core',
  '@tauri-apps/plugin-dialog',
  'bootstrapTesseraTauriApp',
  'invoke',
  'open',
  'save',
]) {
  check(adapter.includes(token), 'frontend adapter', `tauriRuntimeAdapter.ts contains ${token}`);
}

report();
process.exit(hasFailures() ? 1 : 0);

function check(ok, category, message) {
  findings.push({ ok, category, message });
}

function note(category, message) {
  findings.push({ ok: true, category, message, note: true });
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function stringIncludes(value, needle) {
  return typeof value === 'string' && value.includes(needle);
}

function hasFailures() {
  return findings.some((finding) => !finding.ok);
}

function report() {
  console.log('Tessera Tauri scaffold audit');
  for (const finding of findings) {
    const status = finding.note ? 'info' : finding.ok ? 'ok' : 'missing';
    console.log(`- ${status}: [${finding.category}] ${finding.message}`);
  }
}
