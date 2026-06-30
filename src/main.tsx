import './index.css';
import 'katex/dist/katex.min.css';
import { mountToposApp } from './ui/mountApp';
import { bootstrapToposTauriApp } from './platform/tauriBootstrap';

interface TauriRuntimeHost {
  isTauri?: boolean;
}

function isTauriRuntime(host: TauriRuntimeHost): boolean {
  return host.isTauri === true;
}

async function mountToposRuntimeApp(host: TauriRuntimeHost = globalThis as TauriRuntimeHost): Promise<void> {
  if (!isTauriRuntime(host)) {
    mountToposApp();
    return;
  }

  const [{ invoke }, { open, save }] = await Promise.all([
    import('@tauri-apps/api/core'),
    import('@tauri-apps/plugin-dialog'),
  ]);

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
