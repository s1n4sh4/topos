import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const env = (globalThis as typeof globalThis & { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  define: {
    __TOPOS_TAURI_BRIDGE_SMOKE_RESULT_PATH__: JSON.stringify(
      env.VITE_TOPOS_TAURI_BRIDGE_SMOKE_RESULT_PATH ?? '',
    ),
    __TOPOS_TAURI_BRIDGE_SMOKE_COMMIT__: JSON.stringify(env.VITE_TOPOS_TAURI_BRIDGE_SMOKE_COMMIT ?? ''),
    __TOPOS_TAURI_BRIDGE_SMOKE_MODE__: JSON.stringify(env.VITE_TOPOS_TAURI_BRIDGE_SMOKE_MODE ?? ''),
    __TOPOS_TAURI_BRIDGE_SMOKE_RUNTIME_TARGET__: JSON.stringify(
      env.VITE_TOPOS_TAURI_BRIDGE_SMOKE_RUNTIME_TARGET ?? '',
    ),
  },
});
