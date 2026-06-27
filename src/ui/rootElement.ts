export const TESSERA_ROOT_ID = 'root';

export interface TesseraRootDocument {
  getElementById(id: string): HTMLElement | null;
}

export function getTesseraRoot(doc: TesseraRootDocument = document): HTMLElement {
  const root = doc.getElementById(TESSERA_ROOT_ID);
  if (!root) throw new Error(`#${TESSERA_ROOT_ID} not found`);
  return root;
}
