import { createRoot, type Root } from 'react-dom/client';
import { App } from './App';
import { getToposRoot } from './rootElement';

export function mountToposApp(root: HTMLElement = getToposRoot()): Root {
  const reactRoot = createRoot(root);
  reactRoot.render(<App />);
  return reactRoot;
}

export const mountTesseraApp = mountToposApp;
