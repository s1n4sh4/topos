#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import process from 'node:process';

const appFile = argValue('--app-file') ?? argValue('--file') ?? 'src/ui/App.tsx';
const renderFile = argValue('--render-file') ?? 'src/render/render.tsx';
const appSource = readFileSync(appFile, 'utf8');
const renderSource = readFileSync(renderFile, 'utf8');
const failures = [];
const passes = [];

checkPattern(appSource, /import\s*\{[^}]*\buseMemo\b[^}]*\}\s*from ['"]react['"]/s, 'App imports useMemo');
checkContains(appSource, 'const renderedObjects = useMemo(', 'App memoizes rendered objects');
checkContains(appSource, '() => renderObjects(snapshot, selection, editingId)', 'memoized renderObjects uses current render inputs');
checkContains(appSource, '[snapshot, selection, editingId]', 'rendered object memo has exact scene/selection/edit deps');
checkContains(appSource, '{renderedObjects}', 'world renders the memoized object tree');
checkNotContains(appSource, '{renderObjects(snapshot, selection, editingId)}', 'world must not call renderObjects inline');

checkPattern(renderSource, /import\s*\{[^}]*\bmemo\b[^}]*\}\s*from ['"]react['"]/s, 'render layer imports memo');
checkPattern(
  renderSource,
  /<ObjectView\s+key=\{obj\.id\}\s+obj=\{obj\}\s+selected=\{selection\.has\(id\)\}\s*\/>/s,
  'renderObjects uses memoized ObjectView',
);
checkContains(renderSource, 'const ObjectView = memo(function ObjectView', 'ObjectView is memoized');
checkNotContains(renderSource, 'return renderObject(obj, selection.has(id));', 'renderObjects must not call renderObject inline');

if (failures.length > 0) {
  console.error('Render performance audit failed');
  for (const failure of failures) console.error(`fail ${failure}`);
  process.exit(1);
}

console.log('Render performance audit passed');
for (const pass of passes) console.log(`ok ${pass}`);

function checkContains(source, token, message) {
  if (source.includes(token)) {
    passes.push(message);
  } else {
    failures.push(message);
  }
}

function checkPattern(source, pattern, message) {
  if (pattern.test(source)) {
    passes.push(message);
  } else {
    failures.push(message);
  }
}

function checkNotContains(source, token, message) {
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
