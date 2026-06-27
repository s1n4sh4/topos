import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { getTesseraRoot, TESSERA_ROOT_ID, type TesseraRootDocument } from '../src/ui/rootElement';

function fakeDocument(root: HTMLElement | null): TesseraRootDocument {
  return {
    getElementById(id: string): HTMLElement | null {
      return id === TESSERA_ROOT_ID ? root : null;
    },
  };
}

test('getTesseraRoot resolves the app mount element by stable id', () => {
  const root = { id: TESSERA_ROOT_ID } as HTMLElement;
  assert.equal(getTesseraRoot(fakeDocument(root)), root);
});

test('getTesseraRoot throws a clear error when the mount element is missing', () => {
  let thrown: unknown;
  try {
    getTesseraRoot(fakeDocument(null));
  } catch (err) {
    thrown = err;
  }
  assert.ok(thrown instanceof Error);
  assert.equal(thrown.message, '#root not found');
});
