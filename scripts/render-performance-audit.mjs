#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import process from 'node:process';

const file = argValue('--file') ?? 'src/ui/App.tsx';
const source = readFileSync(file, 'utf8');
const failures = [];
const passes = [];

checkPattern(/import\s*\{[^}]*\buseMemo\b[^}]*\}\s*from ['"]react['"]/s, 'App imports useMemo');
checkContains('const renderedObjects = useMemo(', 'App memoizes rendered objects');
checkContains('() => renderObjects(snapshot, selection, editingId)', 'memoized renderObjects uses current render inputs');
checkContains('[snapshot, selection, editingId]', 'rendered object memo has exact scene/selection/edit deps');
checkContains('{renderedObjects}', 'world renders the memoized object tree');
checkNotContains('{renderObjects(snapshot, selection, editingId)}', 'world must not call renderObjects inline');

if (failures.length > 0) {
  console.error('Render performance audit failed');
  for (const failure of failures) console.error(`fail ${failure}`);
  process.exit(1);
}

console.log('Render performance audit passed');
for (const pass of passes) console.log(`ok ${pass}`);

function checkContains(token, message) {
  if (source.includes(token)) {
    passes.push(message);
  } else {
    failures.push(message);
  }
}

function checkPattern(pattern, message) {
  if (pattern.test(source)) {
    passes.push(message);
  } else {
    failures.push(message);
  }
}

function checkNotContains(token, message) {
  if (source.includes(token)) {
    failures.push(message);
  } else {
    passes.push(message);
  }
}

function argValue(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return null;
  return process.argv[index + 1] ?? null;
}
