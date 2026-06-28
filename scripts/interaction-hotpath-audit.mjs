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
  {
    name: 'wheel',
    start: '// --- Wheel: plain scroll pans, ctrl/cmd+scroll zooms at the cursor --------',
    end: '// --- Keyboard: space (pan), undo/redo, delete ---------------------------',
    required: [
      "addEventListener('wheel', native, { passive: false })",
      "removeEventListener('wheel', native)",
      'e.preventDefault()',
      'zoomAtCursor',
      'clampZoom',
      'cameraRef.current = next',
      'applyCameraToDom',
      'setTimeout(() =>',
      'commitCamera(cameraRef.current)',
    ],
    forbidden: [
      { pattern: /dispatcher\./g, message: 'must not call the command dispatcher' },
      { pattern: /\bflushSync\s*\(/g, message: 'must not force React commits' },
      { pattern: /\bset(Camera|Selection|SpaceHeld|EditingId|EditingIsNew)\s*\(/g, message: 'must not call React state setters' },
      { pattern: /\b(beginEdit|endEdit|handleExit)\s*\(/g, message: 'must not transition editor React state' },
      { pattern: /\bquerySelector(All)?\s*\(/g, message: 'must not query DOM per wheel event' },
    ],
    scopedCommit: {
      pattern: /\bcommitCamera\s*\(/g,
      start: 'setTimeout(() => {',
      end: '}, WHEEL_COMMIT_DELAY);',
      message: 'must commit React state only inside the wheel burst timeout',
    },
  },
  {
    name: 'collectEls',
    start: 'function collectEls(ids: Id[]): TransformableElement[] {',
    end: 'function collectAdornmentEls(',
    required: [
      'if (ids.length === 1)',
      'const wanted = new Set(ids)',
      "world.querySelectorAll('[data-id]')",
      "world.querySelectorAll('[data-adornment-for]')",
      'collectAdornmentEls(world, escaped, els)',
      'add(id, el)',
      'byId.get(id)',
    ],
    forbidden: [
      {
        pattern: /for\s*\(\s*const\s+id\s+of\s+ids\s*\)\s*\{[\s\S]*?\bworld\.querySelector\s*\(/g,
        message: 'must not query DOM once per selected id',
      },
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

  if (check.scopedCommit) {
    const scopeStart = region.text.indexOf(check.scopedCommit.start);
    const scopeEnd = scopeStart === -1
      ? -1
      : region.text.indexOf(check.scopedCommit.end, scopeStart + check.scopedCommit.start.length);
    if (scopeStart === -1 || scopeEnd === -1) {
      failures.push(`${check.name} is missing wheel burst timeout boundary`);
    }

    const commits = [...region.text.matchAll(check.scopedCommit.pattern)];
    if (commits.length !== 1) {
      failures.push(`${check.name} must call commitCamera exactly once in the wheel region`);
    }
    for (const match of commits) {
      const index = match.index ?? 0;
      if (scopeStart === -1 || scopeEnd === -1 || index < scopeStart || index > scopeEnd) {
        failures.push(`${check.name}:${lineFor(region.offset + index)} ${check.scopedCommit.message}: ${match[0]}`);
      }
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
