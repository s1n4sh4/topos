import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';

const readinessScript = resolve(process.cwd(), 'scripts/tauri-readiness.mjs');

interface FixtureOptions {
  includeTauriPackages?: boolean;
  includeTauriScripts?: boolean;
  includeScaffold?: boolean;
  includePackageLock?: boolean;
  includeTauriLockEntries?: boolean;
  omitApprovalPacketScript?: boolean;
  omitApprovalDecisionScript?: boolean;
  omitApprovalDecisionJsonScript?: boolean;
  omitApprovalGateScript?: boolean;
  approvalGateScriptOverride?: string;
  planOverrides?: Record<string, unknown>;
}

interface GateCommand {
  command: string;
  args: string[];
}

const plannedPackageChanges = {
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
};

const plannedScaffoldFiles = [
  {
    path: 'src-tauri/Cargo.toml',
    purpose: 'Rust crate manifest for the Tauri shell and plugins.',
    requiredTokens: ['tauri', 'tauri-plugin-dialog', 'serde', 'serde_json'],
  },
  {
    path: 'src-tauri/build.rs',
    purpose: 'Tauri build script that generates desktop app context.',
    requiredTokens: ['tauri_build::build'],
  },
  {
    path: 'src-tauri/capabilities/default.json',
    purpose: 'Tauri v2 capability grants for the main desktop window.',
    requiredTokens: ['main', 'core:default', 'dialog:allow-open', 'dialog:allow-save'],
  },
  {
    path: 'src-tauri/Info.plist',
    purpose: 'macOS app bundle Info.plist override that keeps the Tauri app on the modern AppKit launch path.',
    requiredTokens: ['LSRequiresCarbon', '<false/>'],
  },
  {
    path: 'src-tauri/icons/32x32.png',
    purpose: 'Small PNG app icon generated from the Topos icon source.',
    requiredTokens: ['PNG'],
  },
  {
    path: 'src-tauri/icons/128x128.png',
    purpose: 'Standard PNG app icon generated from the Topos icon source.',
    requiredTokens: ['PNG'],
  },
  {
    path: 'src-tauri/icons/128x128@2x.png',
    purpose: 'High-density PNG app icon generated from the Topos icon source.',
    requiredTokens: ['PNG'],
  },
  {
    path: 'src-tauri/icons/icon.icns',
    purpose: 'macOS app bundle icon generated from the Topos icon source.',
    requiredTokens: ['icns'],
  },
  {
    path: 'src-tauri/icons/icon.png',
    purpose: '1024 PNG source icon for reproducible Tauri icon generation.',
    requiredTokens: ['PNG'],
  },
  {
    path: 'src-tauri/tauri.conf.json',
    purpose: 'Tauri app configuration.',
    requiredTokens: ['Topos', 'npm run dev', 'npm run build', '5173', '../dist', 'icons/icon.icns'],
  },
  {
    path: 'src-tauri/src/lib.rs',
    purpose: 'Rust command boundary for Topos file read/write operations.',
    requiredTokens: [
      '#[tauri::command]',
      'topos_read_text_file',
      'topos_write_text_file',
      'tessera_read_text_file',
      'tessera_write_text_file',
      'tauri_plugin_dialog::init()',
      'tauri::generate_handler!',
    ],
  },
  {
    path: 'src-tauri/src/main.rs',
    purpose: 'Rust binary entrypoint for cargo run and tauri dev.',
    requiredTokens: ['fn main', 'topos_lib::run'],
  },
  {
    path: 'src/main.tauri.tsx',
    purpose: 'Tauri frontend entry that installs native adapters before mounting React.',
    requiredTokens: [
      './index.css',
      'katex/dist/katex.min.css',
      '@tauri-apps/api/core',
      '@tauri-apps/plugin-dialog',
      'bootstrapToposTauriApp',
      'deps',
      'commands',
      'dialogs',
      'invoke',
      'open',
      'save',
    ],
  },
];

function runReadiness(cwd: string) {
  return spawnSync(process.execPath, [readinessScript, '--skip-environment'], {
    cwd,
    encoding: 'utf8',
  });
}

