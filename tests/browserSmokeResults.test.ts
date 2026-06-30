import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';

const resultsScript = resolve(process.cwd(), 'scripts/browser-smoke-results.mjs');

interface RequiredScenario {
  id: string;
  assertions: string[];
  requiredEvidenceTokens?: string[];
}

function runResults(args: string[], cwd = process.cwd()) {
  return spawnSync(process.execPath, [resultsScript, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

function createFixture(name: string): string {
  const root = join(tmpdir(), `tessera-browser-smoke-results-${process.pid}-${name}`);
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });
  return root;
}

function writeText(root: string, path: string, text: string): void {
  const fullPath = join(root, path);
  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, text);
}

function writeManifest(root: string, scenarios: RequiredScenario[], displayName?: string): void {
  const sourceText = scenarios
    .flatMap((scenario) => scenario.requiredEvidenceTokens ?? [`evidence ${scenario.id}`])
    .join('\n');
  writeText(root, 'PHASE.md', sourceText);

  const manifest = {
    schemaVersion: 1,
    ...(displayName ? { displayName } : {}),
    runtime: {
      devServerUrl: 'http://127.0.0.1:5173/',
      resetState: 'clear IndexedDB',
    },
    suites: [
      {
        id: 'fixture-suite',
        phase: 'Phase 1',
        sourceDocument: 'PHASE.md',
        scenarios: scenarios.map((scenario) => ({
          id: scenario.id,
          title: scenario.id,
          assertions: scenario.assertions,
          requiredEvidenceTokens: scenario.requiredEvidenceTokens ?? [`evidence ${scenario.id}`],
        })),
      },
    ],
  };

  writeText(
    root,
    'BROWSER_SMOKE_MANIFEST.json',
    JSON.stringify(manifest, null, 2),
  );
}

function writeRawManifest(root: string, manifest: unknown): void {
  writeText(root, 'BROWSER_SMOKE_MANIFEST.json', JSON.stringify(manifest, null, 2));
}

function writeResult(
  root: string,
  results: Array<{
    id: string;
    status?: string;
    sourceDocument?: string;
    assertions?: string[];
    evidence?: string[];
  }>,
  runner: Partial<{ name: string; mode: string; devServerUrl: string; commit: string }> = {},
): void {
  writeText(
    root,
    'smoke-results.json',
    JSON.stringify(
      {
        schemaVersion: 1,
        runner: {
          name: 'fixture-runner',
          mode: 'manual',
          devServerUrl: 'http://127.0.0.1:5173/',
          commit: 'abcdef0',
          ...runner,
        },
        results: results.map((result) => ({
          sourceDocument: 'PHASE.md',
          ...result,
        })),
      },
      null,
      2,
    ),
  );
}

test('browser smoke results lists required scenarios from the real manifest', () => {
  const result = runResults(['--list-required']);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  const scenarios = JSON.parse(result.stdout) as RequiredScenario[];

  assert.deepEqual(
    scenarios.map((scenario) => scenario.id),
    [
      'phase1-marquee-multiselect-group-drag',
      'phase1-camera-zoom-anchor',
      'phase1-command-undo-granularity',
      'phase2-line-arrow-body-drag-endpoint-resize',
      'phase2-inline-math-static-render',
      'phase2-formula-double-click-edit',
      'phase2-object-clipboard',
      'phase2-text-floating-menu-removed',
      'phase2-text-edit-transparent-background',
      'phase2-paired-delimiter-input',
      'phase2-text-content-hit-target',
      'phase2-text-editor-live-preview-camera',
      'phase2-text-block-popout-split',
      'phase2-toolbar-menu-groups',
      'phase2-doc-canvas-workspace-entry',
      'phase3-resize-handle-admission',
      'tauri-web-fallback-save-open-disabled',
      'tauri-fake-native-open-save',
    ],
  );
});

