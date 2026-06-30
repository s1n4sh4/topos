import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';

const manifestScript = resolve(process.cwd(), 'scripts/browser-smoke-manifest.mjs');

interface ListedScenario {
  suiteId: string;
  phase: string;
  sourceDocument: string;
  id: string;
  title: string;
  issues: string[];
  assertions: string[];
  requiredEvidenceTokens: string[];
}

function runManifest(args: string[], cwd = process.cwd()) {
  return spawnSync(process.execPath, [manifestScript, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

function createFixture(name: string): string {
  const root = join(tmpdir(), `tessera-browser-smoke-${process.pid}-${name}`);
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });
  writeText(root, 'ISSUES.md', '### TESS-001\n### TESS-002\n');
  writeText(root, 'PHASE.md', 'alpha evidence\nbeta evidence\n');
  return root;
}

function writeText(root: string, path: string, text: string): void {
  const fullPath = join(root, path);
  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, text);
}

function writeManifest(root: string, scenarios: unknown[]): void {
  writeText(
    root,
    'BROWSER_SMOKE_MANIFEST.json',
    JSON.stringify(
      {
        schemaVersion: 1,
        runtime: {
          devServerUrl: 'http://127.0.0.1:5173/',
          resetState: 'clear IndexedDB',
        },
        suites: [
          {
            id: 'fixture-suite',
            phase: 'Phase 1',
            sourceDocument: 'PHASE.md',
            scenarios,
          },
        ],
      },
      null,
      2,
    ),
  );
}

