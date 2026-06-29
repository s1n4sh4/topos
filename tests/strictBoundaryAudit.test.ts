import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';

const auditScript = resolve(process.cwd(), 'scripts/strict-boundary-audit.mjs');

function runAudit(source: string, relativePath = 'sample.ts') {
  const root = join(tmpdir(), `tessera-strict-boundary-${process.pid}-${Math.random().toString(36).slice(2)}`);
  rmSync(root, { recursive: true, force: true });
  const file = join(root, relativePath);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, source);

  return spawnSync(process.execPath, [auditScript, '--file', file], {
    cwd: process.cwd(),
    encoding: 'utf8',
  });
}

test('strict boundary audit accepts typed source without explicit any', () => {
  const result = runAudit(`
export interface Item { id: string }
export function read(item: Item): string {
  return item.id;
}
`);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok(result.stdout.includes('Strict boundary audit passed'));
});

test('strict boundary audit rejects explicit any in code', () => {
  const result = runAudit(`
export function unsafe(value: any): any {
  return value;
}
`);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('explicit any is not allowed'));
});

test('strict boundary audit ignores any inside comments and strings', () => {
  const result = runAudit(`
// no any in code; this comment may mention any
const message = "any in a string is documentation, not a type";
export const value: unknown = message;
`);

  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test('strict boundary audit rejects TypeScript suppression directives', () => {
  const result = runAudit(`
// @ts-ignore
export const value: unknown = 1;
`);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('TypeScript suppression directive is not allowed'));
});

test('strict boundary audit rejects interaction imports from render modules', () => {
  const result = runAudit(
    `
import { objBBox } from '../render/render';

export function readBox(): unknown {
  return objBBox;
}
`,
    'src/interaction/sample.ts',
  );
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('interaction code must not import render modules: ../render/render'));
});

test('strict boundary audit rejects interaction imports from render helpers', () => {
  const result = runAudit(
    `
import { getMeasuredSize } from '../render/measure';

export function readMeasure(): unknown {
  return getMeasuredSize;
}
`,
    'src/interaction/sample.ts',
  );
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('interaction code must not import render modules: ../render/measure'));
});

test('strict boundary audit accepts pure interaction helpers that only return plans', () => {
  const result = runAudit(
    `
export function keyboardPlan(selectionSize: number): { kind: 'none' | 'deleteSelection' } {
  return selectionSize > 0 ? { kind: 'deleteSelection' } : { kind: 'none' };
}
`,
    'src/interaction/keyboardPlan.ts',
  );

  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test('strict boundary audit rejects dispatcher calls inside pure interaction helpers', () => {
  const result = runAudit(
    `
export function bad(dispatcher: { undo(): void }): void {
  dispatcher.undo();
}
`,
    'src/interaction/keyboardPlan.ts',
  );
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('pure interaction helper must not call the command dispatcher'));
});

test('strict boundary audit rejects DOM globals inside pure interaction helpers', () => {
  const result = runAudit(
    `
export function bad(): Element | null {
  return document.querySelector('[data-id]');
}
`,
    'src/interaction/pointerStartPlan.ts',
  );
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('pure interaction helper must stay DOM-global-free'));
  assert.ok(output.includes('pure interaction helper must not query DOM'));
});

test('strict boundary audit rejects React state setters inside pure interaction helpers', () => {
  const result = runAudit(
    `
export function bad(setCamera: (value: unknown) => void): void {
  setCamera({});
}
`,
    'src/interaction/wheelCamera.ts',
  );
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('pure interaction helper must not call React state setters'));
});
