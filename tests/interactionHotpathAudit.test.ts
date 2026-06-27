import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';

const auditScript = resolve(process.cwd(), 'scripts/interaction-hotpath-audit.mjs');

function runAudit(source: string) {
  const root = join(tmpdir(), `tessera-hotpath-audit-${process.pid}-${Math.random().toString(36).slice(2)}`);
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });
  const file = join(root, 'useInteraction.ts');
  writeFileSync(file, source);

  return spawnSync(process.execPath, [auditScript, '--file', file], {
    cwd: process.cwd(),
    encoding: 'utf8',
  });
}

function sourceForPointerMove(body: string): string {
  return `
const onPointerMove = useCallback(
  (e: React.PointerEvent<HTMLDivElement>) => {
    ${body}
  },
  [],
);

const onPointerUp = useCallback(() => {}, []);
`;
}

const validHotPath = `
const mode = modeRef.current;
if (mode.kind === 'pan') {
  applyCameraToDom(worldRef.current, cameraRef.current);
  return;
}
if (mode.kind === 'marquee') {
  marqueeRef.current.style.width = '1px';
  return;
}
if (mode.kind === 'drag') {
  for (const el of mode.els) el.style.transform = 'translate(1px, 1px)';
  return;
}
if (mode.kind === 'lineEndpoint') {
  applyLineGeometry(mode.el, mode.lineEls, mode.start);
  return;
}
`;

test('interaction hot-path audit accepts a pointermove that only mutates refs and DOM', () => {
  const result = runAudit(sourceForPointerMove(validHotPath));

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok(result.stdout.includes('Interaction hot-path audit passed'));
});

test('interaction hot-path audit rejects command dispatch inside pointermove', () => {
  const result = runAudit(sourceForPointerMove(`${validHotPath}\ndispatcher.dispatch({ kind: 'removeObjects', ids: [] });`));
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('must not call the command dispatcher'));
});

test('interaction hot-path audit rejects DOM queries inside pointermove', () => {
  const result = runAudit(sourceForPointerMove(`${validHotPath}\nworldRef.current.querySelectorAll('line');`));
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('must not query DOM per pointermove'));
});

test('interaction hot-path audit rejects missing required interaction modes', () => {
  const result = runAudit(sourceForPointerMove(validHotPath.replace("mode.kind === 'lineEndpoint'", "mode.kind === 'ignored'")));
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes("missing required hot-path token: mode.kind === 'lineEndpoint'"));
});
