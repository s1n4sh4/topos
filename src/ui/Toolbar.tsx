import { useSyncExternalStore } from 'react';
import { nanoid } from 'nanoid';
import type { CommandDispatcher } from '../commands/dispatch';
import type { Camera } from '../camera/types';
import type { DocumentSessionState } from '../model/documentRepository';

interface ToolbarProps {
  dispatcher: CommandDispatcher;
  camera: Camera;
  documentState: DocumentSessionState;
  documentError: string | null;
  canOpenDocument: boolean;
  selectionSize: number;
  onResetZoom: () => void;
  onDelete: () => void;
  onAddText: () => void;
  onAddFormula: () => void;
  onOpenDocument: () => void;
  onSaveDocument: () => void;
}

// Add object + Undo/Redo + Delete + zoom controls. Undo/redo enabled-state is
// driven by useSyncExternalStore over the UndoManager stack so it stays reactive
// without re-rendering on every model change.
export function Toolbar({
  dispatcher,
  camera,
  documentState,
  documentError,
  canOpenDocument,
  selectionSize,
  onResetZoom,
  onDelete,
  onAddText,
  onAddFormula,
  onOpenDocument,
  onSaveDocument,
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

  const addLine = (): void => {
    dispatcher.dispatch({
      kind: 'addObject',
      obj: {
        id: nanoid(),
        type: 'line',
        x1: 250,
        y1: 330,
        x2: 420,
        y2: 290,
        stroke: '#6b7280',
      },
    });
  };

  const addArrow = (): void => {
    dispatcher.dispatch({
      kind: 'addObject',
      obj: {
        id: nanoid(),
        type: 'arrow',
        x1: 260,
        y1: 380,
        x2: 430,
        y2: 320,
        stroke: '#ef4444',
      },
    });
  };

  return (
    <div className="toolbar">
      <span
        className={`doc-title${documentState.dirty ? ' dirty' : ''}`}
        title={documentError ?? documentState.displayName}
      >
        {documentState.displayName}
      </span>
      <button
        onClick={onOpenDocument}
        disabled={!canOpenDocument || documentState.dirty}
        title={documentState.dirty ? 'Save before opening another document' : 'Open a Tessera document'}
      >
        Open
      </button>
      <button
        onClick={onSaveDocument}
        disabled={!documentState.dirty}
        title="Save through the current document repository"
      >
        Save
      </button>
      <div className="sep" />
      <button onClick={onAddText} title="Add a text box and start typing">
        + Text
      </button>
      <button onClick={onAddFormula} title="Add a standalone formula">
        + Formula
      </button>
      <button onClick={addRect} title="Add a rectangle (creates one undo step)">
        + Rect
      </button>
      <button onClick={addLine} title="Add a line (creates one undo step)">
        + Line
      </button>
      <button onClick={addArrow} title="Add an arrow (creates one undo step)">
        + Arrow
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