test('browser smoke results prints a pending result template from the real manifest', () => {
  const result = runResults(['--print-template']);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  const template = JSON.parse(result.stdout) as {
    schemaVersion: number;
    runner: { name: string; mode: string; devServerUrl: string; commit: string };
    results: Array<{
      id: string;
      status: string;
      assertions: string[];
      requiredEvidenceTokens: string[];
      evidence: string[];
    }>;
  };

  assert.equal(template.schemaVersion, 1);
  assert.equal(template.runner.mode, 'manual');
  assert.equal(template.runner.devServerUrl, 'http://127.0.0.1:5173/');
  assert.equal(template.results.length, 18);
  assert.equal(template.results[0]?.id, 'phase1-marquee-multiselect-group-drag');
  assert.equal(template.results[0]?.status, 'pending');
  assert.ok(template.results[0]?.assertions.includes('marquee selects intersecting objects'));
  assert.ok(template.results[0]?.requiredEvidenceTokens.includes('marquee from screen'));
  const lineArrow = template.results.find((result) => result.id === 'phase2-line-arrow-body-drag-endpoint-resize');
  assert.ok(lineArrow);
  assert.ok(lineArrow.assertions.includes('line and arrow endpoint handles follow body-drag transforms'));
  assert.ok(lineArrow.requiredEvidenceTokens.includes('Adornment follow body drag'));
  assert.ok(
    lineArrow.requiredEvidenceTokens.includes(
      'handleTransforms=[translate(calc(-50% + 70px), calc(-50% + 35px)), translate(calc(-50% + 70px), calc(-50% + 35px))]',
    ),
  );
  const textMenu = template.results.find((result) => result.id === 'phase2-text-floating-menu-removed');
  assert.ok(textMenu);
  assert.ok(textMenu.assertions.includes('text edit mode does not render a per-object floating format menu'));
  assert.ok(textMenu.requiredEvidenceTokens.includes('committed text included `no floating menu`'));
  const transparentText = template.results.find((result) => result.id === 'phase2-text-edit-transparent-background');
  assert.ok(transparentText);
  assert.ok(transparentText.assertions.includes('text edit mode does not force an opaque block background'));
  assert.ok(transparentText.requiredEvidenceTokens.includes('focus border stayed visible'));
  const pairedDelimiters = template.results.find((result) => result.id === 'phase2-paired-delimiter-input');
  assert.ok(pairedDelimiters);
  assert.ok(pairedDelimiters.assertions.includes('asterisk input supports italic and bold source markers'));
  assert.ok(pairedDelimiters.requiredEvidenceTokens.includes('Selected text math wrapping'));
  assert.ok(pairedDelimiters.requiredEvidenceTokens.includes('left editable source as `$$x+1$$`'));
  const textHitTarget = template.results.find((result) => result.id === 'phase2-text-content-hit-target');
  assert.ok(textHitTarget);
  assert.ok(textHitTarget.assertions.includes('clicking visible text content selects the text object'));
  assert.ok(textHitTarget.requiredEvidenceTokens.includes('elementAtBlank was `viewport`'));
  assert.ok(textHitTarget.requiredEvidenceTokens.includes('dragDelta was `(60,30)`'));
  const livePreviewCamera = template.results.find((result) => result.id === 'phase2-text-editor-live-preview-camera');
  assert.ok(livePreviewCamera);
  assert.ok(livePreviewCamera.assertions.includes('single-line display math source typed with paired $$ markers live-renders through KaTeX'));
  assert.ok(livePreviewCamera.requiredEvidenceTokens.includes('visible text returned to `**first** `'));
  assert.ok(livePreviewCamera.requiredEvidenceTokens.includes('editor count still `1`'));
  const textSplit = template.results.find((result) => result.id === 'phase2-text-block-popout-split');
  assert.ok(textSplit);
  assert.ok(textSplit.assertions.includes('dragging the second split block does not move the first block'));
  assert.ok(textSplit.requiredEvidenceTokens.includes('Undo restored text count to `1`'));
  assert.ok(textSplit.requiredEvidenceTokens.includes('double-click opened exactly one TipTap editor'));
  const toolbarMenus = template.results.find((result) => result.id === 'phase2-toolbar-menu-groups');
  assert.ok(toolbarMenus);
  assert.ok(toolbarMenus.assertions.includes('View menu exposes reset zoom'));
  assert.ok(toolbarMenus.requiredEvidenceTokens.includes('menu groups: File, Edit, Insert, View'));
  assert.ok(toolbarMenus.requiredEvidenceTokens.includes('keyboard focus opened File menu'));
  const workspaceEntry = template.results.find((result) => result.id === 'phase2-doc-canvas-workspace-entry');
  assert.ok(workspaceEntry);
  assert.ok(workspaceEntry.assertions.includes('File menu exposes New Doc and New Canvas'));
  assert.ok(workspaceEntry.requiredEvidenceTokens.includes('startup entry exposed `Doc` and `Canvas`'));
  assert.ok(workspaceEntry.requiredEvidenceTokens.includes('new document undo stayed disabled'));
  const resizeHandles = template.results.find((result) => result.id === 'phase3-resize-handle-admission');
  assert.ok(resizeHandles);
  assert.ok(resizeHandles.assertions.includes('selected rect resize handles carry the shared adornment association'));
  assert.ok(resizeHandles.requiredEvidenceTokens.includes('data-drag-transform'));
  assert.ok(resizeHandles.requiredEvidenceTokens.includes('inlineWidth=260px'));
  const webFallback = template.results.find((result) => result.id === 'tauri-web-fallback-save-open-disabled');
  assert.ok(webFallback);
  assert.ok(webFallback.assertions.includes('web fallback has no native open picker and keeps Open disabled'));
  assert.ok(webFallback.requiredEvidenceTokens.includes('Open button disabled after save in web fallback: `true`'));
  const fakeNative = template.results.find((result) => result.id === 'tauri-fake-native-open-save');
  assert.ok(fakeNative);
  assert.ok(fakeNative.assertions.includes('saving an opened native document writes the existing path without another picker'));
  assert.ok(fakeNative.requiredEvidenceTokens.includes('Save As default name was `Untitled.topos`'));
  assert.ok(fakeNative.requiredEvidenceTokens.includes('Open cancel kept current document: `true`'));
  assert.deepEqual(template.results[0]?.evidence, [
    'TODO replace with observed browser evidence before setting status to passed',
  ]);
});

