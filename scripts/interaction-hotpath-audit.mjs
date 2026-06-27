#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import process from 'node:process';

const file = argValue('--file') ?? 'src/interaction/useInteraction.ts';
const source = readFileSync(file, 'utf8');

const checks = [
  {
    name: 'onPointerMove',
    start: 'const onPointerMove = useCallback(',
    end: 'const onPointerUp = useCallback(',
    required: [
      "mode.kind === 'pan'",
      "mode.kind === 'marquee'",
      "mode.kind === 'drag'",
      "mode.kind === 'lineEndpoint'",
      'applyCameraToDom',
      'applyLineGeometry',
      'style.transform',
    ],
    forbidden: [
      { pattern: /dispatcher\./g, message: 'must not call the command dispatcher' },
      { pattern: /\bflushSync\s*\(/g, message: 'must not force React commits' },
      { pattern: /\bset[A-Z][A-Za-z0-9_]*\s*\(/g, message: 'must not call React state setters' },
      { pattern: /\bcommit(Camera|Selection)\s*\(/g, message: 'must not commit React state' },
      { pattern: /\b(beginEdit|endEdit|handleExit)\s*\(/g, message: 'must not transition editor React state' },
      { pattern: /\bquerySelector(All)?\s*\(/g, message: 'must not query DOM per pointermove' },
    ],
  },
];

const failures = [];

for (const check of checks) {
  const region = extractRegion(check.start, check.end);

  for (const token of check.required) {
    if (!region.text.includes(token)) {
      failures.push(`${check.name} is missing required hot-path token: ${token}`);
    }
  }

  for (const forbidden of check.forbidden) {
    for (const match of region.text.matchAll(forbidden.pattern)) {
      failures.push(`${check.name}:${lineFor(region.offset + (match.index ?? 0))} ${forbidden.message}: ${match[0]}`);
    }
  }
}

if (failures.length > 0) {
  console.error('Interaction hot-path audit failed');
  for (const failure of failures) console.error(`fail ${failure}`);
  process.exit(1);
}

console.log('Interaction hot-path audit passed');
for (const check of checks) console.log(`ok ${check.name}`);

function extractRegion(startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  if (start === -1) {
    failures.push(`Missing marker: ${startMarker}`);
    return { text: '', offset: 0 };
  }

  const end = source.indexOf(endMarker, start + startMarker.length);
  if (end === -1) {
    failures.push(`Missing marker after ${startMarker}: ${endMarker}`);
    return { text: source.slice(start), offset: start };
  }

  return { text: source.slice(start, end), offset: start };
}

function lineFor(index) {
  return source.slice(0, index).split('\n').length;
}

function argValue(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return null;
  return process.argv[index + 1] ?? null;
}
