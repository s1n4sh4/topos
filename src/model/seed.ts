import { nanoid } from 'nanoid';
import type { Obj } from './types';
import { textDocFromString } from './textContent';

// Hardcoded seed so selection/drag/edit can be tested before content types are
// fully built. The store only calls this when both the objects map and the z
// array are empty, so reloading a persisted doc never duplicates.
export function createSeedObjects(): Obj[] {
  return [
    {
      id: nanoid(),
      type: 'text',
      x: 120,
      y: 70,
      w: 320,
      content: textDocFromString(
        'Tessera\n' +
          'Double-click empty space to add text.\n' +
          'Double-click (or press Enter on) a text/formula to edit it.\n' +
          'While editing, type $E=mc^2$ for inline math or $$\\int_0^1 x^2\\,dx$$ for display math.\n' +
          'While editing, use the toolbar for bold / italic / headings / lists.\n' +
          'Select something and drag its handles to resize.\n' +
          'Drag to move, shift-click to multi-select; ] / [ change z-order; Ctrl/Cmd+G groups.\n' +
          'Space-drag or scroll to pan, ctrl/cmd+scroll or pinch to zoom.',
      ),
    },
    {
      id: nanoid(),
      type: 'rect',
      x: 160,
      y: 230,
      w: 180,
      h: 110,
      stroke: '#3b82f6',
      fill: '#dbeafe',
    },
    {
      id: nanoid(),
      type: 'arrow',
      x1: 260,
      y1: 380,
      x2: 430,
      y2: 300,
      stroke: '#ef4444',
    },
    {
      id: nanoid(),
      type: 'formula',
      x: 520,
      y: 90,
      w: 260,
      // Double-click to edit the raw LaTeX.
      latex: '\\int_0^1 x^2 \\, dx = \\frac{1}{3}',
    },
  ];
}
