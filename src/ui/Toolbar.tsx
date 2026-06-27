import { useSyncExternalStore } from 'react';
import type { CommandDispatcher } from '../commands/dispatch';
import type { Camera } from '../camera/types';

type Placement = 'front' | 'back' | 'forward' | 'backward';

interface ToolbarProps {
  dispatcher: CommandDispatcher;
  camera: Camera;
  selectionSize: number;
  onResetZoom: () => void;
  onDelete: () => void;
  onAddText: () => void;
  onAddDocument: () => void;
  onAddFormula: () => void;
  onAddRect: () => void;
  onAddEllipse: () => void;
  onAddLine: () => void;
  onAddArrow: () => void;
  onReorder: (placement: Placement) => void;
  onGroup: () => void;
  onUngroup: () => void;
  onOrganize: () => void;
}

// Add object + z-order + group + Undo/Redo + Delete + zoom controls. Undo/redo
// enabled-state is driven by useSyncExternalStore over the UndoManager stack so it
// stays reactive without re-rendering on every model change.
export function Toolbar({
  dispatcher,
  camera,
  selectionSize,
  onResetZoom,
  onDelete,
  onAddText,
  onAddDocument,
  onAddFormula,
  onAddRect,
  onAddEllipse,
  onAddLine,
  onAddArrow,
  onReorder,
  onGroup,
  onUngroup,
  onOrganize,
}: ToolbarProps) {
  useSyncExternalStore(dispatcher.onStackChange, dispatcher.getStackKey, dispatcher.getStackKey);
  const canUndo = dispatcher.canUndo();
  const canRedo = dispatcher.canRedo();
  const hasSel = selectionSize > 0;

  return (
    <div className="toolbar">
      <button onClick={onAddText} title="Add a text box and start typing">
        + Text
      </button>
      <button
        onClick={onAddDocument}
        title="Insert a document from a template (double-click a block to single it out)"
      >
        + Doc
      </button>
      <button onClick={onAddRect} title="Add a rectangle">
        ▭
      </button>
      <button onClick={onAddEllipse} title="Add an ellipse">
        ⬭
      </button>
      <button onClick={onAddLine} title="Add a line">
        ╱
      </button>
      <button onClick={onAddArrow} title="Add an arrow">
        ↗
      </button>
      <button onClick={onAddFormula} title="Add a standalone formula (or just type $…$ in any text)">
        ∑
      </button>
      <div className="sep" />
      <button onClick={() => onReorder('front')} disabled={!hasSel} title="Bring to front (Shift+])">
        ⤒
      </button>
      <button onClick={() => onReorder('back')} disabled={!hasSel} title="Send to back (Shift+[)">
        ⤓
      </button>
      <button onClick={onGroup} disabled={selectionSize < 2} title="Group (⌘/Ctrl+G)">
        Group
      </button>
      <button onClick={onUngroup} disabled={!hasSel} title="Ungroup (⌘/Ctrl+Shift+G)">
        Ungroup
      </button>
      <button
        onClick={onOrganize}
        title="Auto-organize into a grid (selection if 2+ selected, else everything)"
      >
        Tidy
      </button>
      <div className="sep" />
      <button onClick={() => dispatcher.undo()} disabled={!canUndo} title="Undo (⌘/Ctrl+Z)">
        Undo
      </button>
      <button
        onClick={() => dispatcher.redo()}
        disabled={!canRedo}
        title="Redo (⌘/Ctrl+Shift+Z)"
      >
        Redo
      </button>
      <button onClick={onDelete} disabled={!hasSel} title="Delete (Del)">
        Delete
      </button>
      <div className="sep" />
      <span className="zoom">{Math.round(camera.k * 100)}%</span>
      <button onClick={onResetZoom} title="Reset zoom to 100%">
        Reset
      </button>
    </div>
  );
}
