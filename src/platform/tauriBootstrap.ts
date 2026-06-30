import type { NativeFileBridge } from './nativeDocumentRepository';
import type { RuntimeDocumentRepositoryHost } from './runtimeDocumentRepository';
import {
  installTauriNativeFileBridge,
  type TauriNativeFileBridgeDependencies,
} from './tauriNativeFileBridge';
import { mountToposApp } from '../ui/mountApp';

export interface TauriAppBootstrapOptions<Mounted> {
  deps: TauriNativeFileBridgeDependencies;
  host?: RuntimeDocumentRepositoryHost;
  document?: Pick<Document, 'documentElement'> | null;
  root?: HTMLElement;
  mount?: (root?: HTMLElement) => Mounted;
}

export interface TauriAppBootstrapResult<Mounted> {
  bridge: NativeFileBridge;
  mounted: Mounted;
}

export function markToposTauriRuntime(
  documentRef: Pick<Document, 'documentElement'> | null =
    typeof document === 'undefined' ? null : document,
): void {
  if (!documentRef) return;
  documentRef.documentElement.dataset.toposRuntime = 'tauri';
}

export function bootstrapToposTauriApp<Mounted = ReturnType<typeof mountToposApp>>(
  options: TauriAppBootstrapOptions<Mounted>,
): TauriAppBootstrapResult<Mounted> {
  const host = options.host ?? (globalThis as RuntimeDocumentRepositoryHost);
  markToposTauriRuntime(
    options.document === undefined
      ? typeof document === 'undefined' ? null : document
      : options.document,
  );
  const bridge = installTauriNativeFileBridge(options.deps, host);
  const mount = options.mount ?? (mountToposApp as (root?: HTMLElement) => Mounted);
  return {
    bridge,
    mounted: mount(options.root),
  };
}

export const bootstrapTesseraTauriApp = bootstrapToposTauriApp;
