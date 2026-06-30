import './index.css';
import 'katex/dist/katex.min.css';
import { mountToposApp } from './ui/mountApp';
import { bootstrapToposTauriApp } from './platform/tauriBootstrap';

async function mountToposRuntimeApp(): Promise<void> {
  const { invoke, isTauri } = await import('@tauri-apps/api/core');
  if (!isTauri()) {
    mountToposApp();
    return;
  }

  const { open, save } = await import('@tauri-apps/plugin-dialog');

  bootstrapToposTauriApp({
    deps: {
      commands: { invoke },
      dialogs: { open, save },
    },
  });
}

void mountToposRuntimeApp().catch((err: unknown) => {
  console.error('Failed to mount Topos', err);
});
