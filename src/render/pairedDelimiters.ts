import { TextSelection, type Transaction } from '@tiptap/pm/state';
import type { Node as PMNode } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';

export type PairedDelimiter = '$' | '*';

export interface TextRange {
  from: number;
  to: number;
}

export type PairedDelimiterAction =
  | { kind: 'insertEmptyPair'; delimiter: PairedDelimiter }
  | { kind: 'upgradeEmptyPair'; delimiter: PairedDelimiter }
  | { kind: 'skipClosingDelimiter'; delimiter: PairedDelimiter }
  | { kind: 'wrapSelection'; delimiter: PairedDelimiter }
  | { kind: 'upgradeWrappedSelection'; delimiter: PairedDelimiter };

export interface PairedDelimiterEdit {
  text: string;
  selection: TextRange;
}

export function isPairedDelimiterKey(event: KeyboardEvent): event is KeyboardEvent & { key: PairedDelimiter } {
  return (event.key === '$' || event.key === '*') && !event.altKey && !event.ctrlKey && !event.metaKey;
}

export function decidePairedDelimiterAction(
  text: string,
  selection: TextRange,
  delimiter: PairedDelimiter,
): PairedDelimiterAction {
  const { from, to } = normalizeRange(selection, text.length);
  const before = text.charAt(from - 1);
  const beforeBefore = text.charAt(from - 2);
  const after = text.charAt(to);
  const afterAfter = text.charAt(to + 1);
  const hasSinglePairAroundSelection =
    before === delimiter && after === delimiter && beforeBefore !== delimiter && afterAfter !== delimiter;

  if (from !== to) {
    if (hasSinglePairAroundSelection) return { kind: 'upgradeWrappedSelection', delimiter };
    return { kind: 'wrapSelection', delimiter };
  }

  if (hasSinglePairAroundSelection) return { kind: 'upgradeEmptyPair', delimiter };
  if (after === delimiter) return { kind: 'skipClosingDelimiter', delimiter };
  return { kind: 'insertEmptyPair', delimiter };
}

export function applyPairedDelimiterAction(
  text: string,
  selection: TextRange,
  action: PairedDelimiterAction,
): PairedDelimiterEdit {
  const range = normalizeRange(selection, text.length);
  const { delimiter } = action;

  switch (action.kind) {
    case 'insertEmptyPair': {
      const next = `${text.slice(0, range.from)}${delimiter}${delimiter}${text.slice(range.to)}`;
      const cursor = range.from + 1;
      return { text: next, selection: { from: cursor, to: cursor } };
    }
    case 'upgradeEmptyPair': {
      const start = Math.max(0, range.from - 1);
      const end = Math.min(text.length, range.from + 1);
      const next = `${text.slice(0, start)}${delimiter.repeat(4)}${text.slice(end)}`;
      const cursor = start + 2;
      return { text: next, selection: { from: cursor, to: cursor } };
    }
    case 'skipClosingDelimiter': {
      const cursor = Math.min(text.length, range.from + 1);
      return { text, selection: { from: cursor, to: cursor } };
    }
    case 'wrapSelection': {
      const next = `${text.slice(0, range.from)}${delimiter}${text.slice(range.from, range.to)}${delimiter}${text.slice(range.to)}`;
      return { text: next, selection: { from: range.from + 1, to: range.to + 1 } };
    }
    case 'upgradeWrappedSelection': {
      const start = Math.max(0, range.from - 1);
      const end = Math.min(text.length, range.to + 1);
      const next = `${text.slice(0, start)}${delimiter.repeat(2)}${text.slice(range.from, range.to)}${delimiter.repeat(2)}${text.slice(end)}`;
      return { text: next, selection: { from: range.from + 1, to: range.to + 1 } };
    }
  }
}

export function applyPairedDelimiter(text: string, selection: TextRange, delimiter: PairedDelimiter): PairedDelimiterEdit {
  return applyPairedDelimiterAction(text, selection, decidePairedDelimiterAction(text, selection, delimiter));
}

