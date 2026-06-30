#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import process from 'node:process';

const root = process.cwd();
const withWebGates = process.argv.includes('--with-web-gates');
const skipEnvironment = process.argv.includes('--skip-environment');
const shouldListGate = process.argv.includes('--list-gate');
const packageJsonPath = 'package.json';
const packageLockPath = 'package-lock.json';
const scaffoldPlanPath = 'TAURI_SCAFFOLD_PLAN.json';
const scaffoldDir = 'src-tauri';

const requiredFrontendFiles = [
  'TAURI_PLAN.md',
  'TAURI_SCAFFOLD_CONTRACT.md',
  'TAURI_SCAFFOLD_PLAN.json',
  'TAURI_SCAFFOLD_APPROVAL.md',
  'src/model/documentFile.ts',
  'src/model/documentRepository.ts',
  'src/platform/nativeDocumentRepository.ts',
  'src/platform/runtimeDocumentRepository.ts',
  'src/platform/tauriNativeFileBridge.ts',
  'src/platform/tauriBootstrap.ts',
  'src/platform/tauriBridgeSmoke.ts',
  'src/ui/mountApp.tsx',
  'scripts/tauri-native-bridge-smoke.mjs',
  'scripts/tauri-desktop-smoke-results.mjs',
  'scripts/tauri-bundle-check.mjs',
];

const frontendTokenChecks = [
  {
    file: 'src/platform/tauriNativeFileBridge.ts',
    tokens: [
      'TAURI_READ_TEXT_FILE_COMMAND',
      'TAURI_WRITE_TEXT_FILE_COMMAND',
      'topos_read_text_file',
      'topos_write_text_file',
      'tessera_read_text_file',
      'tessera_write_text_file',
      'installTauriNativeFileBridge',
    ],
  },
  {
    file: 'src/platform/tauriBootstrap.ts',
    tokens: ['bootstrapToposTauriApp', 'bootstrapTesseraTauriApp', 'installTauriNativeFileBridge', 'mount'],
  },
  {
    file: 'src/platform/runtimeDocumentRepository.ts',
    tokens: ['TOPOS_NATIVE_FILE_BRIDGE_KEY', 'TESSERA_NATIVE_FILE_BRIDGE_KEY', 'NativeDocumentRepository', 'MemoryDocumentRepository'],
  },
  {
    file: 'src/platform/tauriBridgeSmoke.ts',
    tokens: [
      'runTauriBridgeStartupSmoke',
      'VITE_TOPOS_TAURI_BRIDGE_SMOKE_RESULT_PATH',
      'DocumentSession',
      'NativeDocumentRepository',
      'saveAs',
      'pickOpenRef',
      'writeTextFile',
      'readTextFile',
    ],
  },
];

const promotionGateCommands = [
  ['npm', ['run', 'issues:gate']],
  ['npm', ['run', 'browser:smoke:manifest']],
  ['npm', ['run', 'browser:smoke:results', '--', '--list-required']],
  ['npm', ['run', 'browser:smoke:template']],
  ['npm', ['run', 'browser:smoke:verified']],
  ['npm', ['run', 'tauri:approval:status']],
  ['npm', ['run', 'tauri:scaffold:plan']],
  ['npm', ['run', 'tauri:scaffold:template']],
  ['npm', ['run', 'tauri:scaffold:materialize']],
  ['npm', ['run', 'tauri:smoke:manifest']],
  ['npm', ['run', 'tauri:smoke:required']],
  ['npm', ['run', 'tauri:smoke:template']],
  ['npm', ['run', 'tauri:rust:test'], { requiresScaffold: true }],
  ['npm', ['run', 'typecheck']],
  ['npm', ['run', 'test']],
  ['npm', ['run', 'build']],
];

const failures = [];
const warnings = [];
const passes = [];
let plannedPackageDeps = [];
let plannedTauriScripts = [];
let plannedScaffoldFiles = [];
let plannedScaffoldTokenChecks = [];
let approvalCommands = [];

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
  checkToolVersionAtLeast('rustc', ['--version'], 'Rust compiler', 1, 85, 'Rust 2024 edition dependencies');
  checkToolVersionAtLeast('cargo', ['--version'], 'Cargo', 1, 85, 'Rust 2024 edition dependencies');
  runTool('rustup', ['--version'], 'rustup', { optional: true });

  if (process.platform === 'darwin') {
    runTool('xcode-select', ['-p'], 'Xcode Command Line Tools');
  } else {
    warn(`No platform-specific system dependency probe for ${process.platform}; check Tauri docs before scaffolding.`);
  }
}

