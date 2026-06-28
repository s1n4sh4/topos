import type { Id, Obj, Snapshot, TextContent, TextNode } from './types';

export const TOPOS_FILE_FORMAT = 'topos.scene';
export const LEGACY_TESSERA_FILE_FORMAT = 'tessera.scene';
export const TOPOS_FILE_VERSION = 1;

export const TESSERA_FILE_FORMAT = LEGACY_TESSERA_FILE_FORMAT;
export const TESSERA_FILE_VERSION = TOPOS_FILE_VERSION;

export interface ToposDocumentFileV1 {
  format: typeof TOPOS_FILE_FORMAT;
  version: typeof TOPOS_FILE_VERSION;
  objects: Obj[];
  z: Id[];
}

export interface LegacyTesseraDocumentFileV1 {
  format: typeof LEGACY_TESSERA_FILE_FORMAT;
  version: typeof TOPOS_FILE_VERSION;
  objects: Obj[];
  z: Id[];
}

export type ToposDocumentFile = ToposDocumentFileV1;
export type TesseraDocumentFile = LegacyTesseraDocumentFileV1;

export class ToposDocumentFileError extends Error {
  override name = 'ToposDocumentFileError';
}

export { ToposDocumentFileError as TesseraDocumentFileError };

export function snapshotToDocumentFile(snapshot: Snapshot): ToposDocumentFile {
  const seen = new Set<Id>();
  const objects: Obj[] = [];
  for (const id of snapshot.z) {
    if (seen.has(id)) throw fileError(`duplicate z id "${id}"`);
    seen.add(id);

    const obj = snapshot.objects.get(id);
    if (!obj) throw fileError(`z references missing object "${id}"`);
    objects.push(cloneObj(obj));
  }

  if (seen.size !== snapshot.objects.size) {
    const missing = [...snapshot.objects.keys()].filter((id) => !seen.has(id));
    throw fileError(`objects missing from z order: ${missing.join(', ')}`);
  }

  return {
    format: TOPOS_FILE_FORMAT,
    version: TOPOS_FILE_VERSION,
    objects,
    z: [...snapshot.z],
  };
}

export function documentFileToSnapshot(input: unknown): Snapshot {
  const file = readDocumentFile(input);
  const objects = new Map<Id, Obj>();

  for (const raw of file.objects) {
    const obj = readObj(raw);
    if (objects.has(obj.id)) throw fileError(`duplicate object id "${obj.id}"`);
    objects.set(obj.id, obj);
  }

  const z = readStringArray(file.z, 'z');
  const seenZ = new Set<Id>();
  for (const id of z) {
    if (seenZ.has(id)) throw fileError(`duplicate z id "${id}"`);
    seenZ.add(id);
    if (!objects.has(id)) throw fileError(`z references missing object "${id}"`);
  }

  if (seenZ.size !== objects.size) {
    const missing = [...objects.keys()].filter((id) => !seenZ.has(id));
    throw fileError(`objects missing from z order: ${missing.join(', ')}`);
  }

  return { objects, z };
}

export function stringifyToposDocument(snapshot: Snapshot): string {
  return `${JSON.stringify(snapshotToDocumentFile(snapshot), null, 2)}\n`;
}

export function parseToposDocument(source: string): Snapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw fileError(`invalid JSON: ${message}`);
  }
  return documentFileToSnapshot(parsed);
}

export const stringifyTesseraDocument = stringifyToposDocument;
export const parseTesseraDocument = parseToposDocument;

function readDocumentFile(input: unknown): ToposDocumentFile {
  const file = readRecord(input, 'document');
  if (file.format !== TOPOS_FILE_FORMAT && file.format !== LEGACY_TESSERA_FILE_FORMAT) {
    throw fileError('unsupported document format');
  }
  if (file.version !== TOPOS_FILE_VERSION) throw fileError('unsupported document version');
  if (!Array.isArray(file.objects)) throw fileError('objects must be an array');
  if (!Array.isArray(file.z)) throw fileError('z must be an array');
  return {
    format: TOPOS_FILE_FORMAT,
    version: TOPOS_FILE_VERSION,
    objects: file.objects.map(readObj),
    z: readStringArray(file.z, 'z'),
  };
}

