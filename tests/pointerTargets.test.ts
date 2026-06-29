import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  isEditableTarget,
  isScreenPointInsideRect,
  objectIdFromPointerTarget,
} from '../src/interaction/pointerTargets';

class FakeElement extends EventTarget {
  readonly attributes: Map<string, string>;
  readonly closestBySelector: Map<string, FakeElement | null>;
  readonly tagName: string;
  readonly isContentEditable: boolean;

  constructor(options: {
    attributes?: ReadonlyArray<readonly [string, string]>;
    closestBySelector?: ReadonlyArray<readonly [string, FakeElement | null]>;
    tagName?: string;
    isContentEditable?: boolean;
  } = {}) {
    super();
    this.attributes = new Map(options.attributes ?? []);
    this.closestBySelector = new Map(options.closestBySelector ?? []);
    this.tagName = options.tagName ?? 'DIV';
    this.isContentEditable = options.isContentEditable ?? false;
  }

  closest(selector: string): FakeElement | null {
    return this.closestBySelector.get(selector) ?? null;
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }
}

test('objectIdFromPointerTarget prefers explicit content hit targets over object roots', () => {
  const content = new FakeElement({ attributes: [['data-hit-id', 'text-1']] });
  const root = new FakeElement({ attributes: [['data-id', 'outer-1']] });
  const target = new FakeElement({
    closestBySelector: [
      ["[data-hit-id]", content],
      ["[data-id]", root],
    ],
  });

  assert.equal(objectIdFromPointerTarget(target), 'text-1');
});

test('objectIdFromPointerTarget falls back to object roots and ignores non-elements', () => {
  const root = new FakeElement({ attributes: [['data-id', 'rect-1']] });
  const target = new FakeElement({
    closestBySelector: [
      ["[data-hit-id]", null],
      ["[data-id]", root],
    ],
  });

  assert.equal(objectIdFromPointerTarget(target), 'rect-1');
  assert.equal(objectIdFromPointerTarget(new EventTarget()), null);
  assert.equal(objectIdFromPointerTarget(null), null);
});

test('isEditableTarget covers native text inputs and editing surfaces only', () => {
  assert.equal(isEditableTarget(new FakeElement({ tagName: 'input' })), true);
  assert.equal(isEditableTarget(new FakeElement({ tagName: 'TEXTAREA' })), true);
  assert.equal(isEditableTarget(new FakeElement({ isContentEditable: true })), true);
  assert.equal(isEditableTarget(new FakeElement({ tagName: 'BUTTON' })), false);
  assert.equal(isEditableTarget(new EventTarget()), false);
});

test('isScreenPointInsideRect includes rect edges and rejects outside points', () => {
  const rect = { left: 10, top: 20, width: 100, height: 50 };
  assert.equal(isScreenPointInsideRect(rect, { sx: 10, sy: 20 }), true);
  assert.equal(isScreenPointInsideRect(rect, { sx: 110, sy: 70 }), true);
  assert.equal(isScreenPointInsideRect(rect, { sx: 9, sy: 20 }), false);
  assert.equal(isScreenPointInsideRect(rect, { sx: 110, sy: 71 }), false);
});