function runReadinessScript(args: string[], cwd = process.cwd()) {
  return spawnSync(process.execPath, [readinessScript, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

function createFixture(name: string, options: FixtureOptions = {}): string {
  const root = join(tmpdir(), `tessera-tauri-readiness-${process.pid}-${name}`);
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });

  writePackageJson(root, options);
  if (options.includePackageLock) {
    writePackageLock(root, options);
  }
  writeRequiredFrontendFiles(root, options.planOverrides ?? {});

  if (options.includeScaffold) {
    writeCompleteScaffold(root);
  }

  return root;
}

function writePackageJson(root: string, options: FixtureOptions): void {
  const scripts: Record<string, string> = {
    dev: 'vite',
    build: 'tsc --noEmit && vite build',
    typecheck: 'tsc --noEmit',
    test: 'node --test',
    'issues:gate': 'node scripts/issues-gate.mjs',
    preview: 'vite preview',
    'browser:smoke:manifest': 'node scripts/browser-smoke-manifest.mjs',
    'browser:smoke:results': 'node scripts/browser-smoke-results.mjs',
    'browser:smoke:template': 'node scripts/browser-smoke-results.mjs --print-template',
    'browser:smoke:verified': 'node scripts/browser-smoke-results.mjs --result BROWSER_SMOKE_RESULTS.json',
    'foundation:gate': 'node scripts/foundation-gate.mjs',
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
      options.approvalGateScriptOverride ??
      'npm run tauri:approval:ready && npm run tauri:gate && npm run tauri:approval:decision:json && npm run tauri:approval:decision',
    'tauri:smoke:manifest': 'node scripts/browser-smoke-manifest.mjs --file TAURI_DESKTOP_SMOKE_MANIFEST.json',
    'tauri:smoke:required': 'node scripts/browser-smoke-results.mjs --manifest TAURI_DESKTOP_SMOKE_MANIFEST.json --list-required',
    'tauri:smoke:results': 'node scripts/browser-smoke-results.mjs --manifest TAURI_DESKTOP_SMOKE_MANIFEST.json',
    'tauri:smoke:template': 'node scripts/browser-smoke-results.mjs --manifest TAURI_DESKTOP_SMOKE_MANIFEST.json --print-template',
    'tauri:smoke:write-template':
      'node scripts/browser-smoke-results.mjs --manifest TAURI_DESKTOP_SMOKE_MANIFEST.json --write-template TAURI_DESKTOP_SMOKE_RESULTS.json',
    'tauri:smoke:write-observed':
      'node scripts/tauri-desktop-smoke-results.mjs --output TAURI_DESKTOP_SMOKE_RESULTS.json',
    'tauri:smoke:verified':
      'node scripts/browser-smoke-results.mjs --manifest TAURI_DESKTOP_SMOKE_MANIFEST.json --result TAURI_DESKTOP_SMOKE_RESULTS.json',
    'tauri:bridge-smoke': 'node scripts/tauri-native-bridge-smoke.mjs',
    'tauri:readiness': 'node scripts/tauri-readiness.mjs',
    'tauri:gate': 'node scripts/tauri-readiness.mjs --with-web-gates',
    'tauri:build:app': 'tauri build --bundles app --no-sign',
    'tauri:bundle:smoke': 'node scripts/tauri-native-bridge-smoke.mjs --bundle',
    'tauri:bundle:check': 'node scripts/tauri-bundle-check.mjs',
    'tauri:bundle:gate': 'npm run tauri:bundle:smoke && npm run tauri:build:app && npm run tauri:bundle:check',
  };
  if (options.omitApprovalPacketScript) {
    delete scripts['tauri:approval:packet'];
  }
  if (options.omitApprovalDecisionScript) {
    delete scripts['tauri:approval:decision'];
  }
  if (options.omitApprovalDecisionJsonScript) {
    delete scripts['tauri:approval:decision:json'];
  }
  if (options.omitApprovalGateScript) {
    delete scripts['tauri:approval:gate'];
  }

  if (options.includeTauriScripts) {
    scripts['tauri:rust:test'] = 'cargo test --manifest-path src-tauri/Cargo.toml';
    scripts['tauri:dev'] = 'tauri dev';
    scripts['tauri:build'] = 'tauri build';
  }

  const packageJson = {
    name: 'tessera-readiness-fixture',
    private: true,
    type: 'module',
    scripts,
    dependencies: options.includeTauriPackages
      ? {
          '@tauri-apps/api': '2.0.0',
          '@tauri-apps/plugin-dialog': '2.0.0',
        }
      : {},
    devDependencies: options.includeTauriPackages
      ? {
          '@tauri-apps/cli': '2.0.0',
        }
      : {},
  };

  writeText(root, 'package.json', JSON.stringify(packageJson, null, 2));
}

function writePackageLock(root: string, options: FixtureOptions): void {
  const rootPackage: {
    name: string;
    version: string;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  } = {
    name: 'tessera-readiness-fixture',
    version: '0.0.0',
  };

  const packages: Record<string, unknown> = {
    '': rootPackage,
  };

  if (options.includeTauriLockEntries) {
    rootPackage.dependencies = {
      '@tauri-apps/api': '2.0.0',
      '@tauri-apps/plugin-dialog': '2.0.0',
    };
    rootPackage.devDependencies = {
      '@tauri-apps/cli': '2.0.0',
    };
    packages['node_modules/@tauri-apps/api'] = { version: '2.0.0' };
    packages['node_modules/@tauri-apps/plugin-dialog'] = { version: '2.0.0' };
    packages['node_modules/@tauri-apps/cli'] = { version: '2.0.0', dev: true };
  }

  writeText(
    root,
    'package-lock.json',
    JSON.stringify(
      {
        name: 'tessera-readiness-fixture',
        version: '0.0.0',
        lockfileVersion: 3,
        requires: true,
        packages,
      },
      null,
      2,
    ),
  );
}

function writeRequiredFrontendFiles(root: string, planOverrides: Record<string, unknown>): void {
  writeText(
    root,
    'index.html',
    [
      '<!doctype html>',
      '<html>',
      '<body>',
      '<div id="root"></div>',
      '<script type="module" src="/src/main.tsx"></script>',
      '</body>',
      '</html>',
    ].join('\n'),
  );
  writeText(
    root,
    'src/main.tsx',
    [
      'import { mountToposApp } from "./ui/mountApp";',
      'import { bootstrapToposTauriApp } from "./platform/tauriBootstrap";',
      'async function mountToposRuntimeApp() {',
      '  const { invoke, isTauri } = await import("@tauri-apps/api/core");',
      '  if (!isTauri()) { mountToposApp(); return; }',
      '  const { open, save } = await import("@tauri-apps/plugin-dialog");',
      '  bootstrapToposTauriApp({ deps: { commands: { invoke }, dialogs: { open, save } } });',
      '}',
      'void mountToposRuntimeApp();',
    ].join('\n'),
  );
  writeText(root, 'TAURI_PLAN.md', '# Tauri Plan\n');
  writeText(root, 'TAURI_SCAFFOLD_CONTRACT.md', '# Tauri Scaffold Contract\n');
  writeScaffoldPlan(root, planOverrides);
  writeText(root, 'TAURI_SCAFFOLD_APPROVAL.md', '# Tauri Scaffold Approval\n');
  writeText(root, 'src/model/documentFile.ts', 'export const documentFile = true;\n');
  writeText(root, 'src/model/documentRepository.ts', 'export const documentRepository = true;\n');
  writeText(root, 'src/platform/nativeDocumentRepository.ts', 'export const nativeDocumentRepository = true;\n');
  writeText(
    root,
    'src/platform/runtimeDocumentRepository.ts',
    [
      'export const TOPOS_NATIVE_FILE_BRIDGE_KEY = "__TOPOS_NATIVE_FILE_BRIDGE__";',
      'export const TESSERA_NATIVE_FILE_BRIDGE_KEY = "__TESSERA_NATIVE_FILE_BRIDGE__";',
      'export class NativeDocumentRepository {}',
      'export class MemoryDocumentRepository {}',
    ].join('\n'),
  );
  writeText(
    root,
    'src/platform/tauriNativeFileBridge.ts',
    [
      'export const TAURI_READ_TEXT_FILE_COMMAND = "topos_read_text_file";',
      'export const TAURI_WRITE_TEXT_FILE_COMMAND = "topos_write_text_file";',
      'export const LEGACY_TAURI_READ_TEXT_FILE_COMMAND = "tessera_read_text_file";',
      'export const LEGACY_TAURI_WRITE_TEXT_FILE_COMMAND = "tessera_write_text_file";',
      'export function installTauriNativeFileBridge() {}',
    ].join('\n'),
  );
  writeText(
    root,
    'src/platform/tauriBootstrap.ts',
    [
      'import { installTauriNativeFileBridge } from "./tauriNativeFileBridge";',
      'export function bootstrapToposTauriApp({ mount }: { mount: () => void }) {',
      '  installTauriNativeFileBridge();',
      '  mount();',
      '}',
      'export function bootstrapTesseraTauriApp({ mount }: { mount: () => void }) {',
      '  installTauriNativeFileBridge();',
      '  mount();',
      '}',
    ].join('\n'),
  );
  writeText(
    root,
    'src/platform/tauriBridgeSmoke.ts',
    [
      'export const VITE_TOPOS_TAURI_BRIDGE_SMOKE_RESULT_PATH = "VITE_TOPOS_TAURI_BRIDGE_SMOKE_RESULT_PATH";',
      'class DocumentSession { saveAs() {} }',
      'class NativeDocumentRepository { pickOpenRef() {} }',
      'export async function runTauriBridgeStartupSmoke(bridge: { writeTextFile: () => void; readTextFile: () => void }) {',
      '  bridge.writeTextFile();',
      '  bridge.readTextFile();',
      '  new DocumentSession().saveAs();',
      '  new NativeDocumentRepository().pickOpenRef();',
      '}',
    ].join('\n'),
  );
  writeText(root, 'src/ui/mountApp.tsx', 'export function mountToposApp() {}\nexport const mountTesseraApp = mountToposApp;\n');
  writeText(root, 'scripts/tauri-native-bridge-smoke.mjs', '#!/usr/bin/env node\n');
  writeText(root, 'scripts/tauri-desktop-smoke-results.mjs', '#!/usr/bin/env node\n');
  writeText(root, 'scripts/tauri-bundle-check.mjs', '#!/usr/bin/env node\n');
}

function writeScaffoldPlan(root: string, overrides: Record<string, unknown>): void {
  writeText(
    root,
    'TAURI_SCAFFOLD_PLAN.json',
    JSON.stringify(
      {
        schemaVersion: 1,
        approvalRequired: true,
        approvalChecklist: 'TAURI_SCAFFOLD_APPROVAL.md',
        approvalPacketCommand: 'npm run tauri:approval:packet',
        approvalDecisionCommand: 'npm run tauri:approval:decision',
        approvalDecisionJsonCommand: 'npm run tauri:approval:decision:json',
        approvalGateCommand: 'npm run tauri:approval:gate',
        applyBranchName: 'codex/tauri-scaffold-real-materialization',
        preApprovalGates: [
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
        ],
        packageChanges: plannedPackageChanges,
        scaffoldFiles: plannedScaffoldFiles,
        ...overrides,
      },
      null,
      2,
    ),
  );
}

function writeCompleteScaffold(root: string): void {
  writeText(
    root,
    'src-tauri/Cargo.toml',
    [
      '[dependencies]',
      'tauri = "2"',
      'tauri-plugin-dialog = "2"',
      'serde = "1"',
      'serde_json = "1"',
    ].join('\n'),
  );
  writeText(root, 'src-tauri/build.rs', 'fn main() { tauri_build::build() }\n');
  writeText(
    root,
    'src-tauri/capabilities/default.json',
    JSON.stringify(
      {
        identifier: 'default',
        windows: ['main'],
        permissions: ['core:default', 'dialog:allow-open', 'dialog:allow-save'],
      },
      null,
      2,
    ),
  );
  writeText(
    root,
    'src-tauri/Info.plist',
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<plist version="1.0">',
      '<dict>',
      '<key>LSRequiresCarbon</key>',
      '<false/>',
      '</dict>',
      '</plist>',
      '',
    ].join('\n'),
  );
  writeText(root, 'src-tauri/icons/32x32.png', 'PNG fixture\n');
  writeText(root, 'src-tauri/icons/128x128.png', 'PNG fixture\n');
  writeText(root, 'src-tauri/icons/128x128@2x.png', 'PNG fixture\n');
  writeText(root, 'src-tauri/icons/icon.icns', 'icns fixture\n');
  writeText(root, 'src-tauri/icons/icon.png', 'PNG fixture\n');
  writeText(
    root,
    'src-tauri/tauri.conf.json',
    JSON.stringify(
      {
        productName: 'Topos',
        identifier: 'local.topos.desktop',
        build: {
          beforeDevCommand: 'npm run dev -- --host 127.0.0.1 --strictPort',
          beforeBuildCommand: 'npm run build',
          devUrl: 'http://localhost:5173',
          frontendDist: '../dist',
        },
        bundle: {
          active: true,
          targets: 'all',
          icon: [
            'icons/32x32.png',
            'icons/128x128.png',
            'icons/128x128@2x.png',
            'icons/icon.icns',
          ],
        },
      },
      null,
      2,
    ),
  );
  writeText(root, 'src-tauri/src/main.rs', 'fn main() { topos_lib::run(); }\n');
  writeText(
    root,
    'src-tauri/src/lib.rs',
    [
      '#[tauri::command]',
      'fn topos_read_text_file(path: String) -> Result<String, String> { Ok(path) }',
      '#[tauri::command]',
      'fn topos_write_text_file(path: String, contents: String) -> Result<(), String> { Ok(()) }',
      '#[tauri::command]',
      'fn tessera_read_text_file(path: String) -> Result<String, String> { Ok(path) }',
      '#[tauri::command]',
      'fn tessera_write_text_file(path: String, contents: String) -> Result<(), String> { Ok(()) }',
      'pub fn run() {',
      '  tauri::Builder::default()',
      '    .plugin(tauri_plugin_dialog::init())',
      '    .invoke_handler(tauri::generate_handler![topos_read_text_file, topos_write_text_file, tessera_read_text_file, tessera_write_text_file]);',
      '}',
    ].join('\n'),
  );
  writeText(
    root,
    'src/main.tauri.tsx',
    [
      'import "./index.css";',
      'import "katex/dist/katex.min.css";',
      'import { invoke } from "@tauri-apps/api/core";',
      'import { open, save } from "@tauri-apps/plugin-dialog";',
      'import { bootstrapToposTauriApp } from "./platform/tauriBootstrap";',
      'bootstrapToposTauriApp({ deps: { commands: { invoke }, dialogs: { open, save } } });',
    ].join('\n'),
  );
}

