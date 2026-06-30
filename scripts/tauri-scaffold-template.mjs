#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import process from 'node:process';

const templateRoot = getArgValue('--template-root') ?? 'templates/tauri-scaffold';
const planPath = getArgValue('--plan') ?? 'TAURI_SCAFFOLD_PLAN.json';
const shouldList = process.argv.includes('--list');
const failures = [];
const passes = [];

function getArgValue(flag) {
  const index = process.argv.indexOf(flag);
  if (index === -1) return null;
  return process.argv[index + 1] ?? null;
}

function pass(message) {
  passes.push(message);
}

function fail(message) {
  failures.push(message);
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

function formatError(error) {
  return error instanceof Error ? error.message : String(error);
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateTemplate(plan) {
  if (!plan) return [];

  if (!Array.isArray(plan.scaffoldFiles) || plan.scaffoldFiles.length === 0) {
    fail('TAURI_SCAFFOLD_PLAN.json must include scaffoldFiles');
    return [];
  }

  const rows = [];
  const plannedPaths = new Set();
  for (const file of plan.scaffoldFiles) {
    if (!isRecord(file) || typeof file.path !== 'string' || !Array.isArray(file.requiredTokens)) {
      fail('Each scaffold file plan entry must include path and requiredTokens');
      continue;
    }
    if (!isSafeRelativePath(file.path)) {
      fail(`unsafe Tauri scaffold template path: ${file.path}`);
      continue;
    }

    plannedPaths.add(file.path);
    const templatePath = join(templateRoot, file.path);
    rows.push({ path: file.path, templatePath });
    if (!fileExists(templatePath)) {
      fail(`Tauri scaffold template missing: ${templatePath}`);
      continue;
    }

    pass(`template file: ${templatePath}`);
    const text = readText(templatePath);
    for (const token of file.requiredTokens) {
      if (text.includes(token)) {
        pass(`${templatePath} contains ${token}`);
      } else {
        fail(`${templatePath} must contain ${token}`);
      }
    }
  }

  checkTemplateConfig();
  checkTemplateRustCommands();
  checkTemplateFrontendEntry();
  checkTemplateFileBoundary(plannedPaths);
  return rows;
}

function isSafeRelativePath(value) {
  if (typeof value !== 'string' || value.length === 0) return false;
  if (value.startsWith('/') || value.includes('\\')) return false;

  const parts = value.split('/');
  return parts.every((part) => part.length > 0 && part !== '.' && part !== '..');
}

function checkTemplateFileBoundary(plannedPaths) {
  if (!dirExists(templateRoot)) return;

  for (const templatePath of listFiles(templateRoot)) {
    const plannedPath = relative(templateRoot, templatePath).split(sep).join('/');
    if (plannedPaths.has(plannedPath)) {
      pass(`planned template file: ${plannedPath}`);
    } else {
      fail(`unplanned Tauri scaffold template file: ${templatePath}`);
    }
  }
}

function listFiles(root) {
  const out = [];
  for (const entry of readdirSync(root).sort()) {
    const path = join(root, entry);
    const stat = statSync(path);
    if (stat.isDirectory()) {
      out.push(...listFiles(path));
    } else if (stat.isFile()) {
      out.push(path);
    }
  }
  return out;
}

function checkTemplateConfig() {
  const path = join(templateRoot, 'src-tauri/tauri.conf.json');
  if (!fileExists(path)) return;

  const config = readJson(path);
  if (!config) return;

  checkEqual(config.productName, 'Topos', 'template tauri.conf.json productName');
  checkEqual(
    config.build?.beforeDevCommand,
    'npm run dev -- --host 127.0.0.1 --strictPort',
    'template tauri.conf.json build.beforeDevCommand',
  );
  checkEqual(config.build?.beforeBuildCommand, 'npm run build', 'template tauri.conf.json build.beforeBuildCommand');
  if (typeof config.build?.devUrl === 'string' && config.build.devUrl.includes('5173')) {
    pass('template tauri.conf.json build.devUrl targets the Vite dev server');
  } else {
    fail('template tauri.conf.json build.devUrl must target the Vite dev server');
  }
  checkEqual(config.build?.frontendDist, '../dist', 'template tauri.conf.json build.frontendDist');
}

function checkEqual(actual, expected, label) {
  if (actual === expected) {
    pass(`${label}: ${expected}`);
  } else {
    fail(`${label} must be ${expected}`);
  }
}

function checkTemplateRustCommands() {
  const path = join(templateRoot, 'src-tauri/src/lib.rs');
  if (!fileExists(path)) return;

  const text = readText(path);
  checkPattern(
    text,
    /(?:pub\s+)?(?:async\s+)?fn\s+topos_read_text_file\s*\(\s*path\s*:\s*String\s*\)\s*->\s*Result\s*</s,
    'template read command accepts { path } as path: String',
    'template read command must accept { path } as path: String and return Result',
  );
  checkPattern(
    text,
    /(?:pub\s+)?(?:async\s+)?fn\s+topos_write_text_file\s*\(\s*path\s*:\s*String\s*,\s*contents\s*:\s*String\s*\)\s*->\s*Result\s*</s,
    'template write command accepts { path, contents } as Strings',
    'template write command must accept { path, contents } as Strings and return Result',
  );
  checkPattern(
    text,
    /(?:pub\s+)?(?:async\s+)?fn\s+tessera_read_text_file\s*\(\s*path\s*:\s*String\s*\)\s*->\s*Result\s*</s,
    'template legacy read command alias accepts { path } as path: String',
    'template legacy read command alias must accept { path } as path: String and return Result',
  );
  checkPattern(
    text,
    /(?:pub\s+)?(?:async\s+)?fn\s+tessera_write_text_file\s*\(\s*path\s*:\s*String\s*,\s*contents\s*:\s*String\s*\)\s*->\s*Result\s*</s,
    'template legacy write command alias accepts { path, contents } as Strings',
    'template legacy write command alias must accept { path, contents } as Strings and return Result',
  );
  checkPattern(
    text,
    /tauri::generate_handler!\s*\[[^\]]*\btopos_read_text_file\b[^\]]*\btopos_write_text_file\b[^\]]*\btessera_read_text_file\b[^\]]*\btessera_write_text_file\b[^\]]*\]/s,
    'template registers Topos commands and legacy aliases in one handler',
    'template must register Topos commands and legacy aliases in one tauri::generate_handler![...]',
  );
}

