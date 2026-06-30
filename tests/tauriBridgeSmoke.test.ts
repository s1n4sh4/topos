import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import type {
  NativeFileBridge,
  NativeOpenFileOptions,
  NativeSaveFileOptions,
} from '../src/platform/nativeDocumentRepository';
import { parseToposDocument } from '../src/model/documentFile';
import {
  runTauriBridgeStartupSmoke,
  tauriBridgeSmokeConfigFromEnv,
} from '../src/platform/tauriBridgeSmoke';

class FakeNativeFileBridge implements NativeFileBridge {
  readonly files = new Map<string, string>();
  failReads = false;

  async readTextFile(path: string): Promise<string> {
    if (this.failReads) throw new Error('read failed');
    const contents = this.files.get(path);
    if (contents == null) throw new Error(`missing file: ${path}`);
    return contents;
  }

  async writeTextFile(path: string, contents: string): Promise<void> {
    this.files.set(path, contents);
  }

  async pickSaveFile(_options: NativeSaveFileOptions): Promise<string | null> {
    return null;
  }

  async pickOpenFile(_options: NativeOpenFileOptions): Promise<string | null> {
    return null;
  }
}

test('tauriBridgeSmokeConfigFromEnv requires an explicit result path', () => {
  assert.equal(tauriBridgeSmokeConfigFromEnv({}), null);
  assert.equal(tauriBridgeSmokeConfigFromEnv({ VITE_TOPOS_TAURI_BRIDGE_SMOKE_RESULT_PATH: '   ' }), null);
  assert.deepEqual(
    tauriBridgeSmokeConfigFromEnv({
      VITE_TOPOS_TAURI_BRIDGE_SMOKE_RESULT_PATH: ' /tmp/result.json ',
      VITE_TOPOS_TAURI_BRIDGE_SMOKE_COMMIT: ' abc123 ',
    }),
    {
      resultPath: '/tmp/result.json',
      commit: 'abc123',
      runnerMode: 'tauri-dev-startup',
      runtimeTarget: 'tauri://localhost launched by npm run tauri:dev',
    },
  );
  assert.deepEqual(
    tauriBridgeSmokeConfigFromEnv({
      VITE_TOPOS_TAURI_BRIDGE_SMOKE_RESULT_PATH: '/tmp/bundle-result.json',
      VITE_TOPOS_TAURI_BRIDGE_SMOKE_MODE: 'tauri-release-bundle-startup',
      VITE_TOPOS_TAURI_BRIDGE_SMOKE_RUNTIME_TARGET: 'Topos.app release bundle executable',
    }),
    {
      resultPath: '/tmp/bundle-result.json',
      commit: 'unknown',
      runnerMode: 'tauri-release-bundle-startup',
      runtimeTarget: 'Topos.app release bundle executable',
    },
  );
});

test('runTauriBridgeStartupSmoke writes and reads a Topos fixture through the bridge', async () => {
  const bridge = new FakeNativeFileBridge();

  const result = await runTauriBridgeStartupSmoke(bridge, {
    resultPath: '/tmp/topos-bridge-smoke/result.json',
    commit: 'abc123',
    runnerMode: 'tauri-dev-startup',
    runtimeTarget: 'tauri://localhost launched by npm run tauri:dev',
  });

  assert.equal(result.result.status, 'passed');
  assert.equal(result.result.fixturePath, '/tmp/topos-bridge-smoke/result.topos');
  assert.ok(bridge.files.get('/tmp/topos-bridge-smoke/result.topos')?.includes('"format": "topos.scene"'));
  assert.ok(result.result.evidence.join('\n').includes('DocumentSession.save and DocumentSession.open'));
  assert.ok(result.result.evidence.join('\n').includes('Open still accepts legacy .tessera files'));
  assert.ok(result.result.evidence.join('\n').includes('Native picker cancellation leaves the current dirty document intact'));

  const fixture = parseToposDocument(bridge.files.get('/tmp/topos-bridge-smoke/result.topos') ?? '');
  const rect = fixture.objects.get('tauri-smoke-rect');
  assert.equal(rect?.type, 'rect');
  assert.equal(rect?.type === 'rect' ? rect.x : null, 108);
  assert.equal(rect?.type === 'rect' ? rect.y : null, 136);

  const writtenResult = JSON.parse(bridge.files.get('/tmp/topos-bridge-smoke/result.json') ?? '{}') as typeof result;
  assert.equal(writtenResult.runner.commit, 'abc123');
  assert.equal(writtenResult.runner.mode, 'tauri-dev-startup');
  assert.equal(writtenResult.runner.runtimeTarget, 'tauri://localhost launched by npm run tauri:dev');
  assert.equal(writtenResult.result.status, 'passed');
  assert.ok(writtenResult.result.evidence.join('\n').includes('runner mode tauri-dev-startup'));
  assert.ok(writtenResult.result.evidence.join('\n').includes('Native bridge wrote and read'));
  assert.ok(writtenResult.result.assertions.includes('invalid open validates before replacing the current scene'));
  assert.ok(writtenResult.result.assertions.includes('legacy .tessera documents open through the native repository path'));
});

test('runTauriBridgeStartupSmoke records a failed result when the bridge roundtrip fails', async () => {
  const bridge = new FakeNativeFileBridge();
  bridge.failReads = true;

  const result = await runTauriBridgeStartupSmoke(bridge, {
    resultPath: '/tmp/topos-bridge-smoke/fail.json',
    commit: 'def456',
    runnerMode: 'tauri-release-bundle-startup',
    runtimeTarget: 'Topos.app release bundle executable',
  });

  assert.equal(result.result.status, 'failed');
  assert.equal(result.result.error, 'read failed');

  const writtenResult = JSON.parse(bridge.files.get('/tmp/topos-bridge-smoke/fail.json') ?? '{}') as typeof result;
  assert.equal(writtenResult.runner.mode, 'tauri-release-bundle-startup');
  assert.equal(writtenResult.runner.runtimeTarget, 'Topos.app release bundle executable');
  assert.equal(writtenResult.result.status, 'failed');
  assert.equal(writtenResult.result.error, 'read failed');
});