test('browser smoke manifest lists the required Phase 1/2 scenarios', () => {
  const result = runManifest(['--list']);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  const scenarios = JSON.parse(result.stdout) as ListedScenario[];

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
  assert.ok(scenarios.every((scenario) => scenario.assertions.length > 0));
  const lineArrow = scenarios.find((scenario) => scenario.id === 'phase2-line-arrow-body-drag-endpoint-resize');
  assert.ok(lineArrow);
  assert.deepEqual(lineArrow.issues, ['TESS-005', 'TESS-001']);
  assert.ok(lineArrow.assertions.includes('line and arrow endpoint handles follow body-drag transforms'));
  assert.ok(lineArrow.assertions.includes('fresh line and arrow body drags hide endpoint handles instead of leaving them behind'));
  assert.ok(lineArrow.requiredEvidenceTokens.includes('Fresh direct body drag'));
  assert.ok(lineArrow.requiredEvidenceTokens.includes('handles hidden or absent during fresh drag'));
  assert.ok(lineArrow.requiredEvidenceTokens.includes('Adornment follow body drag'));
  assert.ok(
    lineArrow.requiredEvidenceTokens.includes(
      'handleTransforms=[translate(calc(-50% + 70px), calc(-50% + 35px)), translate(calc(-50% + 70px), calc(-50% + 35px))]',
    ),
  );
  const textMenu = scenarios.find((scenario) => scenario.id === 'phase2-text-floating-menu-removed');
  assert.ok(textMenu);
  assert.ok(textMenu.assertions.includes('text edit mode does not render a per-object floating format menu'));
  assert.ok(textMenu.requiredEvidenceTokens.includes('floating format menu count stayed `0`'));
  const transparentText = scenarios.find((scenario) => scenario.id === 'phase2-text-edit-transparent-background');
  assert.ok(transparentText);
  assert.ok(transparentText.assertions.includes('text edit mode does not force an opaque block background'));
  assert.ok(transparentText.requiredEvidenceTokens.includes('editing background was transparent: `rgba(0, 0, 0, 0)`'));
  const resizeHandles = scenarios.find((scenario) => scenario.id === 'phase3-resize-handle-admission');
  assert.ok(resizeHandles);
  assert.deepEqual(resizeHandles.issues, ['TESS-014']);
  assert.ok(resizeHandles.assertions.includes('selected rect resize handles carry the shared adornment association'));
  assert.ok(resizeHandles.requiredEvidenceTokens.includes('data-adornment-for'));
  assert.ok(resizeHandles.requiredEvidenceTokens.includes('`180x110` to `260x150`'));
  const pairedDelimiters = scenarios.find((scenario) => scenario.id === 'phase2-paired-delimiter-input');
  assert.ok(pairedDelimiters);
  assert.ok(pairedDelimiters.assertions.includes('selected text can be wrapped with inline and display math markers'));
  assert.ok(pairedDelimiters.requiredEvidenceTokens.includes('pressing `$` again upgraded it to `$$$$`'));
  assert.ok(pairedDelimiters.requiredEvidenceTokens.includes('left editable source as `**bold**`'));
  const textHitTarget = scenarios.find((scenario) => scenario.id === 'phase2-text-content-hit-target');
  assert.ok(textHitTarget);
  assert.deepEqual(textHitTarget.issues, ['TESS-013']);
  assert.ok(textHitTarget.assertions.includes('clicking text block blank area falls through to the viewport'));
  assert.ok(textHitTarget.requiredEvidenceTokens.includes('elementAtBlank was `viewport`'));
  assert.ok(textHitTarget.requiredEvidenceTokens.includes('dragDelta was `(60,30)`'));
  const livePreviewCamera = scenarios.find((scenario) => scenario.id === 'phase2-text-editor-live-preview-camera');
  assert.ok(livePreviewCamera);
  assert.deepEqual(livePreviewCamera.issues, ['TESS-002', 'TESS-006']);
  assert.ok(livePreviewCamera.assertions.includes('markdown emphasis source markers reappear when the caret returns near the formatted source'));
  assert.ok(livePreviewCamera.assertions.includes('cmd-wheel zoom remains available while a text block is being edited'));
  assert.ok(livePreviewCamera.requiredEvidenceTokens.includes('display math `.katex` count was `1`'));
  assert.ok(livePreviewCamera.requiredEvidenceTokens.includes('toolbar zoom became `148%`'));
  const textSplit = scenarios.find((scenario) => scenario.id === 'phase2-text-block-popout-split');
  assert.ok(textSplit);
  assert.deepEqual(textSplit.issues, ['TESS-012']);
  assert.ok(textSplit.assertions.includes('the split is one undoable command-layer replacement'));
  assert.ok(textSplit.requiredEvidenceTokens.includes('after split selected count was `1`'));
  assert.ok(textSplit.requiredEvidenceTokens.includes('second block drag delta was `(60,24)`'));
  const toolbarMenus = scenarios.find((scenario) => scenario.id === 'phase2-toolbar-menu-groups');
  assert.ok(toolbarMenus);
  assert.deepEqual(toolbarMenus.issues, ['TESS-009']);
  assert.ok(toolbarMenus.assertions.includes('top-level commands are grouped under File, Edit, Insert, and View menus'));
  assert.ok(toolbarMenus.requiredEvidenceTokens.includes('menu groups: File, Edit, Insert, View'));
  assert.ok(toolbarMenus.requiredEvidenceTokens.includes('keyboard focus opened File menu'));
  const workspaceEntry = scenarios.find((scenario) => scenario.id === 'phase2-doc-canvas-workspace-entry');
  assert.ok(workspaceEntry);
  assert.deepEqual(workspaceEntry.issues, ['TESS-010']);
  assert.ok(workspaceEntry.assertions.includes('startup exposes Doc and Canvas workspace entries'));
  assert.ok(workspaceEntry.requiredEvidenceTokens.includes('Doc entry switched viewport to `doc-mode`'));
  assert.ok(workspaceEntry.requiredEvidenceTokens.includes('New Canvas produced object count `0`'));
  const webFallback = scenarios.find((scenario) => scenario.id === 'tauri-web-fallback-save-open-disabled');
  assert.ok(webFallback);
  assert.equal(webFallback.phase, 'Tauri Pre-Scaffold');
  assert.equal(webFallback.sourceDocument, 'TAURI_PRE_SCAFFOLD_VERIFICATION.md');
  assert.ok(webFallback.assertions.includes('web fallback has no native open picker and keeps Open disabled'));
  assert.ok(webFallback.requiredEvidenceTokens.includes('Open button disabled after save in web fallback: `true`'));
  const fakeNative = scenarios.find((scenario) => scenario.id === 'tauri-fake-native-open-save');
  assert.ok(fakeNative);
  assert.equal(fakeNative.phase, 'Tauri Pre-Scaffold');
  assert.equal(fakeNative.sourceDocument, 'TAURI_FAKE_NATIVE_VERIFICATION.md');
  assert.ok(fakeNative.assertions.includes('Open reads a native .topos path, replaces the scene, and clears undo history'));
  assert.ok(fakeNative.requiredEvidenceTokens.includes('Save wrote current native path `/tmp/native-open.topos`'));
  assert.ok(fakeNative.requiredEvidenceTokens.includes('Open cancel did not read another file: `true`'));
});