function checkTemplateFrontendEntry() {
  const path = join(templateRoot, 'src/main.tauri.tsx');
  if (!fileExists(path)) return;

  const text = readText(path);
  checkPattern(
    text,
    /bootstrapToposTauriApp\s*\(\s*\{[\s\S]*deps\s*:/,
    'template frontend passes deps into bootstrapToposTauriApp',
    'template frontend must pass deps into bootstrapToposTauriApp',
  );
  checkPattern(
    text,
    /commands\s*:\s*\{[\s\S]*\binvoke\b[\s\S]*\}/,
    'template frontend provides invoke through deps.commands',
    'template frontend must provide invoke through deps.commands',
  );
  checkPattern(
    text,
    /dialogs\s*:\s*\{[\s\S]*\bopen\b[\s\S]*\bsave\b[\s\S]*\}/,
    'template frontend provides open/save through deps.dialogs',
    'template frontend must provide open/save through deps.dialogs',
  );
}

function checkPattern(text, pattern, passMessage, failMessage) {
  if (pattern.test(text)) {
    pass(passMessage);
  } else {
    fail(failMessage);
  }
}

function printResults() {
  console.log('Topos Tauri scaffold template');
  console.log(`template root: ${templateRoot}`);

  for (const message of passes) {
    console.log(`ok  ${message}`);
  }

  for (const message of failures) {
    console.error(`fail ${message}`);
  }
}

const plan = readJson(planPath);
const rows = validateTemplate(plan);

if (failures.length === 0 && shouldList) {
  console.log(JSON.stringify(rows, null, 2));
} else {
  printResults();
}

if (failures.length > 0) {
  process.exit(1);
}