function writeText(root: string, path: string, text: string): void {
  const fullPath = join(root, path);
  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, text);
}

test('Tauri readiness passes before scaffold exists when frontend contract is present', () => {
  const root = createFixture('pre-scaffold');
  const result = runReadiness(root);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok(result.stdout.includes('environment checks skipped'));
  assert.ok(result.stdout.includes('package script: tauri:approval:packet'));
  assert.ok(result.stdout.includes('package script: tauri:approval:decision'));
  assert.ok(result.stdout.includes('package script: tauri:approval:decision:json'));
  assert.ok(result.stdout.includes('package script: tauri:approval:gate'));
  assert.ok(result.stdout.includes('package script: tauri:build:app'));
  assert.ok(result.stdout.includes('package script: tauri:bundle:smoke'));
  assert.ok(result.stdout.includes('package script: tauri:bundle:check'));
  assert.ok(result.stdout.includes('package script: tauri:bundle:gate'));
  assert.ok(result.stdout.includes('approval packet package script exists: tauri:approval:packet'));
  assert.ok(result.stdout.includes('approval decision package script exists: tauri:approval:decision'));
  assert.ok(result.stdout.includes('approval decision JSON package script exists: tauri:approval:decision:json'));
  assert.ok(result.stdout.includes('approval gate package script exists: tauri:approval:gate'));
  assert.ok(result.stdout.includes('approval command registered in plan: tauri:approval:packet'));
  assert.ok(result.stdout.includes('approval command registered in plan: tauri:approval:decision'));
  assert.ok(result.stdout.includes('approval command registered in plan: tauri:approval:decision:json'));
  assert.ok(result.stdout.includes('approval command registered in plan: tauri:approval:gate'));
  assert.ok(
    result.stdout.includes(
      'package script tauri:approval:gate runs approval-ready, promotion, JSON decision, and approval decision',
    ),
  );
  assert.ok(
    result.stdout.includes(
      'TAURI_SCAFFOLD_PLAN.json approvalPacketCommand: npm run tauri:approval:packet',
    ),
  );
  assert.ok(
    result.stdout.includes(
      'TAURI_SCAFFOLD_PLAN.json approvalPacketCommand npm script: tauri:approval:packet',
    ),
  );
  assert.ok(
    result.stdout.includes(
      'TAURI_SCAFFOLD_PLAN.json approvalDecisionCommand: npm run tauri:approval:decision',
    ),
  );
  assert.ok(
    result.stdout.includes(
      'TAURI_SCAFFOLD_PLAN.json approvalDecisionCommand npm script: tauri:approval:decision',
    ),
  );
  assert.ok(
    result.stdout.includes(
      'TAURI_SCAFFOLD_PLAN.json approvalDecisionJsonCommand: npm run tauri:approval:decision:json',
    ),
  );
  assert.ok(
    result.stdout.includes(
      'TAURI_SCAFFOLD_PLAN.json approvalDecisionJsonCommand npm script: tauri:approval:decision:json',
    ),
  );
  assert.ok(
    result.stdout.includes(
      'TAURI_SCAFFOLD_PLAN.json approvalGateCommand: npm run tauri:approval:gate',
    ),
  );
  assert.ok(
    result.stdout.includes(
      'TAURI_SCAFFOLD_PLAN.json approvalGateCommand npm script: tauri:approval:gate',
    ),
  );
  assert.ok(result.stdout.includes('src-tauri/ not present; scaffold checks are pending approval.'));
  assert.ok(result.stdout.includes('apply readiness required branch: codex/tauri-scaffold-real-materialization'));
  assert.ok(result.stdout.includes('apply readiness scaffold directory present: no'));
  assert.ok(result.stdout.includes('apply readiness git status: not a git worktree; branch lineage unavailable'));
});