test('browser smoke results validates the committed observed result file', () => {
  const result = runResults(['--result', 'BROWSER_SMOKE_RESULTS.json']);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok(result.stdout.includes('result: BROWSER_SMOKE_RESULTS.json'));
  assert.ok(result.stdout.includes('source document matched: phase1-marquee-multiselect-group-drag'));
  assert.ok(result.stdout.includes('smoke passed: phase1-marquee-multiselect-group-drag'));
  assert.ok(result.stdout.includes('smoke passed: phase2-text-floating-menu-removed'));
  assert.ok(result.stdout.includes('smoke passed: phase2-text-edit-transparent-background'));
  assert.ok(result.stdout.includes('smoke passed: phase2-paired-delimiter-input'));
  assert.ok(result.stdout.includes('smoke passed: phase2-text-content-hit-target'));
  assert.ok(result.stdout.includes('smoke passed: phase2-text-editor-live-preview-camera'));
  assert.ok(result.stdout.includes('smoke passed: phase2-text-block-popout-split'));
  assert.ok(result.stdout.includes('smoke passed: phase2-toolbar-menu-groups'));
  assert.ok(result.stdout.includes('smoke passed: phase2-doc-canvas-workspace-entry'));
  assert.ok(result.stdout.includes('smoke passed: phase3-resize-handle-admission'));
  assert.ok(result.stdout.includes('smoke passed: tauri-web-fallback-save-open-disabled'));
  assert.ok(result.stdout.includes('smoke passed: tauri-fake-native-open-save'));
  assert.ok(result.stdout.includes('evidence tokens covered: tauri-web-fallback-save-open-disabled'));
  assert.ok(result.stdout.includes('source evidence tokens covered: tauri-web-fallback-save-open-disabled'));
  assert.ok(result.stdout.includes('evidence tokens covered: tauri-fake-native-open-save'));
  assert.ok(result.stdout.includes('source evidence tokens covered: tauri-fake-native-open-save'));
});

