import { CommandDispatcher } from '../commands/dispatch';
import { DocumentSession } from '../model/documentRepository';
import { parseToposDocument, stringifyToposDocument } from '../model/documentFile';
import { ModelStore } from '../model/store';
import { textDocFromString } from '../model/textContent';
import type { Snapshot } from '../model/types';
import {
  NativeDocumentRepository,
  TOPOS_FILE_FILTER,
  type NativeFileBridge,
  type NativeFileFilter,
  type NativeOpenFileOptions,
  type NativeSaveFileOptions,
} from './nativeDocumentRepository';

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

interface DocumentSessionSmokeSummary {
  saveAsRefName: string;
  saveDefaultName: string;
  openRefName: string;
  objectCount: number;
  zOrder: string;
  rectPosition: string;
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
    const sessionSummary = await runDocumentSessionRoundtrip(bridge, fixturePath);

    const result = createSmokeResult({
      status: 'passed',
      fixturePath,
      commit: config.commit,
      evidence: [
        `Tauri bridge startup smoke ran after @tauri-apps/api/core.isTauri() and bootstrapToposTauriApp installed the native bridge.`,
        `Native bridge wrote and read ${fixturePath} through the Tauri read/write command adapter.`,
        `Round-tripped Topos document preserved object count ${snapshot.objects.size} and z-order ${snapshot.z.join(',')}.`,
        `DocumentSession.saveAs used native default name ${sessionSummary.saveDefaultName} and returned ${sessionSummary.saveAsRefName}.`,
        `DocumentSession.save and DocumentSession.open round-tripped through NativeDocumentRepository with object count ${sessionSummary.objectCount}, z-order ${sessionSummary.zOrder}, and rect position ${sessionSummary.rectPosition}.`,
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

async function runDocumentSessionRoundtrip(
  bridge: NativeFileBridge,
  fixturePath: string,
): Promise<DocumentSessionSmokeSummary> {
  const picker = new DeterministicPickerBridge(bridge, fixturePath);
  const repository = new NativeDocumentRepository(picker);
  const store = new ModelStore({ persist: false, seed: false });
  const dispatcher = new CommandDispatcher(store);
  const session = new DocumentSession(store, dispatcher, repository);
  const openedStore = new ModelStore({ persist: false, seed: false });
  const openedDispatcher = new CommandDispatcher(openedStore);
  const openedSession = new DocumentSession(openedStore, openedDispatcher, repository);

  try {
    await store.ready;
    await openedStore.ready;
    session.replaceWithSnapshot(null, createSmokeSnapshot());

    const savedRef = await session.saveAs('Tauri Session Smoke');
    picker.verifySavePicker();
    if (savedRef.id !== fixturePath) {
      throw new Error(`DocumentSession.saveAs returned unexpected path: ${savedRef.id}`);
    }
    if (session.getState().dirty) {
      throw new Error('DocumentSession.saveAs did not mark the document clean');
    }

    dispatcher.dispatch({ kind: 'moveObjects', ids: ['tauri-smoke-rect'], dx: 12, dy: 8 });
    if (!session.getState().dirty) {
      throw new Error('DocumentSession did not track command-layer mutation dirtiness');
    }
    const updatedRef = await session.save();
    if (updatedRef.id !== fixturePath) {
      throw new Error(`DocumentSession.save returned unexpected path: ${updatedRef.id}`);
    }
    if (session.getState().dirty) {
      throw new Error('DocumentSession.save did not mark the document clean');
    }

    const openRef = await repository.pickOpenRef();
    picker.verifyOpenPicker();
    if (!openRef) throw new Error('native open picker returned no document ref');
    await openedSession.open(openRef);
    const openedSnapshot = openedStore.getSnapshot();
    verifySmokeSnapshot(openedSnapshot, { rectX: 108, rectY: 136 });

    return {
      saveAsRefName: savedRef.name,
      saveDefaultName: picker.saveOptions[0]?.defaultName ?? '',
      openRefName: openRef.name,
      objectCount: openedSnapshot.objects.size,
      zOrder: openedSnapshot.z.join(','),
      rectPosition: rectPosition(openedSnapshot),
    };
  } finally {
    session.destroy();
    store.destroy();
    openedSession.destroy();
    openedStore.destroy();
  }
}

class DeterministicPickerBridge implements NativeFileBridge {
  readonly saveOptions: NativeSaveFileOptions[] = [];
  readonly openOptions: NativeOpenFileOptions[] = [];

  constructor(
    private readonly bridge: NativeFileBridge,
    private readonly fixturePath: string,
  ) {}

  readTextFile(path: string): Promise<string> {
    return this.bridge.readTextFile(path);
  }

  writeTextFile(path: string, contents: string): Promise<void> {
    return this.bridge.writeTextFile(path, contents);
  }

  async pickSaveFile(options: NativeSaveFileOptions): Promise<string> {
    this.saveOptions.push(options);
    return this.fixturePath;
  }

  async pickOpenFile(options: NativeOpenFileOptions): Promise<string> {
    this.openOptions.push(options);
    return this.fixturePath;
  }

  verifySavePicker(): void {
    if (this.saveOptions.length !== 1) {
      throw new Error(`expected one native save picker call, got ${this.saveOptions.length}`);
    }
    const [options] = this.saveOptions;
    if (options.defaultName !== 'Tauri Session Smoke.topos') {
      throw new Error(`unexpected native save default name: ${options.defaultName}`);
    }
    verifyToposFilter(options.filters);
  }

  verifyOpenPicker(): void {
    if (this.openOptions.length !== 1) {
      throw new Error(`expected one native open picker call, got ${this.openOptions.length}`);
    }
    verifyToposFilter(this.openOptions[0]?.filters ?? []);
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

function verifySmokeSnapshot(snapshot: Snapshot, expected: { rectX?: number; rectY?: number } = {}): void {
  if (snapshot.objects.size !== 2) throw new Error(`expected 2 objects, got ${snapshot.objects.size}`);
  if (snapshot.z.join(',') !== 'tauri-smoke-text,tauri-smoke-rect') {
    throw new Error(`unexpected z order: ${snapshot.z.join(',')}`);
  }

  const text = snapshot.objects.get('tauri-smoke-text');
  const rect = snapshot.objects.get('tauri-smoke-rect');
  if (text?.type !== 'text') throw new Error('smoke text object missing after roundtrip');
  if (rect?.type !== 'rect') throw new Error('smoke rect object missing after roundtrip');
  if (expected.rectX != null && rect.x !== expected.rectX) {
    throw new Error(`unexpected smoke rect x after roundtrip: ${rect.x}`);
  }
  if (expected.rectY != null && rect.y !== expected.rectY) {
    throw new Error(`unexpected smoke rect y after roundtrip: ${rect.y}`);
  }
}

function verifyToposFilter(filters: NativeFileFilter[]): void {
  if (filters.length !== 1) throw new Error(`expected one Topos file filter, got ${filters.length}`);
  const [filter] = filters;
  if (filter.name !== TOPOS_FILE_FILTER.name || filter.extensions.join(',') !== TOPOS_FILE_FILTER.extensions.join(',')) {
    throw new Error('native picker did not use the Topos document filter');
  }
}

function rectPosition(snapshot: Snapshot): string {
  const rect = snapshot.objects.get('tauri-smoke-rect');
  if (rect?.type !== 'rect') return 'missing';
  return `${rect.x},${rect.y}`;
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
        'DocumentSession.saveAs creates a document through NativeDocumentRepository',
        'DocumentSession.save updates the same native document ref after a command-layer mutation',
        'DocumentSession.open loads the same native document through NativeDocumentRepository',
      ],
      evidence: input.evidence,
      ...(input.error ? { error: input.error } : {}),
    },
  };
}

function formatSmokeError(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
