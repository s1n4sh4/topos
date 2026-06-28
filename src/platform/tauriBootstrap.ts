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
  root?: HTMLElement;
  mount?: (root?: HTMLElement) => Mounted;
}

export interface TauriAppBootstrapResult<Mounted> {
  bridge: NativeFileBridge;
  mounted: Mounted;
}

export function bootstrapToposTauriApp<Mounted = ReturnType<typeof mountToposApp>>(
  options: TauriAppBootstrapOptions<Mounted>,
): TauriAppBootstrapResult<Mounted> {
  const host = options.host ?? (globalThis as RuntimeDocumentRepositoryHost);
  const bridge = installTauriNativeFileBridge(options.deps, host);
  const mount = options.mount ?? (mountToposApp as (root?: HTMLElement) => Mounted);
  return {
    bridge,
    mounted: mount(options.root),
  };
}

export const bootstrapTesseraTauriApp = bootstrapToposTauriApp;
