import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  dragTransformForElement,
  dragTransformForPlan,
  dragTransformPlanForElement,
  lineDomGeometry,
  lineEndpointGeometry,
  resizeGeometry,
  resizeHandlePoint,
  sameBox,
} from '../src/interaction/transformGeometry';

function targetWithAdornment(adornment: boolean): { hasAttribute(name: string): boolean } {
  return {
    hasAttribute(name: string): boolean {
      return adornment && name === 'data-adornment-for';
    },
  };
}

test('drag transform keeps normal objects on the object hot path', () => {
  assert.equal(dragTransformForElement(targetWithAdornment(false), 70, 35), 'translate(70px, 35px)');
});

test('drag transform preserves endpoint handle centering while following body drag', () => {
  assert.equal(
    dragTransformForElement(targetWithAdornment(true), 70, 35),
    'translate(calc(-50% + 70px), calc(-50% + 35px))',
  );
});

test('drag transform preserves explicit resize handle corner offset', () => {
  const target = {
    hasAttribute(name: string): boolean {
      return name === 'data-adornment-for';
    },
    getAttribute(name: string): string | null {
      return name === 'data-drag-transform' ? 'translate(50%, -50%)' : null;
    },
  };

  assert.equal(
    dragTransformForElement(target, 70, 35),
    'translate(50%, -50%) translate(70px, 35px)',
  );
});

test('drag transform plans are reusable without rereading element attributes', () => {
  let getAttributeCalls = 0;
  let hasAttributeCalls = 0;
  const target = {
    hasAttribute(name: string): boolean {
      hasAttributeCalls += 1;
      return name === 'data-adornment-for';
    },
    getAttribute(name: string): string | null {
      getAttributeCalls += 1;
      return name === 'data-drag-transform' ? 'translate(-50%, 50%)' : null;
    },
  };

  const plan = dragTransformPlanForElement(target);

  assert.equal(getAttributeCalls, 1);
  assert.equal(hasAttributeCalls, 0);
  assert.equal(dragTransformForPlan(plan, 5, 8), 'translate(-50%, 50%) translate(5px, 8px)');
  assert.equal(dragTransformForPlan(plan, 9, 12), 'translate(-50%, 50%) translate(9px, 12px)');
  assert.equal(getAttributeCalls, 1);
  assert.equal(hasAttributeCalls, 0);
});

test('line endpoint geometry moves only the active endpoint', () => {
  const start = { x1: 10, y1: 20, x2: 60, y2: 80 };

  assert.deepEqual(lineEndpointGeometry({ endpoint: 'start', start }, 5, -10), {
    x1: 15,
    y1: 10,
    x2: 60,
    y2: 80,
  });
  assert.deepEqual(lineEndpointGeometry({ endpoint: 'end', start }, 5, -10), {
    x1: 10,
    y1: 20,
    x2: 65,
    y2: 70,
  });
});

test('line DOM geometry normalizes reversed endpoints for SVG local coordinates', () => {
  assert.deepEqual(lineDomGeometry({ x1: 80, y1: 90, x2: 20, y2: 30 }), {
    x: 20,
    y: 30,
    w: 60,
    h: 60,
    lx1: 60,
    ly1: 60,
    lx2: 0,
    ly2: 0,
  });
  assert.deepEqual(lineDomGeometry({ x1: 10, y1: 10, x2: 10, y2: 10 }), {
    x: 10,
    y: 10,
    w: 1,
    h: 1,
    lx1: 0,
    ly1: 0,
    lx2: 0,
    ly2: 0,
  });
});

test('resize geometry clamps each corner to the minimum box size', () => {
  const start = { x: 10, y: 20, w: 100, h: 80 };

  assert.deepEqual(resizeGeometry(start, 'nw', 95, 70), { x: 90, y: 80, w: 20, h: 20 });
  assert.deepEqual(resizeGeometry(start, 'se', -95, -70), { x: 10, y: 20, w: 20, h: 20 });
  assert.deepEqual(resizeGeometry(start, 'ne', 25, 10), { x: 10, y: 30, w: 125, h: 70 });
  assert.deepEqual(resizeGeometry(start, 'sw', -5, 15), { x: 5, y: 20, w: 105, h: 95 });
});

test('resize handle points and box equality use shared geometry helpers', () => {
  const box = { x: 10, y: 20, w: 100, h: 80 };

  assert.deepEqual(resizeHandlePoint(box, 'nw'), { x: 10, y: 20 });
  assert.deepEqual(resizeHandlePoint(box, 'ne'), { x: 110, y: 20 });
  assert.deepEqual(resizeHandlePoint(box, 'sw'), { x: 10, y: 100 });
  assert.deepEqual(resizeHandlePoint(box, 'se'), { x: 110, y: 100 });
  assert.equal(resizeHandlePoint(box, 'bad'), null);
  assert.equal(sameBox(box, { x: 10.1, y: 20.1, w: 99.9, h: 79.9 }, 0.5), true);
  assert.equal(sameBox(box, { x: 11, y: 20, w: 100, h: 80 }, 0.5), false);
});
