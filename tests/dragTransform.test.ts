import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { dragTransformForElement } from '../src/interaction/useInteraction';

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
