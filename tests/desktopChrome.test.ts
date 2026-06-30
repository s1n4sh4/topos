import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  bootstrapToposTauriApp,
  markToposTauriRuntime,
} from '../src/platform/tauriBootstrap';
import {
  type TauriCommandInvoker,
  type TauriDialogAdapter,
} from '../src/platform/tauriNativeFileBridge';

class FakeCommands implements TauriCommandInvoker {
  async invoke<T>(_command: string, _args: Record<string, unknown>): Promise<T> {
    return undefined as T;
  }
}

class FakeDialogs implements TauriDialogAdapter {
  async save(): Promise<string | null> {
    return null;
  }

  async open(): Promise<string | string[] | null> {
    return null;
  }
}

test('Tauri bootstrap marks the native runtime before mounting', () => {
  const documentRef = { documentElement: { dataset: {} } } as Pick<Document, 'documentElement'>;
  const observedRuntimeMarkers: Array<string | undefined> = [];

  const result = bootstrapToposTauriApp({
    deps: { commands: new FakeCommands(), dialogs: new FakeDialogs() },
    host: {},
    document: documentRef,
    mount() {
      observedRuntimeMarkers.push(documentRef.documentElement.dataset.toposRuntime);
      return 'mounted';
    },
  });

  assert.equal(result.mounted, 'mounted');
  assert.deepEqual(observedRuntimeMarkers, ['tauri']);
  assert.equal(documentRef.documentElement.dataset.toposRuntime, 'tauri');
});

test('markToposTauriRuntime is a no-op when no DOM document is available', () => {
  let thrown: unknown;
  try {
    markToposTauriRuntime(null);
  } catch (err) {
    thrown = err;
  }
  assert.equal(thrown, undefined);
});

test('Tauri glass chrome is scoped to controls and has accessibility fallbacks', () => {
  const css = readFileSync('src/index.css', 'utf8');

  assert.ok(css.includes(":root[data-topos-runtime='tauri'] .toolbar"));
  assert.ok(css.includes(":root[data-topos-runtime='tauri'] .menu-panel"));
  assert.ok(css.includes(":root[data-topos-runtime='tauri'] .workspace-entry"));
  assert.ok(css.includes('-webkit-backdrop-filter: saturate(180%) blur(18px);'));
  assert.ok(css.includes('backdrop-filter: saturate(180%) blur(18px);'));
  assert.ok(css.includes('@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))'));
  assert.ok(css.includes('@media (prefers-reduced-transparency: reduce), (prefers-contrast: more)'));
  assert.ok(css.includes('@media (prefers-reduced-motion: reduce)'));
  assert.equal(
    /:root\[data-topos-runtime='tauri'\]\s+\.(?:viewport|world|obj|rich-text)[^{]*\{[^}]*backdrop-filter/s.test(css),
    false,
  );
});