test('Tauri readiness rejects a missing approval packet package script', () => {
  const root = createFixture('missing-approval-packet-script', {
    omitApprovalPacketScript: true,
  });
  const result = runReadiness(root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('package.json must define script: tauri:approval:packet'));
  assert.ok(output.includes('approval packet package script missing: tauri:approval:packet'));
});

test('Tauri readiness rejects missing approval packet command in the scaffold plan', () => {
  const root = createFixture('missing-approval-packet-command', {
    planOverrides: {
      approvalPacketCommand: '',
    },
  });
  const result = runReadiness(root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('TAURI_SCAFFOLD_PLAN.json must declare approvalPacketCommand'));
  assert.ok(output.includes('TAURI_SCAFFOLD_PLAN.json approvalPacketCommand must be an npm run command'));
  assert.ok(output.includes('TAURI_SCAFFOLD_PLAN.json must register approval command script: tauri:approval:packet'));
});

test('Tauri readiness rejects missing approval decision command in the scaffold plan', () => {
  const root = createFixture('missing-approval-decision-command', {
    planOverrides: {
      approvalDecisionCommand: '',
    },
  });
  const result = runReadiness(root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('TAURI_SCAFFOLD_PLAN.json must declare approvalDecisionCommand'));
  assert.ok(output.includes('TAURI_SCAFFOLD_PLAN.json approvalDecisionCommand must be an npm run command'));
  assert.ok(output.includes('TAURI_SCAFFOLD_PLAN.json must register approval command script: tauri:approval:decision'));
});

