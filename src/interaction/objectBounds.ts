import type { BBox, Obj } from '../model/types';
import { textContentFromDoc } from '../model/textContent';
import { getMeasuredSize } from '../geometry/measure';

const TEXT_LINE_HEIGHT = 20; // px per line (fontSize 14 * 1.4 ~= 19.6)
const TEXT_PADDING = 16; // 8px top + 8px bottom

// Bounding box in world units for hit-test + marquee. Text/formula objects use
// measured DOM size when available, with deterministic estimates before first
// render measurement.
export function objBBox(obj: Obj): BBox {
  switch (obj.type) {
    case 'rect':
    case 'ellipse':
      return { x: obj.x, y: obj.y, w: obj.w, h: obj.h };
    case 'text': {
      const m = getMeasuredSize(obj.id);
      if (m) return { x: obj.x, y: obj.y, w: m.w, h: m.h };
      const text = textContentFromDoc(obj.content);
      const lines = Math.max(1, text.split('\n').length);
      return { x: obj.x, y: obj.y, w: obj.w, h: lines * TEXT_LINE_HEIGHT + TEXT_PADDING };
    }
    case 'formula': {
      const m = getMeasuredSize(obj.id);
      return { x: obj.x, y: obj.y, w: m?.w ?? obj.w, h: m?.h ?? 56 };
    }
    case 'line':
    case 'arrow': {
      const minX = Math.min(obj.x1, obj.x2);
      const minY = Math.min(obj.y1, obj.y2);
      return {
        x: minX,
        y: minY,
        w: Math.max(1, Math.abs(obj.x2 - obj.x1)),
        h: Math.max(1, Math.abs(obj.y2 - obj.y1)),
      };
    }
  }
}
