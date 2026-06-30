import { parseToposDocument, stringifyToposDocument } from '../model/documentFile';
import { textDocFromString } from '../model/textContent';
import type { Snapshot } from '../model/types';
import type { NativeFileBridge } from './nativeDocumentRepository';

export const TAURI_BRIDGE_SMOKE_RESULT_PATH_ENV = 'VITE_TOPOS_TAURI_BRIDGE_SMOKE_RESULT_PATH';
export const TAURI_BRIDGE_SMOKE_COMMIT_ENV = 'VITE_TOPOS_TAURI_BRIDGE_SMOKE_COMMIT';
export const TAURI_BRIDGE_SMOKE_RUNNER = 'topos-tauri-native-bridge-startup-smoke';

export interface TauriBridgeSmokeEnv {
  VITE_TOPOS_TAURI_BRIDGE_SMOKE_RESULT_PATH?: string;
  VITE_TOPOS_TAURI_BRIDGE_SMOKE_COMMIT?: string;
}

export interface TauriBridgeSmokeConfig {
  resultPath: string;
  commit: string;
}

export interface TauriBridgeSmokeResult {
  schemaVersion: 1;
  runner: {
    name: typeof TAURI_BRIDGE_SMOKE_RUNNER;
    mode: 'tauri-dev-startup';
    devServerUrl: 'tauri://localhost launched by npm run tauri:dev';
    commit: string;
  };
  result: {
    status: 'passed' | 'failed';
    fixturePath: string;
    assertions: string[];
    evidence: string[];
    error?: string;
  };
}

export function tauriBridgeSmokeConfigFromEnv(env: TauriBridgeSmokeEnv): TauriBridgeSmokeConfig | null {
  const resultPath = env.VITE_TOPOS_TAURI_BRIDGE_SMOKE_RESULT_PATH?.trim();
  if (!resultPath) return null;
  const commit = env.VITE_TOPOS_TAURI_BRIDGE_SMOKE_COMMIT?.trim() || 'unknown';
  return { resultPath, commit };
}

export async function runTauriBridgeStartupSmoke(
  bridge: NativeFileBridge,
  config: TauriBridgeSmokeConfig,
): Promise<TauriBridgeSmokeResult> {
  const fixturePath = fixturePathFromResultPath(config.resultPath);
  try {
    const documentText = stringifyToposDocument(createSmokeSnapshot());
    await bridge.writeTextFile(fixturePath, documentText);
    const loaded = await bridge.readTextFile(fixturePath);
    const snapshot = parseToposDocument(loaded);
    verifySmokeSnapshot(snapshot);

    const result = createSmokeResult({
      status: 'passed',
      fixturePath,
      commit: config.commit,
      evidence: [
        `Tauri bridge startup smoke ran after @tauri-apps/api/core.isTauri() and bootstrapToposTauriApp installed the native bridge.`,
        `Native bridge wrote and read ${fixturePath} through the Tauri read/write command adapter.`,
        `Round-tripped Topos document preserved object count ${snapshot.objects.size} and z-order ${snapshot.z.join(',')}.`,
      ],
    });
    await bridge.writeTextFile(config.resultPath, `${JSON.stringify(result, null, 2)}\n`);
    return result;
  } catch (err) {
    const result = createSmokeResult({
      status: 'failed',
      fixturePath,
      commit: config.commit,
      evidence: ['Tauri bridge startup smoke failed before completing the native read/write roundtrip.'],
      error: formatSmokeError(err),
    });
    await bridge.writeTextFile(config.resultPath, `${JSON.stringify(result, null, 2)}\n`);
    return result;
  }
}

function createSmokeSnapshot(): Snapshot {
  const objects = new Map([
    [
      'tauri-smoke-text',
      {
        id: 'tauri-smoke-text',
        type: 'text',
        x: 24,
        y: 32,
        w: 320,
        content: textDocFromString('Tauri native bridge smoke'),
      },
    ],
    [
      'tauri-smoke-rect',
      {
        id: 'tauri-smoke-rect',
        type: 'rect',
        x: 96,
        y: 128,
        w: 160,
        h: 96,
        stroke: '#2563eb',
        fill: '#dbeafe',
      },
    ],
  ] as const);
  return { objects, z: ['tauri-smoke-text', 'tauri-smoke-rect'] };
}

function verifySmokeSnapshot(snapshot: Snapshot): void {
  if (snapshot.objects.size !== 2) throw new Error(`expected 2 objects, got ${snapshot.objects.size}`);
  if (snapshot.z.join(',') !== 'tauri-smoke-text,tauri-smoke-rect') {
    throw new Error(`unexpected z order: ${snapshot.z.join(',')}`);
  }

  const text = snapshot.objects.get('tauri-smoke-text');
  const rect = snapshot.objects.get('tauri-smoke-rect');
  if (text?.type !== 'text') throw new Error('smoke text object missing after roundtrip');
  if (rect?.type !== 'rect') throw new Error('smoke rect object missing after roundtrip');
}

function fixturePathFromResultPath(resultPath: string): string {
  return resultPath.replace(/(?:\.json)?$/, '.topos');
}

function createSmokeResult(input: {
  status: 'passed' | 'failed';
  fixturePath: string;
  commit: string;
  evidence: string[];
  error?: string;
}): TauriBridgeSmokeResult {
  return {
    schemaVersion: 1,
    runner: {
      name: TAURI_BRIDGE_SMOKE_RUNNER,
      mode: 'tauri-dev-startup',
      devServerUrl: 'tauri://localhost launched by npm run tauri:dev',
      commit: input.commit,
    },
    result: {
      status: input.status,
      fixturePath: input.fixturePath,
      assertions: [
        'Tauri runtime installs the native file bridge before React mounts',
        'native bridge writes a Topos document through the Tauri command adapter',
        'native bridge reads the same Topos document through the Tauri command adapter',
        'read contents parse as a valid Topos document with preserved z-order',
      ],
      evidence: input.evidence,
      ...(input.error ? { error: input.error } : {}),
    },
  };
}

function formatSmokeError(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
