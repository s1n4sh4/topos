#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import process from 'node:process';

const root = process.cwd();
const withWebGates = process.argv.includes('--with-web-gates');
const skipEnvironment = process.argv.includes('--skip-environment');
const packageJsonPath = 'package.json';
const scaffoldDir = 'src-tauri';

const requiredFrontendFiles = [
  'TAURI_PLAN.md',
  'TAURI_SCAFFOLD_CONTRACT.md',
  'src/model/documentFile.ts',
  'src/model/documentRepository.ts',
  'src/platform/nativeDocumentRepository.ts',
  'src/platform/runtimeDocumentRepository.ts',
  'src/platform/tauriNativeFileBridge.ts',
  'src/platform/tauriBootstrap.ts',
  'src/ui/mountApp.tsx',
];

const frontendTokenChecks = [
  {
    file: 'src/platform/tauriNativeFileBridge.ts',
    tokens: [
      'TAURI_READ_TEXT_FILE_COMMAND',
      'TAURI_WRITE_TEXT_FILE_COMMAND',
      'tessera_read_text_file',
      'tessera_write_text_file',
      'installTauriNativeFileBridge',
    ],
  },
  {
    file: 'src/platform/tauriBootstrap.ts',
    tokens: ['bootstrapTesseraTauriApp', 'installTauriNativeFileBridge', 'mount'],
  },
  {
    file: 'src/platform/runtimeDocumentRepository.ts',
    tokens: ['TESSERA_NATIVE_FILE_BRIDGE_KEY', 'NativeDocumentRepository', 'MemoryDocumentRepository'],
  },
];

const tauriPackageDeps = [
  { section: 'dependencies', name: '@tauri-apps/api' },
  { section: 'dependencies', name: '@tauri-apps/plugin-dialog' },
  { section: 'devDependencies', name: '@tauri-apps/cli' },
];

const scaffoldFiles = [
  'src-tauri/Cargo.toml',
  'src-tauri/tauri.conf.json',
  'src-tauri/src/lib.rs',
  'src/main.tauri.tsx',
];

const scaffoldTokenChecks = [
  {
    file: 'src-tauri/Cargo.toml',
    tokens: ['tauri', 'tauri-plugin-dialog', 'serde', 'serde_json'],
  },
  {
    file: 'src-tauri/src/lib.rs',
    tokens: [
      '#[tauri::command]',
      'tessera_read_text_file',
      'tessera_write_text_file',
      'tauri_plugin_dialog::init()',
      'tauri::generate_handler!',
    ],
  },
  {
    file: 'src/main.tauri.tsx',
    tokens: [
      '@tauri-apps/api/core',
      '@tauri-apps/plugin-dialog',
      'bootstrapTesseraTauriApp',
      'invoke',
      'open',
      'save',
    ],
  },
];

const webGateCommands = [
  ['npm', ['run', 'typecheck']],
  ['npm', ['run', 'test']],
  ['npm', ['run', 'build']],
];

const failures = [];
const warnings = [];
const passes = [];

function pass(message) {
  passes.push(message);
}

function fail(message) {
  failures.push(message);
}

function warn(message) {
  warnings.push(message);
}

function fileExists(path) {
  return existsSync(path) && statSync(path).isFile();
}

function dirExists(path) {
  return existsSync(path) && statSync(path).isDirectory();
}

function readText(path) {
  return readFileSync(path, 'utf8');
}

function readJson(path) {
  try {
    return JSON.parse(readText(path));
  } catch (error) {
    fail(`${path} is not valid JSON: ${formatError(error)}`);
    return null;
  }
}

function runTool(command, args, label, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  const output = firstLine(result.stdout) || firstLine(result.stderr);

  if (result.error) {
    const message = `${label} not available (${formatError(result.error)})`;
    if (options.optional) {
      warn(message);
    } else {
      fail(message);
    }
    return;
  }

  if (result.status !== 0) {
    const message = `${label} failed${output ? `: ${output}` : ''}`;
    if (options.optional) {
      warn(message);
    } else {
      fail(message);
    }
    return;
  }

  pass(`${label}: ${output || 'ok'}`);
}

function firstLine(value) {
  return value.trim().split('\n').find(Boolean) ?? '';
}

function formatError(error) {
  return error instanceof Error ? error.message : String(error);
}

function checkRequiredFiles(paths, label) {
  for (const path of paths) {
    if (fileExists(path)) {
      pass(`${label}: ${path}`);
    } else {
      fail(`${label} missing: ${path}`);
    }
  }
}

function checkTokens(checks) {
  for (const check of checks) {
    if (!fileExists(check.file)) {
      fail(`Cannot check tokens in missing file: ${check.file}`);
      continue;
    }

    const text = readText(check.file);
    for (const token of check.tokens) {
      if (text.includes(token)) {
        pass(`${check.file} contains ${token}`);
      } else {
        fail(`${check.file} must contain ${token}`);
      }
    }
  }
}

