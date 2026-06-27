import * as Y from 'yjs';
import type { ModelStore } from '../model/store';
import type { Id, Obj } from '../model/types';
import type { Command } from './types';

/**
 * The single mutation entry point. `dispatch(cmd)` runs the command inside ONE
 * Y.Doc.transaction, so UndoManager treats it as one undoable step (a drag, which
 * dispatches a single moveObjects on pointerup, is therefore one undo step).
 */
export class CommandDispatcher {
  private readonly undoManager: Y.UndoManager;

  constructor(private readonly store: ModelStore) {
    this.undoManager = new Y.UndoManager([store.objects, store.z], {
      trackedOrigins: new Set([store.doc.clientID]),
      captureTimeout: 0,
    });
  }

  dispatch = (cmd: Command): void => {
    // Origin must match trackedOrigins so UndoManager records the change.
    this.store.doc.transact(() => this.apply(cmd), this.store.doc.clientID);
    // Keep the contract strict: one dispatched command is one undo step, even when
    // commands are fired back-to-back in the same event loop turn.
    this.undoManager.stopCapturing();
  };

  private apply(cmd: Command): void {
    const { objects, z } = this.store;
    switch (cmd.kind) {
      case 'addObject': {
        if (objects.has(cmd.obj.id)) return;
        objects.set(cmd.obj.id, cmd.obj);
        z.push([cmd.obj.id]);
        return;
      }
      case 'addObjects': {
        const toAdd = cmd.objs.filter((obj) => !objects.has(obj.id));
        if (toAdd.length === 0) return;
        for (const obj of toAdd) objects.set(obj.id, obj);
        z.push(toAdd.map((obj) => obj.id));
        return;
      }
      case 'removeObjects': {
        const toDelete = new Set(cmd.ids);
        // One pass over z: drop the deleted ids, preserving the order of the
        // rest. (Avoids the O(n*m) indexOf+delete-per-id of the naive approach.)
        const remaining = z.toArray().filter((id) => !toDelete.has(id));
        z.delete(0, z.length);
        z.push(remaining);
        for (const id of cmd.ids) objects.delete(id);
        return;
      }
      case 'moveObjects': {
        for (const id of cmd.ids) {
          const obj = objects.get(id);
          if (!obj) continue;
          objects.set(id, translateObj(obj, cmd.dx, cmd.dy));
        }
        return;
      }
      case 'setLineEndpoint': {
        const obj = objects.get(cmd.id);
        if (!obj || (obj.type !== 'line' && obj.type !== 'arrow')) return;
        objects.set(
          cmd.id,
          cmd.endpoint === 'start'
            ? { ...obj, x1: cmd.x, y1: cmd.y }
            : { ...obj, x2: cmd.x, y2: cmd.y },
        );
        return;
      }
      case 'moveObjectsBy': {
        for (const mv of cmd.moves) {
          const obj = objects.get(mv.id);
          if (!obj) continue;
          objects.set(mv.id, translateObj(obj, mv.dx, mv.dy));
        }
        return;
      }
      case 'resizeObject': {
        const obj = objects.get(cmd.id);
        if (!obj) return;
        objects.set(cmd.id, resizeObj(obj, cmd));
        return;
      }
      case 'updateObject': {
        const obj = objects.get(cmd.id);
        if (!obj) return;
        objects.set(cmd.id, applyPatch(obj, cmd.patch));
        return;
      }
      case 'reorder': {
        const idx = z.toArray().indexOf(cmd.id);
        if (idx < 0) return;
        const target = Math.max(0, Math.min(cmd.toIndex, z.length - 1));
        if (idx === target) return;
        z.delete(idx, 1);
        z.insert(target, [cmd.id]);
        return;
      }
      case 'reorderObjects': {
        const next = reorderBlock(z.toArray(), cmd.ids, cmd.placement);
        if (!next) return; // no-op (already in place / nothing selected)
        z.delete(0, z.length);
        z.push(next);
        return;
      }
      case 'rotateObject': {
        const obj = objects.get(cmd.id);
        if (!obj) return;
        switch (obj.type) {
          case 'text':
          case 'rect':
          case 'ellipse':
          case 'formula':
            objects.set(cmd.id, { ...obj, rotation: cmd.rotation });
            return;
          default:
            return; // lines/arrows rotate via their endpoints, not a center angle
        }
      }
      case 'group': {
        for (const id of cmd.ids) {
          const obj = objects.get(id);
          if (obj) objects.set(id, setGroup(obj, cmd.groupId));
        }
        return;
      }
      case 'ungroup': {
        for (const id of cmd.ids) {
          const obj = objects.get(id);
          if (obj) objects.set(id, setGroup(obj, undefined));
        }
        return;
      }
      case 'setObjectContent': {
        const obj = objects.get(cmd.id);
        if (!obj || obj.type !== 'text') return;
        objects.set(cmd.id, { ...obj, content: cmd.content });
        return;
      }
      case 'setFormulaLatex': {
        const obj = objects.get(cmd.id);
        if (!obj || obj.type !== 'formula') return;
        objects.set(cmd.id, { ...obj, latex: cmd.latex });
        return;
      }
      case 'extractBlock': {
        const doc = objects.get(cmd.docId);
        if (doc && doc.type === 'text') objects.set(cmd.docId, { ...doc, content: cmd.content });
        // Add each extracted object (skipping id collisions) in array order so a
        // multi-pop's notes land in a predictable paint order — all in this one
        // transaction, so one undo removes them all and restores the doc.
        for (const obj of cmd.objs) {
          if (objects.has(obj.id)) continue;
          objects.set(obj.id, obj);
          z.push([obj.id]);
        }
        return;
      }
    }
  }

