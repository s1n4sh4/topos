import * as Y from 'yjs';
import type { ModelStore } from '../model/store';
import type { Obj } from '../model/types';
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
        for (const id of cmd.ids) {
          if (!objects.has(id)) continue;
          objects.delete(id);
          const idx = z.toArray().indexOf(id);
          if (idx >= 0) z.delete(idx, 1);
        }
        return;
      }
      case 'replaceObjectWithObjects': {
        if (!objects.has(cmd.id)) return;
        const ids = z.toArray();
        const idx = ids.indexOf(cmd.id);
        objects.delete(cmd.id);
        if (idx >= 0) z.delete(idx, 1);
        const toAdd = cmd.objs.filter((obj) => !objects.has(obj.id));
        if (toAdd.length === 0) return;
        for (const obj of toAdd) objects.set(obj.id, obj);
        z.insert(idx >= 0 ? idx : z.length, toAdd.map((obj) => obj.id));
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
      case 'arrangeTextBlocks': {
        for (const placement of cmd.placements) {
          const obj = objects.get(placement.id);
          if (!obj || obj.type !== 'text') continue;
          objects.set(placement.id, { ...obj, x: placement.x, y: placement.y, w: placement.w });
        }
        return;
      }
      case 'resizeObject': {
        const obj = objects.get(cmd.id);
        if (!obj || (obj.type !== 'rect' && obj.type !== 'ellipse')) return;
        objects.set(cmd.id, { ...obj, x: cmd.x, y: cmd.y, w: cmd.w, h: cmd.h });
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
    }
  }

  undo = (): void => {
    this.undoManager.undo();
  };
  redo = (): void => {
    this.undoManager.redo();
  };
  clearHistory = (): void => {
    this.undoManager.clear();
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
