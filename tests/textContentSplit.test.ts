import { test } from 'node:test';
import { equal, ok } from 'node:assert/strict';
import { splitTextContent, textContentFromDoc, textDocFromString } from '../src/model/textContent';

test('splitTextContent separates the first paragraph from the remaining text', () => {
  const split = splitTextContent(textDocFromString('Alpha\nBeta\nGamma'));

  ok(split);
  equal(textContentFromDoc(split.first), 'Alpha');
  equal(textContentFromDoc(split.second), 'Beta\nGamma');
});

test('splitTextContent rejects single or empty-side text blocks', () => {
  equal(splitTextContent(textDocFromString('Alpha')), null);
  equal(splitTextContent(textDocFromString('\nBeta')), null);
  equal(splitTextContent(textDocFromString('Alpha\n')), null);
});