test('Tauri readiness rejects missing approval decision JSON command in the scaffold plan', () => {
  const root = createFixture('missing-approval-decision-json-command', {
    planOverrides: {
      approvalDecisionJsonCommand: '',
    },
  });
  const result = runReadiness(root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('TAURI_SCAFFOLD_PLAN.json must declare approvalDecisionJsonCommand'));
  assert.ok(output.includes('TAURI_SCAFFOLD_PLAN.json approvalDecisionJsonCommand must be an npm run command'));
  assert.ok(
    output.includes('TAURI_SCAFFOLD_PLAN.json must register approval command script: tauri:approval:decision:json'),
  );
});

test('Tauri readiness rejects a missing approval decision package script', () => {
  const root = createFixture('missing-approval-decision-script', {
    omitApprovalDecisionScript: true,
  });
  const result = runReadiness(root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('package.json must define script: tauri:approval:decision'));
  assert.ok(output.includes('approval decision package script missing: tauri:approval:decision'));
});

test('Tauri readiness rejects a missing approval decision JSON package script', () => {
  const root = createFixture('missing-approval-decision-json-script', {
    omitApprovalDecisionJsonScript: true,
  });
  const result = runReadiness(root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('package.json must define script: tauri:approval:decision:json'));
  assert.ok(output.includes('approval decision JSON package script missing: tauri:approval:decision:json'));
});

