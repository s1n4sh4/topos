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
export const TAURI_BRIDGE_SMOKE_MODE_ENV = 'VITE_TOPOS_TAURI_BRIDGE_SMOKE_MODE';
export const TAURI_BRIDGE_SMOKE_RUNTIME_TARGET_ENV = 'VITE_TOPOS_TAURI_BRIDGE_SMOKE_RUNTIME_TARGET';
export const TAURI_BRIDGE_SMOKE_RUNNER = 'topos-tauri-native-bridge-startup-smoke';
export const TAURI_BRIDGE_SMOKE_DEV_MODE = 'tauri-dev-startup';
export const TAURI_BRIDGE_SMOKE_BUNDLE_MODE = 'tauri-release-bundle-startup';
export const TAURI_BRIDGE_SMOKE_DEV_RUNTIME = 'tauri://localhost launched by npm run tauri:dev';
export const TAURI_BRIDGE_SMOKE_BUNDLE_RUNTIME = 'Topos.app release bundle executable';

export type TauriBridgeSmokeRunnerMode =
  | typeof TAURI_BRIDGE_SMOKE_DEV_MODE
  | typeof TAURI_BRIDGE_SMOKE_BUNDLE_MODE;

export interface TauriBridgeSmokeEnv {
  VITE_TOPOS_TAURI_BRIDGE_SMOKE_RESULT_PATH?: string;
  VITE_TOPOS_TAURI_BRIDGE_SMOKE_COMMIT?: string;
  VITE_TOPOS_TAURI_BRIDGE_SMOKE_MODE?: string;
  VITE_TOPOS_TAURI_BRIDGE_SMOKE_RUNTIME_TARGET?: string;
}

export interface TauriBridgeSmokeConfig {
  resultPath: string;
  commit: string;
  runnerMode: TauriBridgeSmokeRunnerMode;
  runtimeTarget: string;
}