function readObj(input: unknown): Obj {
  const raw = readRecord(input, 'object');
  const id = readString(raw.id, 'object.id');
  const type = readString(raw.type, `object "${id}" type`);
  switch (type) {
    case 'text':
      return {
        id,
        type,
        x: readFiniteNumber(raw.x, `${id}.x`),
        y: readFiniteNumber(raw.y, `${id}.y`),
        w: readNonNegativeNumber(raw.w, `${id}.w`),
        content: readTextContent(raw.content, `${id}.content`),
      };
    case 'rect':
      return {
        id,
        type,
        x: readFiniteNumber(raw.x, `${id}.x`),
        y: readFiniteNumber(raw.y, `${id}.y`),
        w: readNonNegativeNumber(raw.w, `${id}.w`),
        h: readNonNegativeNumber(raw.h, `${id}.h`),
        stroke: readString(raw.stroke, `${id}.stroke`),
        fill: readString(raw.fill, `${id}.fill`),
      };
    case 'ellipse':
      return {
        id,
        type,
        x: readFiniteNumber(raw.x, `${id}.x`),
        y: readFiniteNumber(raw.y, `${id}.y`),
        w: readNonNegativeNumber(raw.w, `${id}.w`),
        h: readNonNegativeNumber(raw.h, `${id}.h`),
        stroke: readString(raw.stroke, `${id}.stroke`),
        fill: readString(raw.fill, `${id}.fill`),
      };
    case 'line':
      return {
        id,
        type,
        x1: readFiniteNumber(raw.x1, `${id}.x1`),
        y1: readFiniteNumber(raw.y1, `${id}.y1`),
        x2: readFiniteNumber(raw.x2, `${id}.x2`),
        y2: readFiniteNumber(raw.y2, `${id}.y2`),
        stroke: readString(raw.stroke, `${id}.stroke`),
      };
    case 'arrow':
      return {
        id,
        type,
        x1: readFiniteNumber(raw.x1, `${id}.x1`),
        y1: readFiniteNumber(raw.y1, `${id}.y1`),
        x2: readFiniteNumber(raw.x2, `${id}.x2`),
        y2: readFiniteNumber(raw.y2, `${id}.y2`),
        stroke: readString(raw.stroke, `${id}.stroke`),
      };
    case 'formula':
      return {
        id,
        type,
        x: readFiniteNumber(raw.x, `${id}.x`),
        y: readFiniteNumber(raw.y, `${id}.y`),
        w: readNonNegativeNumber(raw.w, `${id}.w`),
        latex: readString(raw.latex, `${id}.latex`),
      };
    default:
      throw fileError(`unsupported object type "${type}"`);
  }
}

function cloneObj(obj: Obj): Obj {
  switch (obj.type) {
    case 'text':
      return { ...obj, content: cloneTextContent(obj.content) };
    case 'rect':
      return { ...obj };
    case 'ellipse':
      return { ...obj };
    case 'line':
      return { ...obj };
    case 'arrow':
      return { ...obj };
    case 'formula':
      return { ...obj };
  }
}

function readTextContent(input: unknown, label: string): TextContent {
  const raw = readRecord(input, label);
  if (raw.type !== 'doc') throw fileError(`${label}.type must be "doc"`);
  if (!Array.isArray(raw.content)) throw fileError(`${label}.content must be an array`);
  return { type: 'doc', content: raw.content.map((node, i) => readTextNode(node, `${label}.content[${i}]`)) };
}

function readTextNode(input: unknown, label: string): TextNode {
  const raw = readRecord(input, label);
  const node: TextNode = { type: readString(raw.type, `${label}.type`) };
  if (raw.attrs !== undefined) node.attrs = readAttrs(raw.attrs, `${label}.attrs`);
  if (raw.text !== undefined) node.text = readString(raw.text, `${label}.text`);
  if (raw.marks !== undefined) node.marks = readMarks(raw.marks, `${label}.marks`);
  if (raw.content !== undefined) {
    if (!Array.isArray(raw.content)) throw fileError(`${label}.content must be an array`);
    node.content = raw.content.map((child, i) => readTextNode(child, `${label}.content[${i}]`));
  }
  return node;
}

function readMarks(input: unknown, label: string): { type: string; attrs?: Record<string, unknown> }[] {
  if (!Array.isArray(input)) throw fileError(`${label} must be an array`);
  return input.map((mark, i) => {
    const raw = readRecord(mark, `${label}[${i}]`);
    const out: { type: string; attrs?: Record<string, unknown> } = {
      type: readString(raw.type, `${label}[${i}].type`),
    };
    if (raw.attrs !== undefined) out.attrs = readAttrs(raw.attrs, `${label}[${i}].attrs`);
    return out;
  });
}

function readAttrs(input: unknown, label: string): Record<string, unknown> {
  const raw = readRecord(input, label);
  return { ...raw };
}

function cloneTextContent(content: TextContent): TextContent {
  return { type: 'doc', content: content.content.map((node) => cloneTextNode(node)) };
}

function cloneTextNode(node: TextNode): TextNode {
  const out: TextNode = { type: node.type };
  if (node.attrs) out.attrs = { ...node.attrs };
  if (node.text !== undefined) out.text = node.text;
  if (node.marks) {
    out.marks = node.marks.map((mark) => {
      const next: { type: string; attrs?: Record<string, unknown> } = { type: mark.type };
      if (mark.attrs) next.attrs = { ...mark.attrs };
      return next;
    });
  }
  if (node.content) out.content = node.content.map((child) => cloneTextNode(child));
  return out;
}

function readRecord(input: unknown, label: string): Record<string, unknown> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw fileError(`${label} must be an object`);
  }
  return input as Record<string, unknown>;
}

function readString(input: unknown, label: string): string {
  if (typeof input !== 'string') throw fileError(`${label} must be a string`);
  return input;
}

function readStringArray(input: unknown, label: string): string[] {
  if (!Array.isArray(input)) throw fileError(`${label} must be an array`);
  return input.map((item, index) => readString(item, `${label}[${index}]`));
}

function readFiniteNumber(input: unknown, label: string): number {
  if (typeof input !== 'number' || !Number.isFinite(input)) {
    throw fileError(`${label} must be a finite number`);
  }
  return input;
}

function readNonNegativeNumber(input: unknown, label: string): number {
  const value = readFiniteNumber(input, label);
  if (value < 0) throw fileError(`${label} must be non-negative`);
  return value;
}

function fileError(message: string): ToposDocumentFileError {
  return new ToposDocumentFileError(message);
}
