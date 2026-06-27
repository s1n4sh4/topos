import './index.css';
import 'katex/dist/katex.min.css';
import { invoke } from '@tauri-apps/api/core';
import { open, save } from '@tauri-apps/plugin-dialog';
import { bootstrapTesseraTauriApp } from './platform/tauriBootstrap';

bootstrapTesseraTauriApp({
  deps: {
    commands: { invoke },
    dialogs: { open, save },
  },
});
