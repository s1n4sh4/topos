export const TOPOS_ROOT_ID = 'root';
export const TESSERA_ROOT_ID = TOPOS_ROOT_ID;

export interface ToposRootDocument {
  getElementById(id: string): HTMLElement | null;
}

export type TesseraRootDocument = ToposRootDocument;

export function getToposRoot(doc: ToposRootDocument = document): HTMLElement {
  const root = doc.getElementById(TOPOS_ROOT_ID);
  if (!root) throw new Error(`#${TOPOS_ROOT_ID} not found`);
  return root;
}

export const getTesseraRoot = getToposRoot;
