import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import './index.css';
import 'katex/dist/katex.min.css';

const root = document.getElementById('root');
if (!root) throw new Error('#root not found');

createRoot(root).render(<App />);