function checkToolVersionAtLeast(command, args, label, minimumMajor, minimumMinor, reason) {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  if (result.error || result.status !== 0) {
    return;
  }

  const output = firstLine(result.stdout) || firstLine(result.stderr);
  const version = parseMajorMinorVersion(output);
  if (!version) {
    warn(`${label} version could not be parsed for ${reason}: ${output || 'empty output'}`);
    return;
  }

  const meetsMinimum =
    version.major > minimumMajor ||
    (version.major === minimumMajor && version.minor >= minimumMinor);

  if (meetsMinimum) {
    pass(`${label} >= ${minimumMajor}.${minimumMinor} for ${reason}: ${version.major}.${version.minor}`);
  } else {
    fail(`${label} must be >= ${minimumMajor}.${minimumMinor} for ${reason}; found ${version.major}.${version.minor}`);
  }
}

function parseMajorMinorVersion(value) {
  const match = value.match(/\b(\d+)\.(\d+)(?:\.\d+)?\b/);
  if (!match) {
    return null;
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
  };
}

function checkPackage(packageJson) {
  if (!packageJson) {
    return;
  }

  for (const script of [
    'dev',
    'build',
    'typecheck',
    'test',
    'issues:gate',
    'browser:smoke:manifest',
    'browser:smoke:results',
    'browser:smoke:template',
    'browser:smoke:verified',
    'foundation:gate',
    'tauri:scaffold:plan',
    'tauri:scaffold:template',
    'tauri:scaffold:materialize',
    'tauri:scaffold:apply-preflight',
    'tauri:approval:status',
    'tauri:approval:packet',
    'tauri:approval:ready',
    'tauri:approval:decision',
    'tauri:approval:decision:json',
    'tauri:approval:gate',
    'tauri:smoke:manifest',
    'tauri:smoke:required',
    'tauri:smoke:results',
    'tauri:smoke:template',
    'tauri:smoke:write-template',
    'tauri:smoke:write-observed',
    'tauri:smoke:verified',
    'tauri:bridge-smoke',
    'tauri:readiness',
    'tauri:gate',
    'tauri:build:app',
    'tauri:bundle:smoke',
    'tauri:bundle:check',
    'tauri:bundle:gate',
  ]) {
    if (typeof packageJson.scripts?.[script] === 'string') {
      pass(`package script: ${script}`);
    } else {
      fail(`package.json must define script: ${script}`);
    }
  }

  if (typeof packageJson.scripts?.['tauri:gate'] === 'string') {
    if (packageJson.scripts['tauri:gate'].includes('--with-web-gates')) {
      pass('package script tauri:gate includes promotion gates');
    } else {
      fail('package script tauri:gate must run readiness with --with-web-gates');
    }
  }
  checkPackageScriptContains(packageJson, 'tauri:bridge-smoke', 'scripts/tauri-native-bridge-smoke.mjs');
  checkPackageScriptContains(packageJson, 'tauri:smoke:write-observed', 'scripts/tauri-desktop-smoke-results.mjs');
  checkPackageScriptContains(packageJson, 'tauri:build:app', 'tauri build --bundles app --no-sign');
  checkPackageScriptContains(packageJson, 'tauri:bundle:smoke', 'scripts/tauri-native-bridge-smoke.mjs --bundle');
  checkPackageScriptContains(packageJson, 'tauri:bundle:check', 'scripts/tauri-bundle-check.mjs');
  checkPackageScriptContains(packageJson, 'tauri:bundle:gate', 'npm run tauri:bundle:smoke');
  checkPackageScriptContains(packageJson, 'tauri:bundle:gate', 'npm run tauri:build:app');
  checkPackageScriptContains(packageJson, 'tauri:bundle:gate', 'npm run tauri:bundle:check');

  for (const command of approvalCommands) {
    const scriptName = getNpmRunScriptName(command.command);
    if (scriptName) {
      if (typeof packageJson.scripts?.[scriptName] === 'string') {
        pass(`${command.label} package script exists: ${scriptName}`);
      } else {
        fail(`${command.label} package script missing: ${scriptName}`);
      }
    }
  }

  const approvalScriptNames = new Set(
    approvalCommands
      .map((command) => getNpmRunScriptName(command.command))
      .filter((scriptName) => typeof scriptName === 'string'),
  );
  for (const requiredScript of ['tauri:approval:packet', 'tauri:approval:decision', 'tauri:approval:decision:json', 'tauri:approval:gate']) {
    if (approvalScriptNames.has(requiredScript)) {
      pass(`approval command registered in plan: ${requiredScript}`);
    } else {
      fail(`${scaffoldPlanPath} must register approval command script: ${requiredScript}`);
    }
  }

  const approvalGateScript = packageJson.scripts?.['tauri:approval:gate'];
  if (typeof approvalGateScript === 'string') {
    const requiredApprovalGateCommands = [
      'npm run tauri:approval:ready',
      'npm run tauri:gate',
      'npm run tauri:approval:decision:json',
      'npm run tauri:approval:decision',
    ];
    if (
      packageScriptRunsCommandSequence(approvalGateScript, requiredApprovalGateCommands)
    ) {
      pass('package script tauri:approval:gate runs approval-ready, promotion, JSON decision, and approval decision');
    } else {
      fail(
        'package script tauri:approval:gate must run npm run tauri:approval:ready, npm run tauri:gate, npm run tauri:approval:decision:json, and npm run tauri:approval:decision',
      );
    }
  }

  const hasScaffold = dirExists(scaffoldDir);
  const presentTauriDeps = plannedPackageDeps.filter(({ section, name }) => {
    return typeof packageJson[section]?.[name] === 'string';
  });

  if (!hasScaffold && presentTauriDeps.length > 0) {
    fail(`Tauri package dependencies are present before ${scaffoldDir}/ exists: ${presentTauriDeps.map((dep) => dep.name).join(', ')}`);
  }

  if (hasScaffold) {
    if (typeof packageJson.scripts?.['tauri:rust:test'] === 'string') {
      pass('package script: tauri:rust:test');
    } else {
      fail(`package.json must define script: tauri:rust:test once ${scaffoldDir}/ exists`);
    }

    for (const { section, name } of plannedPackageDeps) {
      if (typeof packageJson[section]?.[name] === 'string') {
        pass(`${section}: ${name}`);
      } else {
        fail(`${section} must include ${name} once ${scaffoldDir}/ exists`);
      }
    }

    for (const { name } of plannedTauriScripts) {
      if (typeof packageJson.scripts?.[name] === 'string') {
        pass(`package script: ${name}`);
      } else {
        fail(`package.json must define script: ${name} once ${scaffoldDir}/ exists`);
      }
    }

    for (const { name, command } of plannedTauriScripts) {
      checkPackageScriptContains(packageJson, name, command);
    }
  }
}

