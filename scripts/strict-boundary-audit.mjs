#!/usr/bin/env node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';

const roots = argValues('--root');
const files = argValues('--file');
const defaultRoots = ['src/model', 'src/commands', 'src/camera', 'src/interaction', 'src/geometry'];
const targets = files.length > 0 ? files : collectTypeScriptFiles(roots.length > 0 ? roots : defaultRoots);

const pureInteractionHelpers = new Set([
  'clipboardPastePlan.ts',
  'clipboardWritePlan.ts',
  'doubleClickIntent.ts',
  'keyboardIntent.ts',
  'keyboardPlan.ts',
  'marqueeSelection.ts',
  'objectBounds.ts',
  'objectClipboard.ts',
  'objectDragStart.ts',
  'objectPointerIntent.ts',
  'panCamera.ts',
  'pasteAnchor.ts',
  'pointerCommit.ts',
  'pointerStartPlan.ts',
  'pointerThresholds.ts',
  'selection.ts',
  'viewportFrame.ts',
  'wheelBurstCommit.ts',
  'wheelCamera.ts',
]);

const pureInteractionForbiddenPatterns = [
  { pattern: /dispatcher\./g, message: 'pure interaction helper must not call the command dispatcher' },
  { pattern: /\bflushSync\s*\(/g, message: 'pure interaction helper must not force React commits' },
  { pattern: /\bset[A-Z][A-Za-z0-9_]*\s*\(/g, message: 'pure interaction helper must not call React state setters' },
  { pattern: /\b(window|document)\b/g, message: 'pure interaction helper must stay DOM-global-free' },
  { pattern: /\bquerySelector(All)?\s*\(/g, message: 'pure interaction helper must not query DOM' },
  { pattern: /\bgetBoundingClientRect\s*\(/g, message: 'pure interaction helper must not read layout' },
  { pattern: /\baddEventListener\s*\(/g, message: 'pure interaction helper must not install DOM listeners' },
  { pattern: /\bremoveEventListener\s*\(/g, message: 'pure interaction helper must not remove DOM listeners' },
];

const failures = [];

for (const file of targets) {
  const source = readFileSync(file, 'utf8');
  for (const violation of scanFile(file, source)) failures.push(violation);
}

if (failures.length > 0) {
  console.error('Strict boundary audit failed');
  for (const failure of failures) console.error(`fail ${failure}`);
  process.exit(1);
}

console.log('Strict boundary audit passed');
for (const file of targets) console.log(`ok ${file}`);

function collectTypeScriptFiles(paths) {
  const out = [];
  for (const path of paths) collect(path, out);
  return out.sort();
}

function collect(path, out) {
  const stat = statSync(path);
  if (stat.isDirectory()) {
    for (const entry of readdirSync(path)) collect(join(path, entry), out);
    return;
  }
  if (path.endsWith('.ts') || path.endsWith('.tsx')) out.push(path);
}

function scanFile(file, source) {
  const violations = [];

  scanSuppressionDirectives(file, source, violations);
  scanAnyTokens(file, source, violations);
  scanInteractionRenderImports(file, source, violations);
  scanPureInteractionHelper(file, source, violations);

  return violations;
}

function scanSuppressionDirectives(file, source, violations) {
  const directivePattern = /@ts-(ignore|expect-error|nocheck)\b/g;
  for (const match of source.matchAll(directivePattern)) {
    violations.push(`${file}:${lineFor(source, match.index ?? 0)} TypeScript suppression directive is not allowed: ${match[0]}`);
  }
}

function scanAnyTokens(file, source, violations) {
  let state = 'code';
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    const next = source[i + 1];

    if (state === 'code') {
      if (ch === '/' && next === '/') {
        state = 'lineComment';
        i += 1;
        continue;
      }
      if (ch === '/' && next === '*') {
        state = 'blockComment';
        i += 1;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') {
        state = ch;
        continue;
      }
      if (startsWord(source, i, 'any')) {
        violations.push(`${file}:${lineFor(source, i)} explicit any is not allowed`);
        i += 'any'.length - 1;
      }
      continue;
    }

    if (state === 'lineComment') {
      if (ch === '\n') state = 'code';
      continue;
    }

    if (state === 'blockComment') {
      if (ch === '*' && next === '/') {
        state = 'code';
        i += 1;
      }
      continue;
    }

    if (state === '"' || state === "'") {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === state) state = 'code';
      continue;
    }

    if (state === '`') {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === '`') state = 'code';
    }
  }
}

function scanInteractionRenderImports(file, source, violations) {
  if (!isInteractionSource(file)) return;
  const pattern = /(?:\bfrom\s+|import\s*\(\s*)['"]\.\.\/render(?:\/[^'"]*)?['"]/g;
  for (const match of source.matchAll(pattern)) {
    violations.push(
      `${file}:${lineFor(source, match.index ?? 0)} interaction code must not import render modules: ${renderImportPath(match[0])}`,
    );
  }
}

function scanPureInteractionHelper(file, source, violations) {
  if (!isPureInteractionHelper(file)) return;
  for (const rule of pureInteractionForbiddenPatterns) {
    for (const match of source.matchAll(rule.pattern)) {
      violations.push(`${file}:${lineFor(source, match.index ?? 0)} ${rule.message}: ${match[0]}`);
    }
  }
}

function isPureInteractionHelper(file) {
  if (!isInteractionSource(file)) return false;
  const normalized = file.replaceAll('\\', '/');
  const name = normalized.slice(normalized.lastIndexOf('/') + 1);
  return pureInteractionHelpers.has(name);
}

function renderImportPath(matchText) {
  const importPath = matchText.match(/['"]([^'"]+)['"]/)?.[1];
  return importPath ?? '../render';
}

function isInteractionSource(file) {
  const normalized = file.replaceAll('\\', '/');
  return normalized.includes('/src/interaction/') || normalized.startsWith('src/interaction/');
}

function startsWord(source, index, word) {
  if (source.slice(index, index + word.length) !== word) return false;
  return !isIdent(source[index - 1]) && !isIdent(source[index + word.length]);
}

function isIdent(ch) {
  return typeof ch === 'string' && /[A-Za-z0-9_$]/.test(ch);
}

function lineFor(source, index) {
  return source.slice(0, index).split('\n').length;
}

function argValues(name) {
  const values = [];
  for (let i = 0; i < process.argv.length; i += 1) {
    if (process.argv[i] === name && process.argv[i + 1]) values.push(process.argv[i + 1]);
  }
  return values;
}