export interface TauriBridgeSmokeResult {
  schemaVersion: 1;
  runner: {
    name: typeof TAURI_BRIDGE_SMOKE_RUNNER;
    mode: TauriBridgeSmokeRunnerMode;
    devServerUrl: string;
    runtimeTarget: string;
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
  initialDisplayName: string;
  initialDirty: boolean;
  dirtyAfterMutation: boolean;
  cleanAfterSaveAs: boolean;
  cleanAfterSave: boolean;
  saveAsRefName: string;
  saveDefaultName: string;
  openRefName: string;
  objectCount: number;
  zOrder: string;
  rectPosition: string;
  legacyOpenRefName: string;
  invalidOpenPreservedRectPosition: string;
  canceledSavePreservedContents: boolean;
  canceledOpenPreservedSnapshot: boolean;
}

export function tauriBridgeSmokeConfigFromEnv(env: TauriBridgeSmokeEnv): TauriBridgeSmokeConfig | null {
  const resultPath = env.VITE_TOPOS_TAURI_BRIDGE_SMOKE_RESULT_PATH?.trim();
  if (!resultPath) return null;
  const commit = env.VITE_TOPOS_TAURI_BRIDGE_SMOKE_COMMIT?.trim() || 'unknown';
  const runnerMode = parseRunnerMode(env.VITE_TOPOS_TAURI_BRIDGE_SMOKE_MODE);
  const runtimeTarget =
    env.VITE_TOPOS_TAURI_BRIDGE_SMOKE_RUNTIME_TARGET?.trim() ||
    defaultRuntimeTargetForMode(runnerMode);
  return { resultPath, commit, runnerMode, runtimeTarget };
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
      config,
      evidence: [
        `Tauri bridge startup smoke ran after @tauri-apps/api/core.isTauri() and bootstrapToposTauriApp installed the native bridge.`,
        `Tauri bridge startup smoke runner mode ${config.runnerMode} targeted ${config.runtimeTarget}.`,
        `Native bridge wrote and read ${fixturePath} through the Tauri read/write command adapter.`,
        `Round-tripped Topos document preserved object count ${snapshot.objects.size} and z-order ${snapshot.z.join(',')}.`,
        `New document starts as ${sessionSummary.initialDisplayName} with dirty=${sessionSummary.initialDirty}, then a command-layer mutation sets dirty=${sessionSummary.dirtyAfterMutation}.`,
        `DocumentSession.saveAs used native default name ${sessionSummary.saveDefaultName} and returned ${sessionSummary.saveAsRefName}.`,
        `Save As writes a .topos file and marks the session clean=${sessionSummary.cleanAfterSaveAs}.`,
        `DocumentSession.save and DocumentSession.open round-tripped through NativeDocumentRepository with clean=${sessionSummary.cleanAfterSave}, object count ${sessionSummary.objectCount}, z-order ${sessionSummary.zOrder}, and rect position ${sessionSummary.rectPosition}.`,
        `Open still accepts legacy .tessera files through NativeDocumentRepository: ${sessionSummary.legacyOpenRefName}.`,
        `Open validates a .topos file before replacing the scene; invalid open preserved rect position ${sessionSummary.invalidOpenPreservedRectPosition}.`,
        `Native picker cancellation leaves the current dirty document intact and does not overwrite the saved file: saveCanceledPreserved=${sessionSummary.canceledSavePreservedContents}, openCanceledPreserved=${sessionSummary.canceledOpenPreservedSnapshot}.`,
      ],
    });
    await bridge.writeTextFile(config.resultPath, `${JSON.stringify(result, null, 2)}\n`);
    return result;
  } catch (err) {
    const result = createSmokeResult({
      status: 'failed',
      fixturePath,
      config,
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
  const invalidPath = fixturePath.replace(/\.topos$/, '-invalid.topos');
  const legacyPath = fixturePath.replace(/\.topos$/, '.tessera');

  try {
    await store.ready;
    await openedStore.ready;
    session.replaceWithSnapshot(null, createSmokeSnapshot());
    const initialState = session.getState();
    if (initialState.displayName !== 'Untitled.topos') {
      throw new Error(`unexpected initial document name: ${initialState.displayName}`);
    }
    if (initialState.dirty) {
      throw new Error('new document should start clean before model mutation');
    }

    dispatcher.dispatch({ kind: 'moveObjects', ids: ['tauri-smoke-text'], dx: 0, dy: 0 });
    if (session.getState().dirty) {
      throw new Error('no-op command unexpectedly dirtied the new document');
    }
    dispatcher.dispatch({ kind: 'moveObjects', ids: ['tauri-smoke-text'], dx: 4, dy: 0 });
    if (!session.getState().dirty) {
      throw new Error('new document did not become dirty after command-layer mutation');
    }
    dispatcher.dispatch({ kind: 'moveObjects', ids: ['tauri-smoke-text'], dx: -4, dy: 0 });

    const savedRef = await session.saveAs('Tauri Session Smoke');
    picker.verifySavePickerAt(0, 'Tauri Session Smoke.topos');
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
    picker.verifyOpenPickerAt(0);
    if (!openRef) throw new Error('native open picker returned no document ref');
    await openedSession.open(openRef);
    const openedSnapshot = openedStore.getSnapshot();
    verifySmokeSnapshot(openedSnapshot, { rectX: 108, rectY: 136 });

    const savedContents = await bridge.readTextFile(fixturePath);
    picker.savePath = null;
    await expectRejected(() => session.saveAs('Canceled Session Smoke'), 'save cancellation should reject');
    picker.verifySavePickerAt(1, 'Canceled Session Smoke.topos');
    const afterCanceledSave = await bridge.readTextFile(fixturePath);
    if (afterCanceledSave !== savedContents) {
      throw new Error('native save cancellation changed the saved document contents');
    }

    picker.openPath = null;
    const canceledOpenRef = await repository.pickOpenRef();
    picker.verifyOpenPickerAt(1);
    if (canceledOpenRef !== null) {
      throw new Error('native open cancellation returned a document ref');
    }
    const canceledOpenPreservedSnapshot = rectPosition(openedStore.getSnapshot()) === '108,136';

    await bridge.writeTextFile(invalidPath, '{"format":"topos.scene","version":1,"objects":[],"z":["missing"]}\n');
    picker.openPath = invalidPath;
    const invalidRef = await repository.pickOpenRef();
    picker.verifyOpenPickerAt(2);
    if (!invalidRef) throw new Error('invalid fixture open picker returned no document ref');
    await expectRejected(() => openedSession.open(invalidRef), 'invalid open should reject');
    const invalidOpenPreservedRectPosition = rectPosition(openedStore.getSnapshot());
    if (invalidOpenPreservedRectPosition !== '108,136') {
      throw new Error(`invalid open replaced the current scene: ${invalidOpenPreservedRectPosition}`);
    }

    const legacyContents = savedContents.replace('"format": "topos.scene"', '"format": "tessera.scene"');
    await bridge.writeTextFile(legacyPath, legacyContents);
    picker.openPath = legacyPath;
    const legacyRef = await repository.pickOpenRef();
    picker.verifyOpenPickerAt(3);
    if (!legacyRef) throw new Error('legacy fixture open picker returned no document ref');
    await openedSession.open(legacyRef);
    verifySmokeSnapshot(openedStore.getSnapshot(), { rectX: 108, rectY: 136 });

    return {
      initialDisplayName: initialState.displayName,
      initialDirty: initialState.dirty,
      dirtyAfterMutation: true,
      cleanAfterSaveAs: !session.getState().dirty,
      cleanAfterSave: !session.getState().dirty,
      saveAsRefName: savedRef.name,
      saveDefaultName: picker.saveOptions[0]?.defaultName ?? '',
      openRefName: openRef.name,
      objectCount: openedSnapshot.objects.size,
      zOrder: openedSnapshot.z.join(','),
      rectPosition: rectPosition(openedSnapshot),
      legacyOpenRefName: legacyRef.name,
      invalidOpenPreservedRectPosition,
      canceledSavePreservedContents: afterCanceledSave === savedContents,
      canceledOpenPreservedSnapshot,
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
  savePath: string | null;
  openPath: string | null;

  constructor(
    private readonly bridge: NativeFileBridge,
    fixturePath: string,
  ) {
    this.savePath = fixturePath;
    this.openPath = fixturePath;
  }

  readTextFile(path: string): Promise<string> {
    return this.bridge.readTextFile(path);
  }

  writeTextFile(path: string, contents: string): Promise<void> {
    return this.bridge.writeTextFile(path, contents);
  }

  async pickSaveFile(options: NativeSaveFileOptions): Promise<string | null> {
    this.saveOptions.push(options);
    return this.savePath;
  }

  async pickOpenFile(options: NativeOpenFileOptions): Promise<string | null> {
    this.openOptions.push(options);
    return this.openPath;
  }

  verifySavePickerAt(index: number, defaultName: string): void {
    const options = this.saveOptions[index];
    if (!options) {
      throw new Error(`expected native save picker call at ${index}, got ${this.saveOptions.length}`);
    }
    if (options.defaultName !== defaultName) {
      throw new Error(`unexpected native save default name: ${options.defaultName}`);
    }
    verifyToposFilter(options.filters);
  }

  verifyOpenPickerAt(index: number): void {
    const options = this.openOptions[index];
    if (!options) {
      throw new Error(`expected native open picker call at ${index}, got ${this.openOptions.length}`);
    }
    verifyToposFilter(options.filters);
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

async function expectRejected(fn: () => Promise<unknown>, message: string): Promise<void> {
  try {
    await fn();
  } catch {
    return;
  }
  throw new Error(message);
}

function fixturePathFromResultPath(resultPath: string): string {
  return resultPath.replace(/(?:\.json)?$/, '.topos');
}

function createSmokeResult(input: {
  status: 'passed' | 'failed';
  fixturePath: string;
  config: TauriBridgeSmokeConfig;
  evidence: string[];
  error?: string;
}): TauriBridgeSmokeResult {
  return {
    schemaVersion: 1,
    runner: {
      name: TAURI_BRIDGE_SMOKE_RUNNER,
      mode: input.config.runnerMode,
      devServerUrl: input.config.runtimeTarget,
      runtimeTarget: input.config.runtimeTarget,
      commit: input.config.commit,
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
        'native save picker cancellation rejects without overwriting the saved file',
        'native open picker cancellation leaves the current document snapshot unchanged',
        'invalid open validates before replacing the current scene',
        'legacy .tessera documents open through the native repository path',
      ],
      evidence: input.evidence,
      ...(input.error ? { error: input.error } : {}),
    },
  };
}

function formatSmokeError(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function parseRunnerMode(value: string | undefined): TauriBridgeSmokeRunnerMode {
  const mode = value?.trim();
  if (mode === TAURI_BRIDGE_SMOKE_BUNDLE_MODE) return TAURI_BRIDGE_SMOKE_BUNDLE_MODE;
  return TAURI_BRIDGE_SMOKE_DEV_MODE;
}

function defaultRuntimeTargetForMode(mode: TauriBridgeSmokeRunnerMode): string {
  return mode === TAURI_BRIDGE_SMOKE_BUNDLE_MODE
    ? TAURI_BRIDGE_SMOKE_BUNDLE_RUNTIME
    : TAURI_BRIDGE_SMOKE_DEV_RUNTIME;
}
