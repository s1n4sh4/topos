import { useSyncExternalStore } from 'react';
import { nanoid } from 'nanoid';
import type { CommandDispatcher } from '../commands/dispatch';
import type { Camera } from '../camera/types';

interface ToolbarProps {
  dispatcher: CommandDispatcher;
  camera: Camera;
  selectionSize: number;
  onResetZoom: () => void;
}

// Step 4 (temporary): Add rect + Undo/Redo to verify the command layer end to end.
// Zoom controls are no-ops until the camera lands in step 5.
export function Toolbar({ dispatcher, camera, selectionSize, onResetZoom }: ToolbarProps) {
  // Subscribe to undo/redo stack changes so button enabled-state stays reactive.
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

  const deleteSelection = (): void => {
    if (selectionSize === 0) return;
    // selection ids are passed in by App in later steps; for now nothing is selected.
  };

  return (
    <div className="toolbar">
      <button onClick={addRect}>+ Rect</button>
      <div className="sep" />
      <button onClick={() => dispatcher.undo()} disabled={!canUndo}>
        Undo
      </button>
      <button onClick={() => dispatcher.redo()} disabled={!canRedo}>
        Redo
      </button>
      <div className="sep" />
      <button onClick={deleteSelection} disabled={selectionSize === 0}>
        Delete
      </button>
      <div className="sep" />
      <span className="zoom">{Math.round(camera.k * 100)}%</span>
      <button onClick={onResetZoom}>Reset</button>
    </div>
  );
}
