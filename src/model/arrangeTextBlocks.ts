import type { Id, Obj, TextContent } from './types';
import { textContentFromDoc } from './textContent';

type TextObj = Extract<Obj, { type: 'text' }>;

export interface TextBlockPlacement {
  id: Id;
  x: number;
  y: number;
  w: number;
}

interface TextBlockBox {
  obj: TextObj;
  x: number;
  y: number;
  w: number;
  h: number;
}

const NEARBY_PADDING = 180;
const ROW_GAP = 24;
const COLUMN_GAP = 32;
const MAX_ROWS_PER_COLUMN = 4;
const MIN_COLUMN_WIDTH = 240;
const MAX_COLUMN_WIDTH = 420;
const LINE_HEIGHT = 22;
const VERTICAL_PADDING = 18;
const AVERAGE_CHAR_WIDTH = 8.5;

export function planArrangeNearbyTextBlocks(
  objects: ReadonlyMap<Id, Obj>,
  selectedIds: ReadonlySet<Id>,
): TextBlockPlacement[] {
  const selectedTexts = selectedTextObjects(objects, selectedIds);
  if (selectedTexts.length === 0) return [];

  const selectedBounds = boundsForTextObjects(selectedTexts);
  const nearbyBounds = expandBox(selectedBounds, NEARBY_PADDING);
  const candidates = [...objects.values()]
    .filter((obj): obj is TextObj => obj.type === 'text')
    .filter((obj) => intersects(textBox(obj), nearbyBounds));

  if (candidates.length < 2) return [];

  const ordered = candidates.slice().sort(readingOrder);
  const commonWidth = chooseCommonWidth(ordered);
  const columnCount = ordered.length <= MAX_ROWS_PER_COLUMN
    ? 1
    : Math.ceil(ordered.length / MAX_ROWS_PER_COLUMN);
  const rowsPerColumn = Math.ceil(ordered.length / columnCount);
  const anchorX = Math.min(...ordered.map((obj) => obj.x));
  const anchorY = Math.min(...ordered.map((obj) => obj.y));
  const placements: TextBlockPlacement[] = [];

  for (let column = 0; column < columnCount; column += 1) {
    let cursorY = anchorY;
    for (let row = 0; row < rowsPerColumn; row += 1) {
      const index = column * rowsPerColumn + row;
      const obj = ordered[index];
      if (!obj) continue;
      const x = Math.round(anchorX + column * (commonWidth + COLUMN_GAP));
      const y = Math.round(cursorY);
      placements.push({ id: obj.id, x, y, w: commonWidth });
      cursorY += estimateTextBlockHeight(obj.content, commonWidth) + ROW_GAP;
    }
  }

  return placements.filter((placement) => {
    const obj = objects.get(placement.id);
    return obj?.type === 'text' && (
      obj.x !== placement.x ||
      obj.y !== placement.y ||
      obj.w !== placement.w
    );
  });
}

function selectedTextObjects(
  objects: ReadonlyMap<Id, Obj>,
  selectedIds: ReadonlySet<Id>,
): TextObj[] {
  const selected: TextObj[] = [];
  for (const id of selectedIds) {
    const obj = objects.get(id);
    if (obj?.type === 'text') selected.push(obj);
  }
  return selected;
}

function boundsForTextObjects(objects: TextObj[]): TextBlockBox {
  const boxes = objects.map((obj) => textBox(obj));
  const minX = Math.min(...boxes.map((box) => box.x));
  const minY = Math.min(...boxes.map((box) => box.y));
  const maxX = Math.max(...boxes.map((box) => box.x + box.w));
  const maxY = Math.max(...boxes.map((box) => box.y + box.h));
  return {
    obj: objects[0],
    x: minX,
    y: minY,
    w: maxX - minX,
    h: maxY - minY,
  };
}

function textBox(obj: TextObj): TextBlockBox {
  return {
    obj,
    x: obj.x,
    y: obj.y,
    w: obj.w,
    h: estimateTextBlockHeight(obj.content, obj.w),
  };
}

function expandBox(box: TextBlockBox, padding: number): TextBlockBox {
  return {
    obj: box.obj,
    x: box.x - padding,
    y: box.y - padding,
    w: box.w + padding * 2,
    h: box.h + padding * 2,
  };
}

function intersects(a: TextBlockBox, b: TextBlockBox): boolean {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

function readingOrder(a: TextObj, b: TextObj): number {
  const yDiff = a.y - b.y;
  if (Math.abs(yDiff) > 12) return yDiff;
  return a.x - b.x;
}

function chooseCommonWidth(objects: TextObj[]): number {
  const widest = Math.max(...objects.map((obj) => obj.w));
  const clamped = Math.max(MIN_COLUMN_WIDTH, Math.min(MAX_COLUMN_WIDTH, widest));
  return Math.round(clamped / 10) * 10;
}

export function estimateTextBlockHeight(content: TextContent, width: number): number {
  const charsPerLine = Math.max(18, Math.floor(width / AVERAGE_CHAR_WIDTH));
  const visualLines = textContentFromDoc(content)
    .split('\n')
    .map((line) => Math.max(1, Math.ceil(line.length / charsPerLine)))
    .reduce((sum, lineCount) => sum + lineCount, 0);
  return Math.max(LINE_HEIGHT + VERTICAL_PADDING, visualLines * LINE_HEIGHT + VERTICAL_PADDING);
}
