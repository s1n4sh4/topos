import { useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { nanoid } from 'nanoid';
import type { CommandDispatcher } from '../commands/dispatch';
import type { Camera } from '../camera/types';
import type { DocumentSessionState } from '../model/documentRepository';
import { workspaceModeLabel } from '../model/documentMode';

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
  onNewDoc: () => void;
  onNewCanvas: () => void;
  onSplitTextBlock: () => void;
  onArrangeNearbyTextBlocks: () => void;
  onOpenDocument: () => void;
  onSaveDocument: () => void;
  onSaveAsDocument: () => void;
  canStartNewDocument: boolean;
  canSplitTextBlock: boolean;
  canArrangeNearbyTextBlocks: boolean;
}

interface ToolbarMenuProps {
  label: string;
  openMenu: string | null;
  setOpenMenu: (label: string | null) => void;
  children: ReactNode;
}

function ToolbarMenu({ label, openMenu, setOpenMenu, children }: ToolbarMenuProps) {
  const open = openMenu === label;

  return (
    <div
      className={`menu-group${open ? ' open' : ''}`}
      onMouseEnter={() => setOpenMenu(label)}
      onMouseLeave={(event) => {
        if (!event.currentTarget.contains(document.activeElement)) {
          setOpenMenu(null);
        }
      }}
      onFocusCapture={() => setOpenMenu(label)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setOpenMenu(null);
        }
      }}
    >
      <button
        type="button"
        className="menu-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${label} menu`}
        title={`${label} menu`}
      >
        {label}
      </button>
      <div className="menu-panel" role="menu" aria-label={`${label} commands`}>
        {children}
      </div>
    </div>
  );
}

interface MenuItemProps {
  label: string;
  shortcut?: string;
  title: string;
  disabled?: boolean;
  closeMenu: () => void;
  onClick: () => void;
}

function MenuItem({ label, shortcut, title, disabled = false, closeMenu, onClick }: MenuItemProps) {
  return (
    <button
      type="button"
      className="menu-item"
      role="menuitem"
      onClick={(event) => {
        onClick();
        closeMenu();
        event.currentTarget.blur();
      }}
      disabled={disabled}
      title={title}
    >
      <span className="menu-item-label">{label}</span>
      {shortcut ? <span className="menu-shortcut">{shortcut}</span> : null}
    </button>
  );
}

