import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';

const auditScript = resolve(process.cwd(), 'scripts/render-performance-audit.mjs');

function runAudit(appSource: string, renderSource = validRenderSource) {
  const root = join(tmpdir(), `tessera-render-performance-${process.pid}-${Math.random().toString(36).slice(2)}`);
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });
  const appFile = join(root, 'App.tsx');
  const renderFile = join(root, 'render.tsx');
  writeFileSync(appFile, appSource);
  writeFileSync(renderFile, renderSource);

  return spawnSync(process.execPath, [auditScript, '--app-file', appFile, '--render-file', renderFile], {
    cwd: process.cwd(),
    encoding: 'utf8',
  });
}

const validAppSource = `
import { useEffect, useMemo, useState } from 'react';

export function App() {
  const renderedObjects = useMemo(
    () => renderObjects(snapshot, selection, editingId),
    [snapshot, selection, editingId],
  );

  return <div className="world">{renderedObjects}</div>;
}
`;

const validRenderSource = `
import { memo, type ReactElement } from 'react';

export function renderObjects(snapshot, selection, editingId): ReactElement {
  return (
    <>
      {snapshot.z.map((id) => {
        const obj = snapshot.objects.get(id);
        if (!obj) return null;
        if (id === editingId) return null;
        return <ObjectView key={obj.id} obj={obj} selected={selection.has(id)} />;
      })}
    </>
  );
}

const ObjectView = memo(function ObjectView({ obj, selected }: { obj: Obj; selected: boolean }): ReactElement {
  return <div data-id={obj.id}>{selected ? 'selected' : ''}</div>;
});
`;

test('render performance audit accepts memoized object rendering', () => {
  const result = runAudit(validAppSource);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok(result.stdout.includes('Render performance audit passed'));
});

test('render performance audit rejects inline object rendering', () => {
  const result = runAudit(`
import { useEffect, useState } from 'react';

export function App() {
  return <div className="world">{renderObjects(snapshot, selection, editingId)}</div>;
}
`);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('App imports useMemo'));
  assert.ok(output.includes('world must not call renderObjects inline'));
});

test('render performance audit rejects non-memoized object views', () => {
  const result = runAudit(
    validAppSource,
    `
import { type ReactElement } from 'react';

export function renderObjects(snapshot, selection, editingId): ReactElement {
  return (
    <>
      {snapshot.z.map((id) => {
        const obj = snapshot.objects.get(id);
        if (!obj) return null;
        if (id === editingId) return null;
        return renderObject(obj, selection.has(id));
      })}
    </>
  );
}

function renderObject(obj: Obj, selected: boolean): ReactElement {
  return <div data-id={obj.id}>{selected ? 'selected' : ''}</div>;
}
`,
  );
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('render layer imports memo'));
  assert.ok(output.includes('renderObjects must not call renderObject inline'));
});
