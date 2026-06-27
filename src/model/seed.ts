import { nanoid } from 'nanoid';
import type { Obj } from './types';
import { textDocFromString } from './textContent';

// Hardcoded seed so selection/drag can be tested before content types exist.
// The store only calls this when both the objects map and the z array are empty,
// so reloading a persisted doc never duplicates.
export function createSeedObjects(): Obj[] {
  return [
    {
      id: nanoid(),
      type: 'text',
      x: 120,
      y: 70,
      w: 300,
      content: textDocFromString(
        'Tessera — drag me, shift-click to multi-select,\nInline math: $E=mc^2$.\nSpace+drag or two-finger scroll to pan,\nctrl/cmd+scroll to zoom.',
      ),
    },
    {
      id: nanoid(),
      type: 'rect',
      x: 160,
      y: 200,
      w: 180,
      h: 110,
      stroke: '#3b82f6',
      fill: '#dbeafe',
    },
    {
      id: nanoid(),
      type: 'formula',
      x: 460,
      y: 180,
      w: 260,
      latex: String.raw`\int_0^1 x^2\,dx = \frac{1}{3}`,
    },
    {
      id: nanoid(),
      type: 'arrow',
      x1: 260,
      y1: 360,
      x2: 430,
      y2: 280,
      stroke: '#ef4444',
    },
  ];
}