test('Tauri desktop smoke manifest lists required desktop promotion scenarios', () => {
  const validation = runManifest(['--file', 'TAURI_DESKTOP_SMOKE_MANIFEST.json']);
  assert.equal(validation.status, 0, validation.stderr || validation.stdout);
  assert.ok(validation.stdout.includes('Topos Tauri desktop smoke manifest'));

  const result = runManifest(['--file', 'TAURI_DESKTOP_SMOKE_MANIFEST.json', '--list']);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  const scenarios = JSON.parse(result.stdout) as ListedScenario[];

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
  assert.ok(scenarios.every((scenario) => scenario.phase === 'Tauri Desktop MVP'));
  assert.ok(scenarios.every((scenario) => scenario.sourceDocument === 'TAURI_PLAN.md'));
  const browserRegression = scenarios.find((scenario) => scenario.id === 'tauri-browser-smoke-regression');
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
  assert.ok(
    browserRegression.assertions.includes(
      'Phase 3 interaction polish browser smoke results pass before desktop promotion',
    ),
  );
  const shellLaunch = scenarios.find((scenario) => scenario.id === 'tauri-shell-launch-native-bridge');
  assert.ok(shellLaunch);
  assert.ok(shellLaunch.requiredEvidenceTokens.includes('`npm run tauri:smoke:manifest` passes.'));
  assert.ok(
    shellLaunch.assertions.includes(
      'desktop smoke manifest, required scenario listing, template, and result validation commands pass',
    ),
  );
  assert.ok(
    shellLaunch.assertions.includes(
      'desktop smoke result runner metadata matches TAURI_DESKTOP_SMOKE_MANIFEST.json, including manual-tauri-desktop mode and the tauri://localhost launched by npm run tauri:dev runtime target',
    ),
  );
  const openScenario = scenarios.find((scenario) => scenario.id === 'tauri-open-validation-undo-cancel');
  assert.ok(openScenario);
  assert.ok(openScenario.requiredEvidenceTokens.includes('Open still accepts legacy `.tessera` files.'));
  assert.ok(openScenario.assertions.includes('Open accepts a legacy .tessera file before replacing the scene'));
  const bundleGate = scenarios.find((scenario) => scenario.id === 'tauri-app-bundle-gate');
  assert.ok(bundleGate);
  assert.ok(bundleGate.requiredEvidenceTokens.includes('`npm run tauri:bundle:smoke` launches the built `Topos.app` release bundle executable and records the native bridge startup smoke from that bundle path.'));
  assert.ok(bundleGate.requiredEvidenceTokens.includes('`npm run tauri:bundle:gate` runs the release bundle startup smoke, then rebuilds and validates the unsigned app bundle for the desktop delivery slice.'));
  assert.ok(bundleGate.assertions.includes('Topos.app is generated with local.topos.desktop as its bundle identifier'));
  assert.ok(bundleGate.assertions.includes('Topos.app release bundle executable records the native bridge startup smoke'));
});

test('browser smoke manifest rejects duplicate scenario ids', () => {
  const root = createFixture('duplicate-scenarios');
  const scenario = {
    id: 'duplicate',
    title: 'Duplicate scenario',
    requiredEvidenceTokens: ['alpha evidence'],
    assertions: ['assertion'],
  };
  writeManifest(root, [scenario, scenario]);

  const result = runManifest(['--file', 'BROWSER_SMOKE_MANIFEST.json'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('Duplicate scenario id: duplicate'));
});

test('browser smoke manifest rejects missing evidence and issue links', () => {
  const root = createFixture('missing-evidence');
  writeManifest(root, [
    {
      id: 'missing-evidence',
      title: 'Missing evidence',
      issues: ['TESS-999'],
      requiredEvidenceTokens: ['gamma evidence'],
      assertions: ['assertion'],
    },
  ]);

  const result = runManifest(['--file', 'BROWSER_SMOKE_MANIFEST.json'], root);
  const output = result.stdout + result.stderr;

  assert.ok(result.status !== 0, output);
  assert.ok(output.includes('references missing issue: TESS-999'));
  assert.ok(output.includes('missing-evidence missing evidence token in source document: gamma evidence'));
});

test('browser smoke manifest accepts evidence tokens across Markdown line wraps', () => {
  const root = createFixture('wrapped-evidence');
  writeText(
    root,
    'PHASE.md',
    'alpha evidence\nhandleTransforms=[translate(calc(-50% + 70px), calc(-50% + 35px)),\n  translate(calc(-50% + 70px), calc(-50% + 35px))]\n',
  );
  writeManifest(root, [
    {
      id: 'wrapped-evidence',
      title: 'Wrapped evidence',
      requiredEvidenceTokens: [
        'handleTransforms=[translate(calc(-50% + 70px), calc(-50% + 35px)), translate(calc(-50% + 70px), calc(-50% + 35px))]',
      ],
      assertions: ['assertion'],
    },
  ]);

  const result = runManifest(['--file', 'BROWSER_SMOKE_MANIFEST.json'], root);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok(
    result.stdout.includes(
      'wrapped-evidence evidence token: handleTransforms=[translate(calc(-50% + 70px), calc(-50% + 35px)), translate(calc(-50% + 70px), calc(-50% + 35px))]',
    ),
  );
});