function checkPackageLock(packageJson) {
  if (!fileExists(packageLockPath)) {
    pass(`${packageLockPath} not present; lockfile dependency check skipped.`);
    return;
  }

  const packageLock = readJson(packageLockPath);
  if (!packageLock) {
    return;
  }

  const hasScaffold = dirExists(scaffoldDir);
  const rootPackage = packageLock.packages?.[''];
  const lockPackages = packageLock.packages;

  if (!isRecord(rootPackage) || !isRecord(lockPackages)) {
    fail(`${packageLockPath} must be npm lockfile v3 with packages entries`);
    return;
  }

  const lockTauriEntries = collectLockTauriEntries(rootPackage, lockPackages);

  if (!hasScaffold) {
    if (lockTauriEntries.length > 0) {
      fail(`Tauri package lock entries are present before ${scaffoldDir}/ exists: ${lockTauriEntries.join(', ')}`);
    } else {
      pass(`${packageLockPath} has no pre-scaffold Tauri entries`);
    }
    return;
  }

  for (const { section, name } of plannedPackageDeps) {
    if (typeof packageJson?.[section]?.[name] !== 'string') {
      continue;
    }

    if (typeof rootPackage[section]?.[name] === 'string') {
      pass(`${packageLockPath} root ${section}: ${name}`);
    } else {
      fail(`${packageLockPath} root ${section} must include ${name} once ${scaffoldDir}/ exists`);
    }

    if (isRecord(lockPackages[`node_modules/${name}`])) {
      pass(`${packageLockPath} package entry: node_modules/${name}`);
    } else {
      fail(`${packageLockPath} must include node_modules/${name} once ${scaffoldDir}/ exists`);
    }
  }
}

