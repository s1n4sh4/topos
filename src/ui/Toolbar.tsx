import { useSyncExternalStore } from 'react';
import { nanoid } from 'nanoid';
import type { CommandDispatcher } from '../commands/dispatch';
import type { Camera } from '../camera/types';

interface ToolbarProps {
  dispatcher: CommandDispatcher;
  camera: Camera;
  selectionSize: number;
  onResetZoom: () => void;
  onDelete: () => void;
  onAddText: () => void;
  onAddFormula: () => void;
}

// Add object + Undo/Redo + Delete + zoom controls. Undo/redo enabled-state is
// driven by useSyncExternalStore over the UndoManager stack so it stays reactive
// without re-rendering on every model change.
export function Toolbar({
  dispatcher,
  camera,
  selectionSize,
  onResetZoom,
  onDelete,
  onAddText,
  onAddFormula,
}: ToolbarProps) {
  useSyncExternalStore(dispatcher.onStackChange, dispatcher.getStackKey, dispatcher.getStackKey);
  const canUndo = dispatcher.canUndo();
  const canRedo = dispatcher.canRedo();

  const addRect = (): void => {
    dispatcher.dispatch({
      kind: 'addObject',
      obj: {
        id: nanoid(),
        type: 'rect',
        x: 240,
        y: 240,
        w: 120,
        h: 80,
        stroke: '#10b981',
        fill: '#d1fae5',
      },
    });
  };

  return (
    <div className="toolbar">
      <button onClick={onAddText} title="Add a text box and start typing">
        + Text
      </button>
      <button onClick={onAddFormula} title="Add a standalone formula">
        + Formula
      </button>
      <button onClick={addRect} title="Add a rectangle (creates one undo step)">
        + Rect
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
      <div className="sep" />
      <button onClick={onDelete} disabled={selectionSize === 0} title="Delete (Del)">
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