test('Tauri desktop smoke results lists and templates required desktop scenarios', () => {
  const listResult = runResults(['--manifest', 'TAURI_DESKTOP_SMOKE_MANIFEST.json', '--list-required']);
  assert.equal(listResult.status, 0, listResult.stderr || listResult.stdout);
  const scenarios = JSON.parse(listResult.stdout) as RequiredScenario[];

  assert.deepEqual(
    scenarios.map((scenario) => scenario.id),
    [
      'tauri-shell-launch-native-bridge',
      'tauri-save-as-clean-roundtrip',
      'tauri-open-validation-undo-cancel',
      'tauri-browser-smoke-regression',
      'tauri-app-bundle-gate',
    ],
  );

  const templateResult = runResults(['--manifest', 'TAURI_DESKTOP_SMOKE_MANIFEST.json', '--print-template']);
  assert.equal(templateResult.status, 0, templateResult.stderr || templateResult.stdout);
  const template = JSON.parse(templateResult.stdout) as {
    runner: { devServerUrl: string; mode: string };
    results: Array<{ id: string; status: string; assertions: string[]; requiredEvidenceTokens: string[] }>;
  };

  assert.equal(template.runner.devServerUrl, 'tauri://localhost launched by npm run tauri:dev');
  assert.equal(template.runner.mode, 'manual-tauri-desktop');
  assert.equal(template.results.length, 5);
  assert.equal(template.results[0]?.id, 'tauri-shell-launch-native-bridge');
  assert.equal(template.results[0]?.status, 'pending');
  assert.ok(template.results[0]?.requiredEvidenceTokens.includes('`npm run tauri:smoke:manifest` passes.'));
  assert.ok(template.results[0]?.requiredEvidenceTokens.includes('Tauri mode enables Open and Save As through the installed native bridge.'));
  assert.ok(template.results[0]?.requiredEvidenceTokens.includes('`npm run tauri:rust:test` passes once `src-tauri/` exists.'));
  assert.ok(template.results[0]?.assertions.includes('npm run tauri:rust:test'));
  assert.ok(
    template.results[0]?.assertions.includes(
      'desktop smoke result runner metadata matches TAURI_DESKTOP_SMOKE_MANIFEST.json, including manual-tauri-desktop mode and the tauri://localhost launched by npm run tauri:dev runtime target',
    ),
  );
  const openScenario = template.results.find((result) => result.id === 'tauri-open-validation-undo-cancel');
  assert.ok(openScenario);
  assert.ok(openScenario.requiredEvidenceTokens.includes('Open still accepts legacy `.tessera` files.'));
  const browserRegression = template.results.find((result) => result.id === 'tauri-browser-smoke-regression');
  assert.ok(browserRegression);
  assert.ok(
    browserRegression.requiredEvidenceTokens.includes(
      'Phase 3 interaction polish smoke still passes before desktop file work is promoted',
    ),
  );
  assert.ok(
    browserRegression.requiredEvidenceTokens.includes(
      'browser smoke runner output starts from `npm run browser:smoke:template` and is validated with `npm run browser:smoke:results -- --result <file>`',
    ),
  );
  const bundleGate = template.results.find((result) => result.id === 'tauri-app-bundle-gate');
  assert.ok(bundleGate);
  assert.ok(bundleGate.requiredEvidenceTokens.includes('`npm run tauri:bundle:smoke` launches the built `Topos.app` release bundle executable and records the native bridge startup smoke from that bundle path.'));
  assert.ok(bundleGate.requiredEvidenceTokens.includes('`npm run tauri:bundle:gate` runs the release bundle startup smoke, then rebuilds and validates the unsigned app bundle for the desktop delivery slice.'));
  assert.ok(bundleGate.assertions.includes('Topos.app is generated with local.topos.desktop as its bundle identifier'));
  assert.ok(bundleGate.assertions.includes('Topos.app release bundle executable records the native bridge startup smoke'));
});

