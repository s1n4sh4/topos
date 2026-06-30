import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';

const templateScript = resolve(process.cwd(), 'scripts/tauri-scaffold-template.mjs');

interface ListedTemplate {
  path: string;
  templatePath: string;
}

function runTemplate(args: string[], cwd = process.cwd()) {
  return spawnSync(process.execPath, [templateScript, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

function createFixture(name: string): string {
  const root = join(tmpdir(), `tessera-tauri-template-${process.pid}-${name}`);
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });
  return root;
}

function writeText(root: string, path: string, text: string): void {
  const fullPath = join(root, path);
  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, text);
}

function writePlan(root: string, scaffoldFiles: unknown[] = [
  {
    path: 'src-tauri/tauri.conf.json',
    requiredTokens: ['Topos', 'npm run dev', 'npm run build', '5173', '../dist'],
  },
  {
    path: 'src-tauri/src/lib.rs',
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
    path: 'src/main.tauri.tsx',
    requiredTokens: ['bootstrapToposTauriApp', 'invoke', 'open', 'save'],
  },
]): void {
  writeText(
    root,
    'TAURI_SCAFFOLD_PLAN.json',
    JSON.stringify(
      {
        scaffoldFiles,
      },
      null,
      2,
    ),
  );
}

test('Tauri scaffold template lists the planned scaffold files', () => {
  const result = runTemplate(['--list']);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  const rows = JSON.parse(result.stdout) as ListedTemplate[];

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
  assert.ok(rows.every((row) => row.templatePath.startsWith('templates/tauri-scaffold/')));
});

test('Tauri scaffold template rejects missing planned template files', () => {
  const root = createFixture('missing-template');
  writePlan(root);
  writeText(
    root,
    'templates/tauri-scaffold/src-tauri/tauri.conf.json',
    JSON.stringify(
      {
        productName: 'Topos',
        build: {
          beforeDevCommand: 'npm run dev -- --host 127.0.0.1 --strictPort',
          beforeBuildCommand: 'npm run build',
          devUrl: 'http://127.0.0.1:5173',
          frontendDist: '../dist',
        },
      },
      null,
      2,
    ),
  );

  const result = runTemplate(['--plan', 'TAURI_SCAFFOLD_PLAN.json'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('Tauri scaffold template missing: templates/tauri-scaffold/src-tauri/src/lib.rs'));
});

test('Tauri scaffold template rejects unsafe planned paths', () => {
  const root = createFixture('unsafe-template-path');
  writePlan(root, [
    {
      path: '../src-tauri/Cargo.toml',
      requiredTokens: ['tauri'],
    },
    {
      path: 'src-tauri/./tauri.conf.json',
      requiredTokens: ['Topos'],
    },
  ]);

  const result = runTemplate(['--plan', 'TAURI_SCAFFOLD_PLAN.json'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('unsafe Tauri scaffold template path: ../src-tauri/Cargo.toml'));
  assert.ok(output.includes('unsafe Tauri scaffold template path: src-tauri/./tauri.conf.json'));
});

test('Tauri scaffold template rejects unplanned template files', () => {
  const root = createFixture('unplanned-template-file');
  writePlan(root);
  writeText(
    root,
    'templates/tauri-scaffold/src-tauri/tauri.conf.json',
    JSON.stringify(
      {
        productName: 'Topos',
        build: {
          beforeDevCommand: 'npm run dev -- --host 127.0.0.1 --strictPort',
          beforeBuildCommand: 'npm run build',
          devUrl: 'http://127.0.0.1:5173',
          frontendDist: '../dist',
        },
      },
      null,
      2,
    ),
  );
  writeText(
    root,
    'templates/tauri-scaffold/src-tauri/src/lib.rs',
    [
      '#[tauri::command]',
      'fn topos_read_text_file(path: String) -> Result<String, String> { Ok(path) }',
      '#[tauri::command]',
      'fn topos_write_text_file(path: String, contents: String) -> Result<(), String> { let _ = (path, contents); Ok(()) }',
      '#[tauri::command]',
      'fn tessera_read_text_file(path: String) -> Result<String, String> { topos_read_text_file(path) }',
      '#[tauri::command]',
      'fn tessera_write_text_file(path: String, contents: String) -> Result<(), String> { topos_write_text_file(path, contents) }',
      'pub fn run() {',
      '  tauri::Builder::default()',
      '    .plugin(tauri_plugin_dialog::init())',
      '    .invoke_handler(tauri::generate_handler![topos_read_text_file, topos_write_text_file, tessera_read_text_file, tessera_write_text_file]);',
      '}',
    ].join('\n'),
  );
  writeText(
    root,
    'templates/tauri-scaffold/src/main.tauri.tsx',
    [
      "import { invoke } from '@tauri-apps/api/core';",
      "import { open, save } from '@tauri-apps/plugin-dialog';",
      "import { bootstrapToposTauriApp } from './platform/tauriBootstrap';",
      'bootstrapToposTauriApp({ deps: { commands: { invoke }, dialogs: { open, save } } });',
    ].join('\n'),
  );
  writeText(root, 'templates/tauri-scaffold/.DS_Store', 'junk');

  const result = runTemplate(['--plan', 'TAURI_SCAFFOLD_PLAN.json'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('unplanned Tauri scaffold template file: templates/tauri-scaffold/.DS_Store'));
});

test('Tauri scaffold template rejects Rust and frontend entry drift', () => {
  const root = createFixture('template-drift');
  writePlan(root);
  writeText(
    root,
    'templates/tauri-scaffold/src-tauri/tauri.conf.json',
    JSON.stringify(
      {
        productName: 'Topos',
        build: {
          beforeDevCommand: 'npm run dev -- --host 127.0.0.1 --strictPort',
          beforeBuildCommand: 'npm run build',
          devUrl: 'http://127.0.0.1:5173',
          frontendDist: '../dist',
        },
      },
      null,
      2,
    ),
  );
  writeText(
    root,
    'templates/tauri-scaffold/src-tauri/src/lib.rs',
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
    'templates/tauri-scaffold/src/main.tauri.tsx',
    [
      "import { invoke } from '@tauri-apps/api/core';",
      "import { open, save } from '@tauri-apps/plugin-dialog';",
      "import { bootstrapToposTauriApp } from './platform/tauriBootstrap';",
      'bootstrapToposTauriApp({ invoke, open, save });',
    ].join('\n'),
  );

  const result = runTemplate(['--plan', 'TAURI_SCAFFOLD_PLAN.json'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('template read command must accept { path } as path: String and return Result'));
  assert.ok(output.includes('template write command must accept { path, contents } as Strings and return Result'));
  assert.ok(output.includes('template must register Topos commands and legacy aliases in one tauri::generate_handler![...]'));
  assert.ok(output.includes('template frontend must pass deps into bootstrapToposTauriApp'));
});