function collectLockTauriEntries(rootPackage, lockPackages) {
  const entries = [];
  for (const { section, name } of plannedPackageDeps) {
    if (typeof rootPackage[section]?.[name] === 'string') {
      entries.push(`${section}:${name}`);
    }
    if (isRecord(lockPackages[`node_modules/${name}`])) {
      entries.push(`node_modules/${name}`);
    }
  }
  return entries;
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function checkScaffoldConfig() {
  if (!dirExists(scaffoldDir)) {
    pass(`${scaffoldDir}/ not present; scaffold checks are pending approval.`);
    return;
  }

  checkRequiredFiles(plannedScaffoldFiles, 'Tauri scaffold file');
  checkTokens(plannedScaffoldTokenChecks);
  checkScaffoldRustCommands();
  checkScaffoldFrontendEntry();
  checkViteRuntimeEntry();
  checkMacInfoPlistOverride();

  const config = readJson('src-tauri/tauri.conf.json');
  if (!config) {
    return;
  }

  if (config.productName === 'Topos') {
    pass('tauri.conf.json productName is Topos');
  } else {
    fail('tauri.conf.json productName must be Topos');
  }

  if (config.identifier === 'local.topos.desktop') {
    pass('tauri.conf.json identifier is local.topos.desktop');
  } else {
    fail('tauri.conf.json identifier must be local.topos.desktop');
  }

  if (typeof config.identifier === 'string' && !config.identifier.endsWith('.app')) {
    pass('tauri.conf.json identifier does not end with .app');
  } else {
    fail('tauri.conf.json identifier must not end with .app');
  }

  if (config.build?.beforeDevCommand === 'npm run dev -- --host 127.0.0.1 --strictPort') {
    pass('tauri.conf.json build.beforeDevCommand binds Vite to 127.0.0.1 strict port');
  } else {
    fail('tauri.conf.json build.beforeDevCommand must be npm run dev -- --host 127.0.0.1 --strictPort');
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

  const requiredBundleIcons = [
    'icons/32x32.png',
    'icons/128x128.png',
    'icons/128x128@2x.png',
    'icons/icon.icns',
  ];
  const bundleIcons = config.bundle?.icon;
  if (Array.isArray(bundleIcons) && requiredBundleIcons.every((icon) => bundleIcons.includes(icon))) {
    pass('tauri.conf.json bundle.icon includes the Topos desktop icon set');
  } else {
    fail(`tauri.conf.json bundle.icon must include ${requiredBundleIcons.join(', ')}`);
  }
}

function checkMacInfoPlistOverride() {
  const path = 'src-tauri/Info.plist';
  if (!fileExists(path)) {
    fail(`${path} must exist to override macOS bundle launch metadata`);
    return;
  }

  const text = readText(path);
  if (text.includes('LSRequiresCarbon') && text.includes('<false/>')) {
    pass('src-tauri/Info.plist disables LSRequiresCarbon for the macOS app bundle');
  } else {
    fail('src-tauri/Info.plist must set LSRequiresCarbon to false');
  }
}

function checkApplyReadinessSurface(plan) {
  if (!isRecord(plan)) {
    return;
  }

  const requiredBranch = typeof plan.applyBranchName === 'string' && plan.applyBranchName.length > 0
    ? plan.applyBranchName
    : null;
  const git = inspectGitState();
  const hasScaffold = dirExists(scaffoldDir);

  if (requiredBranch) {
    pass(`apply readiness required branch: ${requiredBranch}`);
  } else {
    fail(`${scaffoldPlanPath} must define applyBranchName for apply readiness reporting`);
  }

  pass(`apply readiness scaffold directory present: ${formatBoolean(hasScaffold)}`);

  if (!git.insideWorktree) {
    pass('apply readiness git status: not a git worktree; branch lineage unavailable');
    return;
  }

  pass(`apply readiness current branch: ${formatNullable(git.currentBranch)}`);
  pass(`apply readiness worktree clean: ${formatBoolean(git.worktreeClean)}`);

  if (requiredBranch && git.currentBranch) {
    pass(`apply readiness branch matches required: ${formatBoolean(git.currentBranch === requiredBranch)}`);
  }

  const lineage = inspectApplyBranchLineage(requiredBranch);
  pass(`apply readiness apply branch exists: ${formatBoolean(lineage.applyBranchExists)}`);
  pass(`apply readiness apply branch commit: ${formatNullable(lineage.applyBranchCommit)}`);
  pass(`apply readiness current commit: ${formatNullable(lineage.currentCommit)}`);
  pass(`apply readiness apply branch contains current HEAD: ${formatBoolean(lineage.applyBranchContainsCurrentHead)}`);
  pass(`apply readiness current HEAD contains apply branch: ${formatBoolean(lineage.currentHeadContainsApplyBranch)}`);
}

function checkPackageScriptContains(packageJson, script, requiredText) {
  const value = packageJson?.scripts?.[script];
  if (typeof value !== 'string') {
    return;
  }

  if (value.includes(requiredText)) {
    pass(`package script ${script} runs ${requiredText}`);
  } else {
    fail(`package script ${script} must run ${requiredText}`);
  }
}

function packageScriptRunsCommandSequence(script, requiredCommands) {
  let requiredIndex = 0;
  const commands = splitPackageScriptCommands(script);

  for (const command of commands) {
    if (command === requiredCommands[requiredIndex]) {
      requiredIndex += 1;
    }
    if (requiredIndex === requiredCommands.length) {
      return true;
    }
  }

  return false;
}

function splitPackageScriptCommands(script) {
  return script
    .split('&&')
    .map((command) => command.trim())
    .filter((command) => command.length > 0);
}

function getNpmRunScriptName(command) {
  if (typeof command !== 'string') {
    return null;
  }

  const match = command.match(/^npm run ([^\s]+)/);
  return match?.[1] ?? null;
}

function inspectGitState() {
  const inside = runGit(['rev-parse', '--is-inside-work-tree']);
  if (inside.status !== 0 || inside.stdout.trim() !== 'true') {
    return {
      insideWorktree: false,
      currentBranch: null,
      worktreeClean: null,
    };
  }

  const branch = runGit(['branch', '--show-current']);
  const statusResult = runGit(['status', '--porcelain=v1', '--untracked-files=all']);

  return {
    insideWorktree: true,
    currentBranch: branch.status === 0 ? branch.stdout.trim() || null : null,
    worktreeClean: statusResult.status === 0 ? statusResult.stdout.trim().length === 0 : null,
  };
}

function inspectApplyBranchLineage(requiredBranch) {
  const unknown = {
    applyBranchExists: null,
    applyBranchCommit: null,
    currentCommit: null,
    applyBranchContainsCurrentHead: null,
    currentHeadContainsApplyBranch: null,
  };

  if (!requiredBranch) {
    return unknown;
  }

  const currentCommitResult = runGit(['rev-parse', 'HEAD']);
  const currentCommit = currentCommitResult.status === 0
    ? currentCommitResult.stdout.trim() || null
    : null;
  const applyBranchResult = runGit(['rev-parse', '--verify', `refs/heads/${requiredBranch}`]);
  const applyBranchCommit = applyBranchResult.status === 0
    ? applyBranchResult.stdout.trim() || null
    : null;

  if (!currentCommit || !applyBranchCommit) {
    return {
      ...unknown,
      applyBranchExists: Boolean(applyBranchCommit),
      applyBranchCommit,
      currentCommit,
    };
  }

  return {
    applyBranchExists: true,
    applyBranchCommit,
    currentCommit,
    applyBranchContainsCurrentHead: isAncestor(currentCommit, applyBranchCommit),
    currentHeadContainsApplyBranch: isAncestor(applyBranchCommit, currentCommit),
  };
}

function isAncestor(ancestorCommit, descendantCommit) {
  const result = runGit(['merge-base', '--is-ancestor', ancestorCommit, descendantCommit]);
  if (result.status === 0) return true;
  if (result.status === 1) return false;
  return null;
}

function runGit(args) {
  const result = spawnSync('git', args, {
    encoding: 'utf8',
  });

  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? '',
  };
}

function formatNullable(value) {
  return typeof value === 'string' && value.length > 0 ? value : 'unknown';
}

function formatBoolean(value) {
  if (value === true) return 'yes';
  if (value === false) return 'no';
  return 'unknown';
}

function collectScaffoldPlanTargets(plan) {
  const packageChanges = isRecord(plan?.packageChanges) ? plan.packageChanges : null;
  const packageDeps = [];
  const tauriScripts = [];
  const scaffoldFiles = [];
  const tokenChecks = [];

  if (packageChanges) {
    for (const section of ['dependencies', 'devDependencies']) {
      const entries = packageChanges[section];
      if (!isRecord(entries)) {
        continue;
      }

      for (const name of Object.keys(entries)) {
        packageDeps.push({ section, name });
      }
    }

    if (isRecord(packageChanges.scripts)) {
      for (const [name, command] of Object.entries(packageChanges.scripts)) {
        if (typeof command === 'string') {
          tauriScripts.push({ name, command });
        }
      }
    }
  }

  if (Array.isArray(plan?.scaffoldFiles)) {
    for (const file of plan.scaffoldFiles) {
      if (!isRecord(file) || typeof file.path !== 'string') {
        continue;
      }

      scaffoldFiles.push(file.path);
      tokenChecks.push({
        file: file.path,
        tokens: Array.isArray(file.requiredTokens)
          ? file.requiredTokens.filter((token) => typeof token === 'string')
          : [],
      });
    }
  }

  return {
    packageDeps,
    tauriScripts,
    scaffoldFiles,
    tokenChecks,
    approvalDecisionCommand: typeof plan?.approvalDecisionCommand === 'string'
      ? plan.approvalDecisionCommand
      : null,
    approvalDecisionJsonCommand: typeof plan?.approvalDecisionJsonCommand === 'string'
      ? plan.approvalDecisionJsonCommand
      : null,
    approvalGateCommand: typeof plan?.approvalGateCommand === 'string'
      ? plan.approvalGateCommand
      : null,
    approvalPacketCommand: typeof plan?.approvalPacketCommand === 'string'
      ? plan.approvalPacketCommand
      : null,
  };
}

function checkScaffoldPlanTargets(plan, targets) {
  if (!isRecord(plan)) {
    fail(`${scaffoldPlanPath} must be a JSON object`);
    return;
  }

  if (targets.packageDeps.length > 0) {
    pass(`${scaffoldPlanPath} planned package entries: ${targets.packageDeps.length}`);
  } else {
    fail(`${scaffoldPlanPath} must declare planned dependency package changes`);
  }

  if (targets.tauriScripts.length > 0) {
    pass(`${scaffoldPlanPath} planned Tauri scripts: ${targets.tauriScripts.map((script) => script.name).join(', ')}`);
  } else {
    fail(`${scaffoldPlanPath} must declare planned Tauri package scripts`);
  }

  if (targets.scaffoldFiles.length > 0) {
    pass(`${scaffoldPlanPath} planned scaffold files: ${targets.scaffoldFiles.length}`);
  } else {
    fail(`${scaffoldPlanPath} must declare planned scaffold files`);
  }

  for (const command of approvalCommandTargets(targets)) {
    if (command.command) {
      pass(`${scaffoldPlanPath} ${command.field}: ${command.command}`);
    } else {
      fail(`${scaffoldPlanPath} must declare ${command.field}`);
    }

    const scriptName = getNpmRunScriptName(command.command);
    if (scriptName) {
      pass(`${scaffoldPlanPath} ${command.field} npm script: ${scriptName}`);
    } else {
      fail(`${scaffoldPlanPath} ${command.field} must be an npm run command`);
    }
  }

  for (const path of targets.scaffoldFiles) {
    if (isSafeRelativeSlashPath(path)) {
      pass(`${scaffoldPlanPath} scaffold path is safe: ${path}`);
    } else {
      fail(`${scaffoldPlanPath} scaffold path must be a safe relative slash path: ${path}`);
    }
  }

  for (const check of targets.tokenChecks) {
    if (check.tokens.length > 0) {
      pass(`${scaffoldPlanPath} required tokens for ${check.file}: ${check.tokens.length}`);
    } else {
      fail(`${scaffoldPlanPath} scaffold file must declare requiredTokens: ${check.file}`);
    }
  }
}

function approvalCommandTargets(targets) {
  return [
    {
      field: 'approvalPacketCommand',
      label: 'approval packet',
      command: targets.approvalPacketCommand,
    },
    {
      field: 'approvalDecisionCommand',
      label: 'approval decision',
      command: targets.approvalDecisionCommand,
    },
    {
      field: 'approvalDecisionJsonCommand',
      label: 'approval decision JSON',
      command: targets.approvalDecisionJsonCommand,
    },
    {
      field: 'approvalGateCommand',
      label: 'approval gate',
      command: targets.approvalGateCommand,
    },
  ];
}

function isSafeRelativeSlashPath(path) {
  if (path.length === 0 || path.startsWith('/') || path.includes('\\')) {
    return false;
  }

  return path.split('/').every((part) => part.length > 0 && part !== '.' && part !== '..');
}

function checkScaffoldRustCommands() {
  const file = 'src-tauri/src/lib.rs';
  if (!fileExists(file)) {
    return;
  }

  const text = readText(file);
  checkPattern(
    text,
    /(?:pub\s+)?(?:async\s+)?fn\s+topos_read_text_file\s*\(\s*path\s*:\s*String\s*\)\s*->\s*Result\s*</s,
    'src-tauri/src/lib.rs read command accepts { path } as path: String',
    'src-tauri/src/lib.rs read command must accept { path } as path: String and return Result',
  );
  checkPattern(
    text,
    /(?:pub\s+)?(?:async\s+)?fn\s+topos_write_text_file\s*\(\s*path\s*:\s*String\s*,\s*contents\s*:\s*String\s*\)\s*->\s*Result\s*</s,
    'src-tauri/src/lib.rs write command accepts { path, contents } as Strings',
    'src-tauri/src/lib.rs write command must accept { path, contents } as Strings and return Result',
  );
  checkPattern(
    text,
    /(?:pub\s+)?(?:async\s+)?fn\s+tessera_read_text_file\s*\(\s*path\s*:\s*String\s*\)\s*->\s*Result\s*</s,
    'src-tauri/src/lib.rs legacy read command alias accepts { path } as path: String',
    'src-tauri/src/lib.rs legacy read command alias must accept { path } as path: String and return Result',
  );
  checkPattern(
    text,
    /(?:pub\s+)?(?:async\s+)?fn\s+tessera_write_text_file\s*\(\s*path\s*:\s*String\s*,\s*contents\s*:\s*String\s*\)\s*->\s*Result\s*</s,
    'src-tauri/src/lib.rs legacy write command alias accepts { path, contents } as Strings',
    'src-tauri/src/lib.rs legacy write command alias must accept { path, contents } as Strings and return Result',
  );
  checkPattern(
    text,
    /tauri::generate_handler!\s*\[[^\]]*\btopos_read_text_file\b[^\]]*\btopos_write_text_file\b[^\]]*\btessera_read_text_file\b[^\]]*\btessera_write_text_file\b[^\]]*\]/s,
    'src-tauri/src/lib.rs registers Topos commands and legacy aliases in one handler',
    'src-tauri/src/lib.rs must register Topos commands and legacy aliases in one tauri::generate_handler![...]',
  );
}