  undo = (): void => {
    this.undoManager.undo();
  };
  redo = (): void => {
    this.undoManager.redo();
  };
  canUndo = (): boolean => this.undoManager.undoStack.length > 0;
  canRedo = (): boolean => this.undoManager.redoStack.length > 0;

  // Reactivity for the toolbar: a string that changes whenever the undo/redo
  // stacks change, suitable for useSyncExternalStore's getSnapshot.
  getStackKey = (): string =>
    `${this.undoManager.undoStack.length}:${this.undoManager.redoStack.length}`;

  onStackChange = (cb: () => void): (() => void) => {
    const handler = (): void => cb();
    this.undoManager.on('stack-item-added', handler);
    this.undoManager.on('stack-item-popped', handler);
    this.undoManager.on('stack-cleared', handler);
    return () => {
      this.undoManager.off('stack-item-added', handler);
      this.undoManager.off('stack-item-popped', handler);
      this.undoManager.off('stack-cleared', handler);
    };
  };
}

// Translate an object by (dx, dy) in world units. Switch narrows the union so
// type-specific fields (x/y vs x1/y1/x2/y2) are legal — no `any`, no default.
function translateObj(obj: Obj, dx: number, dy: number): Obj {
  switch (obj.type) {
    case 'text':
      return { ...obj, x: obj.x + dx, y: obj.y + dy };
    case 'rect':
      return { ...obj, x: obj.x + dx, y: obj.y + dy };
    case 'ellipse':
      return { ...obj, x: obj.x + dx, y: obj.y + dy };
    case 'line':
      return { ...obj, x1: obj.x1 + dx, y1: obj.y1 + dy, x2: obj.x2 + dx, y2: obj.y2 + dy };
    case 'arrow':
      return { ...obj, x1: obj.x1 + dx, y1: obj.y1 + dy, x2: obj.x2 + dx, y2: obj.y2 + dy };
    case 'formula':
      return { ...obj, x: obj.x + dx, y: obj.y + dy };
  }
}

// Apply a geometry resize. Only x/y/w/h are touched; the switch narrows the
// union so each member keeps its other fields. Text/formula have no height in
// the model (it is content-driven), so `h` is ignored for them; lines/arrows are
// resized via their endpoints elsewhere, not here.
function resizeObj(
  obj: Obj,
  geom: { x?: number; y?: number; w?: number; h?: number },
): Obj {
  switch (obj.type) {
    case 'text':
    case 'formula':
      return { ...obj, x: geom.x ?? obj.x, y: geom.y ?? obj.y, w: geom.w ?? obj.w };
    case 'rect':
    case 'ellipse':
      return {
        ...obj,
        x: geom.x ?? obj.x,
        y: geom.y ?? obj.y,
        w: geom.w ?? obj.w,
        h: geom.h ?? obj.h,
      };
    case 'line':
    case 'arrow':
      return obj;
  }
}

// Reorder a block of ids within the paint order. The selected ids are treated as
// one contiguous block (in their current relative order) moved among the rest:
//   front    -> top of the stack      back     -> bottom
//   forward  -> up one slot           backward -> down one slot
// Returns the new order, or null if nothing changed (so callers can skip the
// transaction / undo step).
function reorderBlock(
  cur: Id[],
  ids: Id[],
  placement: 'front' | 'back' | 'forward' | 'backward',
): Id[] | null {
  const set = new Set(ids);
  const picked = cur.filter((id) => set.has(id));
  if (picked.length === 0) return null;
  const rest = cur.filter((id) => !set.has(id));
  // Count of rest-elements below the block (its current resting slot in `rest`).
  const firstIdx = cur.findIndex((id) => set.has(id));
  const below = cur.slice(0, firstIdx).filter((id) => !set.has(id)).length;
  let insert: number;
  switch (placement) {
    case 'front':
      insert = rest.length;
      break;
    case 'back':
      insert = 0;
      break;
    case 'forward':
      insert = Math.min(rest.length, below + 1);
      break;
    case 'backward':
      insert = Math.max(0, below - 1);
      break;
  }
  const next = [...rest.slice(0, insert), ...picked, ...rest.slice(insert)];
  // Bail if unchanged (same sequence) so we don't push a no-op undo step.
  if (next.length === cur.length && next.every((id, i) => id === cur[i])) return null;
  return next;
}

// Set (or clear, with undefined) an object's groupId. Switch narrows the union so
// each member keeps its own shape — mirrors translateObj / applyPatch.
function setGroup(obj: Obj, groupId: Id | undefined): Obj {
  switch (obj.type) {
    case 'text':
      return { ...obj, groupId };
    case 'rect':
      return { ...obj, groupId };
    case 'ellipse':
      return { ...obj, groupId };
    case 'line':
      return { ...obj, groupId };
    case 'arrow':
      return { ...obj, groupId };
    case 'formula':
      return { ...obj, groupId };
  }
}

// Apply a typed patch. The switch narrows `obj` to a single member so the spread
// stays within that object's shape (id/type are omitted from the patch, so the
// discriminant and identity are preserved).
function applyPatch(obj: Obj, patch: Partial<Omit<Obj, 'id' | 'type'>>): Obj {
  switch (obj.type) {
    case 'text':
      return { ...obj, ...patch };
    case 'rect':
      return { ...obj, ...patch };
    case 'ellipse':
      return { ...obj, ...patch };
    case 'line':
      return { ...obj, ...patch };
    case 'arrow':
      return { ...obj, ...patch };
    case 'formula':
      return { ...obj, ...patch };
  }
}
