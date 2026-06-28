import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { getToposRoot, TOPOS_ROOT_ID, type ToposRootDocument } from '../src/ui/rootElement';

function fakeDocument(root: HTMLElement | null): ToposRootDocument {
  return {
    getElementById(id: string): HTMLElement | null {
      return id === TOPOS_ROOT_ID ? root : null;
    },
  };
}

test('getToposRoot resolves the app mount element by stable id', () => {
  const root = { id: TOPOS_ROOT_ID } as HTMLElement;
  assert.equal(getToposRoot(fakeDocument(root)), root);
});

test('getToposRoot throws a clear error when the mount element is missing', () => {
  let thrown: unknown;
  try {
    getToposRoot(fakeDocument(null));
  } catch (err) {
    thrown = err;
  }
  assert.ok(thrown instanceof Error);
  assert.equal(thrown.message, '#root not found');
});
