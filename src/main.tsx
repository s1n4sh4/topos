import './index.css';
import 'katex/dist/katex.min.css';
import { mountToposApp } from './ui/mountApp';
import { bootstrapToposTauriApp } from './platform/tauriBootstrap';
import {
  runTauriBridgeStartupSmoke,
  tauriBridgeSmokeConfigFromEnv,
} from './platform/tauriBridgeSmoke';

async function mountToposRuntimeApp(): Promise<void> {
  const { invoke, isTauri } = await import('@tauri-apps/api/core');
  if (!isTauri()) {
    mountToposApp();
    return;
  }

  const { open, save } = await import('@tauri-apps/plugin-dialog');

  const app = bootstrapToposTauriApp({
    deps: {
      commands: { invoke },
      dialogs: { open, save },
    },
  });
  const smokeConfig = tauriBridgeSmokeConfigFromEnv({
    VITE_TOPOS_TAURI_BRIDGE_SMOKE_RESULT_PATH: __TOPOS_TAURI_BRIDGE_SMOKE_RESULT_PATH__,
    VITE_TOPOS_TAURI_BRIDGE_SMOKE_COMMIT: __TOPOS_TAURI_BRIDGE_SMOKE_COMMIT__,
    VITE_TOPOS_TAURI_BRIDGE_SMOKE_MODE: __TOPOS_TAURI_BRIDGE_SMOKE_MODE__,
    VITE_TOPOS_TAURI_BRIDGE_SMOKE_RUNTIME_TARGET: __TOPOS_TAURI_BRIDGE_SMOKE_RUNTIME_TARGET__,
  });
  if (smokeConfig) {
    void runTauriBridgeStartupSmoke(app.bridge, smokeConfig).catch((err: unknown) => {
      console.error('Failed to run Tauri native bridge smoke', err);
    });
  }
}

void mountToposRuntimeApp().catch((err: unknown) => {
  console.error('Failed to mount Topos', err);
});
