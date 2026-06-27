import { createRoot, type Root } from 'react-dom/client';
import { App } from './App';
import { getTesseraRoot } from './rootElement';

export function mountTesseraApp(root: HTMLElement = getTesseraRoot()): Root {
  const reactRoot = createRoot(root);
  reactRoot.render(<App />);
  return reactRoot;
}