export function handlePairedDelimiterKey(view: EditorView, event: KeyboardEvent): boolean {
  if (!isPairedDelimiterKey(event) || event.isComposing) return false;

  const { state } = view;
  const { selection } = state;
  const range = domSelectionRange(view) ?? selection;
  if (!applyPairedDelimiterToView(view, range.from, range.to, event.key)) return false;
  event.preventDefault();
  return true;
}

export function handlePairedDelimiterTextInput(view: EditorView, _from: number, _to: number, text: string): boolean {
  if (text !== '$' && text !== '*') return false;
  const { selection } = view.state;
  return applyPairedDelimiterToView(view, selection.from, selection.to, text);
}

export function handlePairedDelimiterBeforeInput(view: EditorView, event: Event): boolean {
  if (!(event instanceof InputEvent) || event.inputType !== 'insertText') return false;
  if (event.data !== '$' && event.data !== '*') return false;

  const range = domSelectionRange(view) ?? view.state.selection;
  event.preventDefault();
  return applyPairedDelimiterToView(view, range.from, range.to, event.data);
}

function applyPairedDelimiterToView(view: EditorView, from: number, to: number, delimiter: PairedDelimiter): boolean {
  const { state } = view;
  const $from = state.doc.resolve(from);
  const $to = state.doc.resolve(to);
  if (!$from.sameParent($to) || !$from.parent.isTextblock) return false;

  const blockStart = $from.start();
  const blockText = textblockText($from.parent);
  const localRange = { from: from - blockStart, to: to - blockStart };
  const action = decidePairedDelimiterAction(blockText, localRange, delimiter);

  const tr = state.tr;
  applyActionToTransaction(tr, action, from, to);
  view.dispatch(tr);
  return true;
}

function applyActionToTransaction(
  tr: Transaction,
  action: PairedDelimiterAction,
  from: number,
  to: number,
): void {
  const { delimiter } = action;

  switch (action.kind) {
    case 'insertEmptyPair':
      tr.insertText(`${delimiter}${delimiter}`, from, to);
      tr.setSelection(TextSelection.create(tr.doc, from + 1));
      return;
    case 'upgradeEmptyPair':
      tr.insertText(delimiter.repeat(4), from - 1, from + 1);
      tr.setSelection(TextSelection.create(tr.doc, from + 1));
      return;
    case 'skipClosingDelimiter':
      tr.setSelection(TextSelection.create(tr.doc, from + 1));
      return;
    case 'wrapSelection':
      tr.insertText(delimiter, to);
      tr.insertText(delimiter, from);
      tr.setSelection(TextSelection.create(tr.doc, from + 1, to + 1));
      return;
    case 'upgradeWrappedSelection':
      tr.insertText(delimiter, to + 1);
      tr.insertText(delimiter, from - 1);
      tr.setSelection(TextSelection.create(tr.doc, from + 1, to + 1));
      return;
  }
}

function textblockText(node: PMNode): string {
  return node.textBetween(0, node.content.size, '\n', '\n');
}

function domSelectionRange(view: EditorView): TextRange | null {
  const selection = view.dom.ownerDocument.getSelection();
  if (!selection || selection.rangeCount === 0) return null;

  const range = selection.getRangeAt(0);
  if (!view.dom.contains(range.startContainer) || !view.dom.contains(range.endContainer)) return null;

  const from = view.posAtDOM(range.startContainer, range.startOffset);
  const to = view.posAtDOM(range.endContainer, range.endOffset);
  return normalizeRange({ from, to }, view.state.doc.content.size);
}

function normalizeRange(range: TextRange, textLength: number): TextRange {
  const from = clamp(Math.min(range.from, range.to), 0, textLength);
  const to = clamp(Math.max(range.from, range.to), 0, textLength);
  return { from, to };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