test('browser smoke results rejects runner metadata that does not match manifest runtime', () => {
  const root = createFixture('runner-metadata');
  writeRawManifest(root, {
    schemaVersion: 1,
    runtime: {
      devServerUrl: 'tauri://localhost launched by npm run tauri:dev',
      runnerMode: 'manual-tauri-desktop',
      resetState: 'start from clean state',
    },
    suites: [
      {
        id: 'fixture-suite',
        phase: 'Tauri Desktop MVP',
        sourceDocument: 'PHASE.md',
        scenarios: [
          {
            id: 'desktop',
            title: 'desktop',
            assertions: ['a'],
            requiredEvidenceTokens: ['specific evidence'],
          },
        ],
      },
    ],
  });
  writeText(root, 'PHASE.md', 'specific evidence');

  writeResult(
    root,
    [{ id: 'desktop', status: 'passed', assertions: ['a'], evidence: ['specific evidence'] }],
    {
      mode: 'manual',
      devServerUrl: 'http://127.0.0.1:5173/',
    },
  );

  const result = runResults(['--manifest', 'BROWSER_SMOKE_MANIFEST.json', '--result', 'smoke-results.json'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(
    output.includes(
      'runner.devServerUrl must match manifest runtime.devServerUrl: tauri://localhost launched by npm run tauri:dev',
    ),
  );
  assert.ok(output.includes('runner.mode must match manifest runtime.runnerMode: manual-tauri-desktop'));
});

test('browser smoke results rejects malformed manifest scenarios before listing or templating', () => {
  const root = createFixture('malformed-manifest');
  writeRawManifest(root, {
    schemaVersion: 1,
    runtime: {
      devServerUrl: 'http://127.0.0.1:5173/',
      resetState: 'clear IndexedDB',
    },
    suites: [
      {
        id: 'fixture-suite',
        phase: 'Phase 1',
        scenarios: [
          {
            id: 'first',
            title: 'First',
            assertions: ['a'],
          },
        ],
      },
    ],
  });

  const listResult = runResults(['--manifest', 'BROWSER_SMOKE_MANIFEST.json', '--list-required'], root);
  const listOutput = listResult.stdout + listResult.stderr;

  assert.ok(listResult.status !== 0, listOutput);
  assert.ok(
    listOutput.includes(
      'manifest.suites[0].scenarios[0].requiredEvidenceTokens must be a non-empty string array',
    ),
  );

  const templateResult = runResults(['--manifest', 'BROWSER_SMOKE_MANIFEST.json', '--print-template'], root);
  const templateOutput = templateResult.stdout + templateResult.stderr;

  assert.ok(templateResult.status !== 0, templateOutput);
  assert.ok(
    templateOutput.includes(
      'manifest.suites[0].scenarios[0].requiredEvidenceTokens must be a non-empty string array',
    ),
  );
});

test('browser smoke results writes a pending template that cannot pass validation unchanged', () => {
  const root = createFixture('template');
  writeManifest(root, [{ id: 'first', assertions: ['a'], requiredEvidenceTokens: ['specific evidence'] }]);

  const writeResult = runResults(
    ['--manifest', 'BROWSER_SMOKE_MANIFEST.json', '--write-template', 'nested/smoke-template.json'],
    root,
  );

  assert.equal(writeResult.status, 0, writeResult.stderr || writeResult.stdout);
  assert.ok(writeResult.stdout.includes('Wrote browser smoke result template: nested/smoke-template.json'));

  const template = JSON.parse(readFileSync(join(root, 'nested/smoke-template.json'), 'utf8')) as {
    results: Array<{
      id: string;
      status: string;
      assertions: string[];
      requiredEvidenceTokens: string[];
      evidence: string[];
    }>;
  };
  assert.deepEqual(template.results, [
    {
      id: 'first',
      status: 'pending',
      sourceDocument: 'PHASE.md',
      assertions: ['a'],
      requiredEvidenceTokens: ['specific evidence'],
      evidence: ['TODO replace with observed browser evidence before setting status to passed'],
    },
  ]);

  const validation = runResults(
    ['--manifest', 'BROWSER_SMOKE_MANIFEST.json', '--result', 'nested/smoke-template.json'],
    root,
  );
  const output = validation.stdout + validation.stderr;

  assert.ok(validation.status !== 0, output);
  assert.ok(output.includes('Smoke scenario failed: first'));
  assert.ok(output.includes('Smoke result evidence must include manifest evidence tokens: first'));
});

test('browser smoke results uses the manifest display name in human-readable output', () => {
  const root = createFixture('display-name');
  writeManifest(root, [{ id: 'first', assertions: ['a'], requiredEvidenceTokens: ['specific evidence'] }], 'Fixture desktop smoke');
  writeResult(root, [{ id: 'first', status: 'passed', assertions: ['a'], evidence: ['specific evidence'] }]);

  const result = runResults(['--manifest', 'BROWSER_SMOKE_MANIFEST.json', '--result', 'smoke-results.json'], root);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok(result.stdout.includes('Fixture desktop smoke results'));

  const writeTemplate = runResults(
    ['--manifest', 'BROWSER_SMOKE_MANIFEST.json', '--write-template', 'template.json'],
    root,
  );

  assert.equal(writeTemplate.status, 0, writeTemplate.stderr || writeTemplate.stdout);
  assert.ok(writeTemplate.stdout.includes('Wrote Fixture desktop smoke result template: template.json'));
});

test('browser smoke results accepts a complete passing result file', () => {
  const root = createFixture('complete');
  const scenarios = [
    { id: 'first', assertions: ['a', 'b'], requiredEvidenceTokens: ['trace one'] },
    { id: 'second', assertions: ['c'], requiredEvidenceTokens: ['trace two'] },
  ];
  writeManifest(root, scenarios);
  writeResult(root, [
    { id: 'first', status: 'passed', assertions: ['a', 'b'], evidence: ['trace one'] },
    { id: 'second', status: 'passed', assertions: ['c'], evidence: ['trace two'] },
  ]);

  const result = runResults(['--manifest', 'BROWSER_SMOKE_MANIFEST.json', '--result', 'smoke-results.json'], root);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok(result.stdout.includes('smoke passed: first'));
  assert.ok(result.stdout.includes('assertions covered: second'));
});

test('browser smoke results rejects source document mismatches', () => {
  const root = createFixture('source-mismatch');
  writeManifest(root, [{ id: 'first', assertions: ['a'], requiredEvidenceTokens: ['trace one'] }]);
  writeResult(root, [
    { id: 'first', status: 'passed', sourceDocument: 'OTHER.md', assertions: ['a'], evidence: ['trace one'] },
  ]);

  const result = runResults(['--manifest', 'BROWSER_SMOKE_MANIFEST.json', '--result', 'smoke-results.json'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('Smoke result sourceDocument must be PHASE.md: first'));
});

test('browser smoke results rejects missing source evidence documents', () => {
  const root = createFixture('missing-source-document');
  writeRawManifest(root, {
    schemaVersion: 1,
    runtime: {
      devServerUrl: 'http://127.0.0.1:5173/',
      resetState: 'clear IndexedDB',
    },
    suites: [
      {
        id: 'fixture-suite',
        phase: 'Phase 1',
        sourceDocument: 'MISSING.md',
        scenarios: [
          {
            id: 'first',
            title: 'first',
            assertions: ['a'],
            requiredEvidenceTokens: ['trace one'],
          },
        ],
      },
    ],
  });
  writeResult(root, [
    { id: 'first', status: 'passed', sourceDocument: 'MISSING.md', assertions: ['a'], evidence: ['trace one'] },
  ]);

  const result = runResults(['--manifest', 'BROWSER_SMOKE_MANIFEST.json', '--result', 'smoke-results.json'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('Smoke result source document missing: MISSING.md'));
});

test('browser smoke results rejects source documents missing required evidence tokens', () => {
  const root = createFixture('source-missing-token');
  writeManifest(root, [{ id: 'first', assertions: ['a'], requiredEvidenceTokens: ['trace one'] }]);
  writeText(root, 'PHASE.md', 'unrelated verification prose');
  writeResult(root, [{ id: 'first', status: 'passed', assertions: ['a'], evidence: ['trace one'] }]);

  const result = runResults(['--manifest', 'BROWSER_SMOKE_MANIFEST.json', '--result', 'smoke-results.json'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('Smoke result source document must include manifest evidence tokens: first'));
});

test('browser smoke results rejects list and template handoff when source evidence drifts', () => {
  const root = createFixture('handoff-source-missing-token');
  writeManifest(root, [{ id: 'first', assertions: ['a'], requiredEvidenceTokens: ['trace one'] }]);
  writeText(root, 'PHASE.md', 'unrelated verification prose');

  const listResult = runResults(['--manifest', 'BROWSER_SMOKE_MANIFEST.json', '--list-required'], root);
  const listOutput = listResult.stdout + listResult.stderr;

  assert.ok(listResult.status !== 0, listOutput);
  assert.ok(listOutput.includes('Smoke result source document must include manifest evidence tokens: first'));

  const templateResult = runResults(['--manifest', 'BROWSER_SMOKE_MANIFEST.json', '--print-template'], root);
  const templateOutput = templateResult.stdout + templateResult.stderr;

  assert.ok(templateResult.status !== 0, templateOutput);
  assert.ok(templateOutput.includes('Smoke result source document must include manifest evidence tokens: first'));
});

test('browser smoke results accepts evidence tokens across result line wraps', () => {
  const root = createFixture('wrapped-evidence-token');
  writeManifest(root, [
    {
      id: 'first',
      assertions: ['a'],
      requiredEvidenceTokens: [
        'handleTransforms=[translate(calc(-50% + 70px), calc(-50% + 35px)), translate(calc(-50% + 70px), calc(-50% + 35px))]',
      ],
    },
  ]);
  writeResult(root, [
    {
      id: 'first',
      status: 'passed',
      assertions: ['a'],
      evidence: [
        'handleTransforms=[translate(calc(-50% + 70px), calc(-50% + 35px)),',
        '  translate(calc(-50% + 70px), calc(-50% + 35px))]',
      ],
    },
  ]);

  const result = runResults(['--manifest', 'BROWSER_SMOKE_MANIFEST.json', '--result', 'smoke-results.json'], root);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok(result.stdout.includes('evidence tokens covered: first'));
});

test('browser smoke results rejects missing and failed scenarios', () => {
  const root = createFixture('missing-failed');
  writeManifest(root, [
    { id: 'first', assertions: ['a'] },
    { id: 'second', assertions: ['b'] },
  ]);
  writeResult(root, [
    { id: 'first', status: 'failed', assertions: ['a'], evidence: ['trace'] },
  ]);

  const result = runResults(['--manifest', 'BROWSER_SMOKE_MANIFEST.json', '--result', 'smoke-results.json'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('Smoke scenario failed: first'));
  assert.ok(output.includes('Missing smoke result: second'));
});

test('browser smoke results rejects duplicate, unknown, and weak evidence entries', () => {
  const root = createFixture('bad-entries');
  writeManifest(root, [{ id: 'first', assertions: ['a', 'b'] }]);
  writeResult(root, [
    { id: 'first', status: 'passed', assertions: ['a'], evidence: [] },
    { id: 'first', status: 'passed', assertions: ['a', 'b'], evidence: ['trace'] },
    { id: 'unknown', status: 'passed', assertions: ['x'], evidence: ['trace'] },
  ]);

  const result = runResults(['--manifest', 'BROWSER_SMOKE_MANIFEST.json', '--result', 'smoke-results.json'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('Smoke result must cover all manifest assertions: first'));
  assert.ok(output.includes('Smoke result must include evidence: first'));
  assert.ok(output.includes('Duplicate smoke result: first'));
  assert.ok(output.includes('Unknown smoke result: unknown'));
});

test('browser smoke results rejects evidence missing required manifest tokens', () => {
  const root = createFixture('missing-evidence-token');
  writeManifest(root, [{ id: 'first', assertions: ['a'], requiredEvidenceTokens: ['specific token'] }]);
  writeResult(root, [{ id: 'first', status: 'passed', assertions: ['a'], evidence: ['generic trace'] }]);

  const result = runResults(['--manifest', 'BROWSER_SMOKE_MANIFEST.json', '--result', 'smoke-results.json'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('Smoke result evidence must include manifest evidence tokens: first'));
});