// File/Edit/Insert/View expose the same command-layer callbacks as the previous
// flat toolbar. Undo/redo enabled-state is driven by useSyncExternalStore over
// the UndoManager stack so it stays reactive without re-rendering on every model
// change.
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
  onNewDoc,
  onNewCanvas,
  onSplitTextBlock,
  onArrangeNearbyTextBlocks,
  onOpenDocument,
  onSaveDocument,
  onSaveAsDocument,
  canStartNewDocument,
  canSplitTextBlock,
  canArrangeNearbyTextBlocks,
}: ToolbarProps) {
  useSyncExternalStore(dispatcher.onStackChange, dispatcher.getStackKey, dispatcher.getStackKey);
  const canUndo = dispatcher.canUndo();
  const canRedo = dispatcher.canRedo();
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const closeMenu = (): void => setOpenMenu(null);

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
      <div className="menu-bar" role="menubar" aria-label="Topos command menus">
        <ToolbarMenu label="File" openMenu={openMenu} setOpenMenu={setOpenMenu}>
          <MenuItem
            label="New Doc"
            onClick={onNewDoc}
            closeMenu={closeMenu}
            disabled={!canStartNewDocument}
            title={canStartNewDocument ? 'Start a clean Doc workspace' : 'Save or finish editing before starting a new document'}
          />
          <MenuItem
            label="New Canvas"
            onClick={onNewCanvas}
            closeMenu={closeMenu}
            disabled={!canStartNewDocument}
            title={canStartNewDocument ? 'Start a clean Canvas workspace' : 'Save or finish editing before starting a new document'}
          />
          <MenuItem
            label="Open"
            shortcut="Cmd/Ctrl+O"
            onClick={onOpenDocument}
            closeMenu={closeMenu}
            disabled={!canOpenDocument || documentState.dirty}
            title={documentState.dirty ? 'Save before opening another document' : 'Open a Topos document'}
          />
          <MenuItem
            label="Save"
            shortcut="Cmd/Ctrl+S"
            onClick={onSaveDocument}
            closeMenu={closeMenu}
            disabled={!documentState.dirty}
            title="Save through the current document repository"
          />
          <MenuItem
            label="Save As"
            shortcut="Shift+Cmd/Ctrl+S"
            onClick={onSaveAsDocument}
            closeMenu={closeMenu}
            title="Choose a new Topos document path through the current document repository"
          />
        </ToolbarMenu>
        <ToolbarMenu label="Edit" openMenu={openMenu} setOpenMenu={setOpenMenu}>
          <MenuItem
            label="Undo"
            shortcut="Cmd/Ctrl+Z"
            onClick={() => dispatcher.undo()}
            closeMenu={closeMenu}
            disabled={!canUndo}
            title="Undo (⌘/Ctrl+Z)"
          />
          <MenuItem
            label="Redo"
            shortcut="Shift+Cmd/Ctrl+Z"
            onClick={() => dispatcher.redo()}
            closeMenu={closeMenu}
            disabled={!canRedo}
            title="Redo (⌘/Ctrl+Shift+Z)"
          />
          <MenuItem
            label="Delete"
            shortcut="Del"
            onClick={onDelete}
            closeMenu={closeMenu}
            disabled={selectionSize === 0}
            title="Delete (Del)"
          />
          <MenuItem
            label="Split Text Block"
            onClick={onSplitTextBlock}
            closeMenu={closeMenu}
            disabled={!canSplitTextBlock}
            title={canSplitTextBlock ? 'Split the selected text block into two editable objects' : 'Select one text block with at least two non-empty paragraphs'}
          />
          <MenuItem
            label="Arrange Nearby Text Blocks"
            onClick={onArrangeNearbyTextBlocks}
            closeMenu={closeMenu}
            disabled={!canArrangeNearbyTextBlocks}
            title={canArrangeNearbyTextBlocks ? 'Align nearby text blocks into consistent columns' : 'Select a text block with nearby text blocks'}
          />
        </ToolbarMenu>
        <ToolbarMenu label="Insert" openMenu={openMenu} setOpenMenu={setOpenMenu}>
          <MenuItem label="Text" onClick={onAddText} closeMenu={closeMenu} title="Add a text box and start typing" />
          <MenuItem label="Formula" onClick={onAddFormula} closeMenu={closeMenu} title="Add a standalone formula" />
          <MenuItem label="Rectangle" onClick={addRect} closeMenu={closeMenu} title="Add a rectangle (creates one undo step)" />
          <MenuItem label="Line" onClick={addLine} closeMenu={closeMenu} title="Add a line (creates one undo step)" />
          <MenuItem label="Arrow" onClick={addArrow} closeMenu={closeMenu} title="Add an arrow (creates one undo step)" />
        </ToolbarMenu>
        <ToolbarMenu label="View" openMenu={openMenu} setOpenMenu={setOpenMenu}>
          <MenuItem
            label="Reset Zoom"
            shortcut="100%"
            onClick={onResetZoom}
            closeMenu={closeMenu}
            title="Reset zoom to 100%"
          />
        </ToolbarMenu>
      </div>
      <div className="toolbar-status" aria-label="Document status">
        <span className="workspace-mode" title="Workspace mode">
          {workspaceModeLabel(documentState.workspaceMode)}
        </span>
        <span
          className={`doc-title${documentState.dirty ? ' dirty' : ''}`}
          title={documentError ?? documentState.displayName}
        >
          {documentState.displayName}
        </span>
        <span className="zoom" title="Current zoom">
          {Math.round(camera.k * 100)}%
        </span>
      </div>
    </div>
  );
}