test('Tauri readiness rejects a missing approval gate package script', () => {
  const root = createFixture('missing-approval-gate-script', {
    omitApprovalGateScript: true,
  });
  const result = runReadiness(root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('package.json must define script: tauri:approval:gate'));
  assert.ok(output.includes('approval gate package script missing: tauri:approval:gate'));
});

test('Tauri readiness rejects approval gate package script drift', () => {
  const root = createFixture('approval-gate-script-drift', {
    approvalGateScriptOverride: 'npm run tauri:approval:decision',
  });
  const result = runReadiness(root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(
    output.includes(
      'package script tauri:approval:gate must run npm run tauri:approval:ready, npm run tauri:gate, npm run tauri:approval:decision:json, and npm run tauri:approval:decision',
    ),
  );
});

test('Tauri readiness rejects approval gate missing approval-ready first', () => {
  const root = createFixture('approval-gate-missing-ready-first', {
    approvalGateScriptOverride: 'npm run tauri:gate && npm run tauri:approval:decision:json && npm run tauri:approval:decision',
  });
  const result = runReadiness(root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(
    output.includes(
      'package script tauri:approval:gate must run npm run tauri:approval:ready, npm run tauri:gate, npm run tauri:approval:decision:json, and npm run tauri:approval:decision',
    ),
  );
});

test('Tauri readiness rejects approval gate missing the JSON decision command', () => {
  const root = createFixture('approval-gate-missing-json-decision', {
    approvalGateScriptOverride: 'npm run tauri:approval:ready && npm run tauri:gate && npm run tauri:approval:decision',
  });
  const result = runReadiness(root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(
    output.includes(
      'package script tauri:approval:gate must run npm run tauri:approval:ready, npm run tauri:gate, npm run tauri:approval:decision:json, and npm run tauri:approval:decision',
    ),
  );
});

test('Tauri readiness rejects approval gate missing the human approval decision command', () => {
  const root = createFixture('approval-gate-missing-human-decision', {
    approvalGateScriptOverride: 'npm run tauri:approval:ready && npm run tauri:gate && npm run tauri:approval:decision:json',
  });
  const result = runReadiness(root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(
    output.includes(
      'package script tauri:approval:gate must run npm run tauri:approval:ready, npm run tauri:gate, npm run tauri:approval:decision:json, and npm run tauri:approval:decision',
    ),
  );
});

test('Tauri readiness rejects missing scaffold approval checklist', () => {
  const root = createFixture('missing-approval-checklist');
  rmSync(join(root, 'TAURI_SCAFFOLD_APPROVAL.md'), { force: true });

  const result = runReadiness(root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('frontend contract file missing: TAURI_SCAFFOLD_APPROVAL.md'));
});

test('Tauri readiness rejects Tauri packages before scaffold exists', () => {
  const root = createFixture('early-packages', { includeTauriPackages: true });
  const result = runReadiness(root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('Tauri package dependencies are present before src-tauri/ exists'));
});

test('Tauri readiness rejects Tauri lockfile entries before scaffold exists', () => {
  const root = createFixture('early-lock-packages', {
    includePackageLock: true,
    includeTauriLockEntries: true,
  });
  const result = runReadiness(root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('Tauri package lock entries are present before src-tauri/ exists'));
  assert.ok(output.includes('node_modules/@tauri-apps/api'));
});

test('Tauri readiness rejects incomplete scaffold once src-tauri exists', () => {
  const root = createFixture('incomplete-scaffold');
  mkdirSync(join(root, 'src-tauri'), { recursive: true });
  const result = runReadiness(root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('dependencies must include @tauri-apps/api once src-tauri/ exists'));
  assert.ok(output.includes('package.json must define script: tauri:dev once src-tauri/ exists'));
  assert.ok(output.includes('package.json must define script: tauri:rust:test once src-tauri/ exists'));
  assert.ok(output.includes('Tauri scaffold file missing: src-tauri/tauri.conf.json'));
});

test('Tauri readiness passes when scaffold contract is complete', () => {
  const root = createFixture('complete-scaffold', {
    includeTauriPackages: true,
    includeTauriScripts: true,
    includeScaffold: true,
    includePackageLock: true,
    includeTauriLockEntries: true,
  });
  const result = runReadiness(root);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok(result.stdout.includes('dependencies: @tauri-apps/api'));
  assert.ok(result.stdout.includes('devDependencies: @tauri-apps/cli'));
  assert.ok(result.stdout.includes('package-lock.json package entry: node_modules/@tauri-apps/api'));
  assert.ok(result.stdout.includes('tauri.conf.json productName is Topos'));
  assert.ok(result.stdout.includes('tauri.conf.json identifier is local.topos.desktop'));
  assert.ok(result.stdout.includes('tauri.conf.json identifier does not end with .app'));
  assert.ok(result.stdout.includes('tauri.conf.json bundle.icon includes the Topos desktop icon set'));
  assert.ok(result.stdout.includes('src-tauri/Info.plist disables LSRequiresCarbon for the macOS app bundle'));
});

test('Tauri readiness rejects scaffold config without the Topos bundle icon', () => {
  const root = createFixture('missing-bundle-icon', {
    includeTauriPackages: true,
    includeTauriScripts: true,
    includeScaffold: true,
  });
  writeText(
    root,
    'src-tauri/tauri.conf.json',
    JSON.stringify(
      {
        productName: 'Topos',
        identifier: 'local.topos.desktop',
        build: {
          beforeDevCommand: 'npm run dev -- --host 127.0.0.1 --strictPort',
          beforeBuildCommand: 'npm run build',
          devUrl: 'http://localhost:5173',
          frontendDist: '../dist',
        },
        bundle: {
          active: true,
          targets: 'all',
        },
      },
      null,
      2,
    ),
  );
  const result = runReadiness(root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('tauri.conf.json bundle.icon must include icons/32x32.png, icons/128x128.png, icons/128x128@2x.png, icons/icon.icns'));
});

test('Tauri readiness uses scaffold plan package changes after scaffold exists', () => {
  const root = createFixture('plan-package-source', {
    includeTauriPackages: true,
    includeTauriScripts: true,
    includeScaffold: true,
    planOverrides: {
      packageChanges: {
        dependencies: {
          ...plannedPackageChanges.dependencies,
          '@tauri-apps/plugin-fs': '2',
        },
        devDependencies: plannedPackageChanges.devDependencies,
        scripts: plannedPackageChanges.scripts,
      },
    },
  });
  const result = runReadiness(root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('dependencies must include @tauri-apps/plugin-fs once src-tauri/ exists'));
});

test('Tauri readiness uses scaffold plan file list after scaffold exists', () => {
  const root = createFixture('plan-file-source', {
    includeTauriPackages: true,
    includeTauriScripts: true,
    includeScaffold: true,
    planOverrides: {
      scaffoldFiles: [
        ...plannedScaffoldFiles,
        {
          path: 'src-tauri/src/fixture_missing.rs',
          purpose: 'Fixture-only planned Rust file.',
          requiredTokens: ['fixture missing'],
        },
      ],
    },
  });
  const result = runReadiness(root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('Tauri scaffold file missing: src-tauri/src/fixture_missing.rs'));
});

test('Tauri readiness rejects scaffold package-lock drift', () => {
  const root = createFixture('scaffold-lock-drift', {
    includeTauriPackages: true,
    includeTauriScripts: true,
    includeScaffold: true,
    includePackageLock: true,
  });
  const result = runReadiness(root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('package-lock.json root dependencies must include @tauri-apps/api once src-tauri/ exists'));
  assert.ok(output.includes('package-lock.json must include node_modules/@tauri-apps/api once src-tauri/ exists'));
});

test('Tauri readiness rejects scaffold contract drift', () => {
  const root = createFixture('contract-drift', {
    includeTauriPackages: true,
    includeTauriScripts: true,
    includeScaffold: true,
  });

  writeText(
    root,
    'src-tauri/src/lib.rs',
    [
      '#[tauri::command]',
      'fn tessera_read_text_file(file_path: String) -> Result<String, String> { Ok(file_path) }',
      '#[tauri::command]',
      'fn tessera_write_text_file(path: String, body: String) -> Result<(), String> { Ok(()) }',
      'pub fn run() {',
      '  tauri::Builder::default()',
      '    .plugin(tauri_plugin_dialog::init())',
      '    .invoke_handler(tauri::generate_handler![tessera_read_text_file]);',
      '}',
    ].join('\n'),
  );
  writeText(
    root,
    'src/main.tauri.tsx',
    [
      'import { invoke } from "@tauri-apps/api/core";',
      'import { open, save } from "@tauri-apps/plugin-dialog";',
      'import { bootstrapToposTauriApp } from "./platform/tauriBootstrap";',
      'bootstrapToposTauriApp({ invoke, open, save });',
    ].join('\n'),
  );

  const result = runReadiness(root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('src-tauri/src/lib.rs read command must accept { path } as path: String and return Result'));
  assert.ok(output.includes('src-tauri/src/lib.rs write command must accept { path, contents } as Strings and return Result'));
  assert.ok(output.includes('src-tauri/src/lib.rs must register Topos commands and legacy aliases in one tauri::generate_handler![...]'));
  assert.ok(output.includes('src/main.tauri.tsx must contain ./index.css'));
  assert.ok(output.includes('src/main.tauri.tsx must pass deps into bootstrapToposTauriApp'));
});

test('Tauri readiness rejects a Vite entry that cannot install the Tauri native bridge', () => {
  const root = createFixture('runtime-entry-drift', {
    includeTauriPackages: true,
    includeTauriScripts: true,
    includeScaffold: true,
  });

  writeText(
    root,
    'src/main.tsx',
    [
      'import { mountToposApp } from "./ui/mountApp";',
      'mountToposApp();',
    ].join('\n'),
  );

  const result = runReadiness(root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('src/main.tsx must use @tauri-apps/api/core isTauri runtime guard before mounting'));
  assert.ok(output.includes('src/main.tsx must bootstrapToposTauriApp when index.html loads the web entry in Tauri'));
  assert.ok(output.includes('src/main.tsx must load @tauri-apps/api/core for the Tauri runtime'));
  assert.ok(output.includes('src/main.tsx must load @tauri-apps/plugin-dialog for native Open/Save dialogs'));
});

test('Tauri promotion gate includes browser handoff, scaffold, and desktop smoke checks', () => {
  const result = runReadinessScript(['--list-gate']);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  const commands = JSON.parse(result.stdout) as GateCommand[];

  assert.deepEqual(
    commands.map((entry) => `${entry.command} ${entry.args.join(' ')}`),
    [
      'npm run issues:gate',
      'npm run browser:smoke:manifest',
      'npm run browser:smoke:results -- --list-required',
      'npm run browser:smoke:template',
      'npm run browser:smoke:verified',
      'npm run tauri:approval:status',
      'npm run tauri:scaffold:plan',
      'npm run tauri:scaffold:template',
      'npm run tauri:scaffold:materialize',
      'npm run tauri:smoke:manifest',
      'npm run tauri:smoke:required',
      'npm run tauri:smoke:template',
      'npm run tauri:rust:test',
      'npm run typecheck',
      'npm run test',
      'npm run build',
    ],
  );
});

test('Tauri readiness surfaces apply branch lineage without requiring apply readiness', () => {
  const result = runReadinessScript(['--skip-environment']);
  const scaffoldPresent = existsSync(resolve(process.cwd(), 'src-tauri')) ? 'yes' : 'no';

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok(result.stdout.includes('apply readiness required branch: codex/tauri-scaffold-real-materialization'));
  assert.ok(result.stdout.includes(`apply readiness scaffold directory present: ${scaffoldPresent}`));
  assert.ok(result.stdout.includes('apply readiness current branch:'));
  assert.ok(result.stdout.includes('apply readiness worktree clean:'));
  assert.ok(result.stdout.includes('apply readiness apply branch exists:'));
  assert.ok(result.stdout.includes('apply readiness apply branch commit:'));
  assert.ok(result.stdout.includes('apply readiness current commit:'));
  assert.ok(result.stdout.includes('apply readiness apply branch contains current HEAD:'));
  assert.ok(result.stdout.includes('apply readiness current HEAD contains apply branch:'));
});