function checkScaffoldFrontendEntry() {
  const file = 'src/main.tauri.tsx';
  if (!fileExists(file)) {
    return;
  }

  const text = readText(file);
  checkPattern(
    text,
    /bootstrapToposTauriApp\s*\(\s*\{[\s\S]*deps\s*:/,
    'src/main.tauri.tsx passes deps into bootstrapToposTauriApp',
    'src/main.tauri.tsx must pass deps into bootstrapToposTauriApp',
  );
  checkPattern(
    text,
    /commands\s*:\s*\{[\s\S]*\binvoke\b[\s\S]*\}/,
    'src/main.tauri.tsx provides the invoke adapter through deps.commands',
    'src/main.tauri.tsx must provide invoke through deps.commands',
  );
  checkPattern(
    text,
    /dialogs\s*:\s*\{[\s\S]*\bopen\b[\s\S]*\bsave\b[\s\S]*\}/,
    'src/main.tauri.tsx provides open/save through deps.dialogs',
    'src/main.tauri.tsx must provide open/save through deps.dialogs',
  );
}

function checkViteRuntimeEntry() {
  const indexFile = 'index.html';
  const webEntryFile = 'src/main.tsx';
  const tauriEntryFile = 'src/main.tauri.tsx';

  if (!fileExists(indexFile)) {
    fail(`${indexFile} missing; Tauri dev cannot resolve the Vite entry`);
    return;
  }

  const indexText = readText(indexFile);
  if (indexText.includes('/src/main.tauri.tsx')) {
    pass('index.html loads src/main.tauri.tsx directly for Tauri');
    return;
  }

  if (!indexText.includes('/src/main.tsx')) {
    fail('index.html must load /src/main.tsx or /src/main.tauri.tsx so Tauri can install the native bridge');
    return;
  }
  pass('index.html loads src/main.tsx');

  if (!fileExists(webEntryFile)) {
    fail(`${webEntryFile} missing; index.html cannot mount Topos`);
    return;
  }

  const webEntryText = readText(webEntryFile);
  checkPattern(
    webEntryText,
    /\bisTauri\s*\(\s*\)/,
    'src/main.tsx uses @tauri-apps/api/core isTauri runtime guard',
    'src/main.tsx must use @tauri-apps/api/core isTauri runtime guard before mounting',
  );
  checkPattern(
    webEntryText,
    /bootstrapToposTauriApp/,
    'src/main.tsx can bootstrap the Tauri native bridge',
    'src/main.tsx must bootstrapToposTauriApp when index.html loads the web entry in Tauri',
  );
  checkPattern(
    webEntryText,
    /@tauri-apps\/api\/core/,
    'src/main.tsx loads the Tauri core adapter',
    'src/main.tsx must load @tauri-apps/api/core for the Tauri runtime',
  );
  checkPattern(
    webEntryText,
    /@tauri-apps\/plugin-dialog/,
    'src/main.tsx loads the Tauri dialog adapter',
    'src/main.tsx must load @tauri-apps/plugin-dialog for native Open/Save dialogs',
  );
  checkPattern(
    webEntryText,
    /commands\s*:\s*\{[\s\S]*\binvoke\b[\s\S]*\}/,
    'src/main.tsx provides invoke through deps.commands',
    'src/main.tsx must provide invoke through deps.commands for the Tauri runtime',
  );
  checkPattern(
    webEntryText,
    /dialogs\s*:\s*\{[\s\S]*\bopen\b[\s\S]*\bsave\b[\s\S]*\}/,
    'src/main.tsx provides open/save through deps.dialogs',
    'src/main.tsx must provide open/save through deps.dialogs for native file dialogs',
  );

  if (fileExists(tauriEntryFile)) {
    pass(`${tauriEntryFile} remains available as an explicit Tauri entry`);
  }
}

function checkPattern(text, pattern, passMessage, failMessage) {
  if (pattern.test(text)) {
    pass(passMessage);
  } else {
    fail(failMessage);
  }
}

function printResults() {
  console.log('Topos Tauri readiness');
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

function runPromotionGates() {
  for (const [command, args] of activePromotionGateCommands()) {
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

function activePromotionGateCommands() {
  const hasScaffold = dirExists(scaffoldDir);
  return promotionGateCommands
    .filter(([, , options]) => !options?.requiresScaffold || hasScaffold)
    .map(([command, args]) => [command, args]);
}

if (shouldListGate) {
  console.log(JSON.stringify(activePromotionGateCommands().map(([command, args]) => ({ command, args })), null, 2));
  process.exit(0);
}

const packageJson = readJson(packageJsonPath);
const scaffoldPlan = readJson(scaffoldPlanPath);
const scaffoldPlanTargets = collectScaffoldPlanTargets(scaffoldPlan);
plannedPackageDeps = scaffoldPlanTargets.packageDeps;
plannedTauriScripts = scaffoldPlanTargets.tauriScripts;
plannedScaffoldFiles = scaffoldPlanTargets.scaffoldFiles;
plannedScaffoldTokenChecks = scaffoldPlanTargets.tokenChecks;
approvalCommands = approvalCommandTargets(scaffoldPlanTargets);
if (skipEnvironment) {
  pass('environment checks skipped');
} else {
  checkEnvironment();
}
checkRequiredFiles(requiredFrontendFiles, 'frontend contract file');
checkScaffoldPlanTargets(scaffoldPlan, scaffoldPlanTargets);
checkTokens(frontendTokenChecks);
checkPackage(packageJson);
checkPackageLock(packageJson);
checkScaffoldConfig();
checkApplyReadinessSurface(scaffoldPlan);
printResults();

if (failures.length > 0) {
  process.exit(1);
}

if (withWebGates) {
  runPromotionGates();
}