function checkEnvironment() {
  runTool('node', ['--version'], 'Node.js');
  runTool('npm', ['--version'], 'npm');
  runTool('rustc', ['--version'], 'Rust compiler');
  runTool('cargo', ['--version'], 'Cargo');
  runTool('rustup', ['--version'], 'rustup', { optional: true });

  if (process.platform === 'darwin') {
    runTool('xcode-select', ['-p'], 'Xcode Command Line Tools');
  } else {
    warn(`No platform-specific system dependency probe for ${process.platform}; check Tauri docs before scaffolding.`);
  }
}

function checkPackage(packageJson) {
  if (!packageJson) {
    return;
  }

  for (const script of ['dev', 'build', 'typecheck', 'test', 'foundation:gate', 'tauri:readiness', 'tauri:gate']) {
    if (typeof packageJson.scripts?.[script] === 'string') {
      pass(`package script: ${script}`);
    } else {
      fail(`package.json must define script: ${script}`);
    }
  }

  if (typeof packageJson.scripts?.['tauri:gate'] === 'string') {
    if (packageJson.scripts['tauri:gate'].includes('--with-web-gates')) {
      pass('package script tauri:gate includes web gates');
    } else {
      fail('package script tauri:gate must run readiness with --with-web-gates');
    }
  }

  const hasScaffold = dirExists(scaffoldDir);
  const presentTauriDeps = tauriPackageDeps.filter(({ section, name }) => {
    return typeof packageJson[section]?.[name] === 'string';
  });

  if (!hasScaffold && presentTauriDeps.length > 0) {
    fail(`Tauri package dependencies are present before ${scaffoldDir}/ exists: ${presentTauriDeps.map((dep) => dep.name).join(', ')}`);
  }

  if (hasScaffold) {
    for (const { section, name } of tauriPackageDeps) {
      if (typeof packageJson[section]?.[name] === 'string') {
        pass(`${section}: ${name}`);
      } else {
        fail(`${section} must include ${name} once ${scaffoldDir}/ exists`);
      }
    }

    for (const script of ['tauri:dev', 'tauri:build']) {
      if (typeof packageJson.scripts?.[script] === 'string') {
        pass(`package script: ${script}`);
      } else {
        fail(`package.json must define script: ${script} once ${scaffoldDir}/ exists`);
      }
    }
  }
}

function checkScaffoldConfig() {
  if (!dirExists(scaffoldDir)) {
    pass(`${scaffoldDir}/ not present; scaffold checks are pending approval.`);
    return;
  }

  checkRequiredFiles(scaffoldFiles, 'Tauri scaffold file');
  checkTokens(scaffoldTokenChecks);

  const config = readJson('src-tauri/tauri.conf.json');
  if (!config) {
    return;
  }

  if (config.productName === 'Tessera') {
    pass('tauri.conf.json productName is Tessera');
  } else {
    fail('tauri.conf.json productName must be Tessera');
  }

  if (config.build?.beforeDevCommand === 'npm run dev') {
    pass('tauri.conf.json build.beforeDevCommand uses npm run dev');
  } else {
    fail('tauri.conf.json build.beforeDevCommand must be npm run dev');
  }

  if (config.build?.beforeBuildCommand === 'npm run build') {
    pass('tauri.conf.json build.beforeBuildCommand uses npm run build');
  } else {
    fail('tauri.conf.json build.beforeBuildCommand must be npm run build');
  }

  if (typeof config.build?.devUrl === 'string' && config.build.devUrl.includes('5173')) {
    pass('tauri.conf.json build.devUrl targets the Vite dev server');
  } else {
    fail('tauri.conf.json build.devUrl must target the Vite dev server');
  }

  if (config.build?.frontendDist === '../dist') {
    pass('tauri.conf.json build.frontendDist is ../dist');
  } else {
    fail('tauri.conf.json build.frontendDist must be ../dist');
  }
}

function printResults() {
  console.log('Tessera Tauri readiness');
  console.log(`cwd: ${root}`);

  for (const message of passes) {
    console.log(`ok  ${message}`);
  }

  for (const message of warnings) {
    console.warn(`warn ${message}`);
  }

  for (const message of failures) {
    console.error(`fail ${message}`);
  }
}

function runWebGates() {
  for (const [command, args] of webGateCommands) {
    console.log(`\n> ${command} ${args.join(' ')}`);
    const result = spawnSync(command, args, {
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });

    if (result.error) {
      console.error(formatError(result.error));
      process.exit(1);
    }

    if (result.status !== 0) {
      process.exit(result.status ?? 1);
    }
  }
}

const packageJson = readJson(packageJsonPath);
if (skipEnvironment) {
  pass('environment checks skipped');
} else {
  checkEnvironment();
}
checkRequiredFiles(requiredFrontendFiles, 'frontend contract file');
checkTokens(frontendTokenChecks);
checkPackage(packageJson);
checkScaffoldConfig();
printResults();

if (failures.length > 0) {
  process.exit(1);
}

if (withWebGates) {
  runWebGates();
}
