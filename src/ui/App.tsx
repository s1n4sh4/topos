import { useEffect, useMemo, useState } from 'react';
import { nanoid } from 'nanoid';
import { ModelStore } from '../model/store';
import { CommandDispatcher } from '../commands/dispatch';
import { DocumentSession } from '../model/documentRepository';
import { createEmptySnapshot } from '../model/documentTemplates';
import { type WorkspaceMode, workspaceModeLabel } from '../model/documentMode';
import { createRuntimeDocumentRepository } from '../platform/runtimeDocumentRepository';
import { useSnapshot } from './useSnapshot';
import { useDocumentSessionState } from './useDocumentSessionState';
import { renderObjects } from '../render/render';
import { LineEndpointHandles } from '../render/LineEndpointHandles';
import { SelectionResizeHandles } from '../render/SelectionResizeHandles';
import { TextObjectEditor } from '../render/TextObjectEditor';
import { FormulaEditor } from '../render/FormulaEditor';
import { Toolbar } from './Toolbar';
import { useInteraction } from '../interaction/useInteraction';
import { screenToWorld, viewportCenterWorld } from '../camera/transform';
import { estimateTextBlockHeight, planArrangeNearbyTextBlocks } from '../model/arrangeTextBlocks';
import { splitTextContent, textDocFromString } from '../model/textContent';
import type { Obj } from '../model/types';
import { selectionPresentation } from './selectionPresentation';
import { documentShortcutFromKeyDown } from './documentShortcuts';

// Wires the model + command layer + interaction engine to the DOM. The viewport
// owns the pointer/wheel/keyboard handlers; the .world div carries the camera
// transform and holds the objects (in world units). The marquee is a viewport
// child drawn in screen space.
export function App() {
  const [store] = useState(() => new ModelStore());
  const [dispatcher] = useState(() => new CommandDispatcher(store));
  const [documentRuntime] = useState(() => createRuntimeDocumentRepository());
  const [documentSession] = useState(
    () => new DocumentSession(store, dispatcher, documentRuntime.repository),
  );
  const [documentError, setDocumentError] = useState<string | null>(null);
  const [workspaceEntryOpen, setWorkspaceEntryOpen] = useState(true);
  const snapshot = useSnapshot(store);
  const documentState = useDocumentSessionState(documentSession);

  useEffect(
    () => () => {
      documentSession.destroy();
      store.destroy();
    },
    [documentSession, store],
  );

  const {
    camera,
    selection,
    spaceHeld,
    editingId,
    editingIsNew,
    commitEditRef,
    viewportRef,
    worldRef,
    marqueeRef,
    hiddenAdornmentId,
    handlers,
    beginEdit,
    handleExit,
    resetZoom,
    deleteSelection,
    clearSelection,
    selectIds,
    startLineEndpoint,
    startResize,
  } = useInteraction({ dispatcher, snapshot });

  const {
    selectedObject: soleObj,
    lineEndpointObject,
    resizeObject,
    editingObject,
  } = selectionPresentation(snapshot, selection, hiddenAdornmentId, editingId);
  const canOpenDocument = documentRuntime.openableRepository !== null;
  const renderedObjects = useMemo(
    () => renderObjects(snapshot, selection, editingId),
    [snapshot, selection, editingId],
  );

  const worldCenter = () => {
    const rect = viewportRef.current?.getBoundingClientRect();
    return rect
      ? viewportCenterWorld(rect, camera)
      : screenToWorld(window.innerWidth / 2, window.innerHeight / 2, camera);
  };

  const addText = () => {
    const { wx, wy } = worldCenter();
    const id = nanoid();
    dispatcher.dispatch({
      kind: 'addObject',
      obj: { id, type: 'text', x: wx - 150, y: wy - 20, w: 300, content: textDocFromString('') },
    });
    beginEdit(id, true);
  };

  const addFormula = () => {
    const { wx, wy } = worldCenter();
    const id = nanoid();
    dispatcher.dispatch({
      kind: 'addObject',
      obj: { id, type: 'formula', x: wx - 130, y: wy - 30, w: 260, latex: 'x^2' },
    });
    beginEdit(id, true);
  };

  const saveDocument = async (): Promise<void> => {
    try {
      if (documentState.ref) {
        await documentSession.save();
      } else {
        await documentSession.saveAs(documentState.displayName);
      }
      setDocumentError(null);
    } catch (err) {
      setDocumentError(err instanceof Error ? err.message : String(err));
    }
  };

  const saveAsDocument = async (): Promise<void> => {
    try {
      await documentSession.saveAs(documentState.displayName);
      setDocumentError(null);
    } catch (err) {
      setDocumentError(err instanceof Error ? err.message : String(err));
    }
  };

  const openDocument = async (): Promise<void> => {
    const repository = documentRuntime.openableRepository;
    if (!repository || documentState.dirty || editingId !== null) return;
    try {
      const ref = await repository.pickOpenRef();
      if (!ref) {
        setDocumentError(null);
        return;
      }
      await documentSession.open(ref);
      setDocumentError(null);
    } catch (err) {
      setDocumentError(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const plan = documentShortcutFromKeyDown(event, {
        canOpenDocument,
        dirty: documentState.dirty,
        editing: editingId !== null,
      });
      if (plan.kind === 'none') return;

      event.preventDefault();
      if (plan.kind === 'save') {
        commitEditRef.current?.();
        void saveDocument();
      } else if (plan.kind === 'saveAs') {
        commitEditRef.current?.();
        void saveAsDocument();
      } else if (plan.allowed) {
        void openDocument();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    canOpenDocument,
    commitEditRef,
    documentState.dirty,
    editingId,
    openDocument,
    saveAsDocument,
    saveDocument,
  ]);

  const chooseWorkspaceMode = (workspaceMode: WorkspaceMode): void => {
    documentSession.setWorkspaceMode(workspaceMode);
    setWorkspaceEntryOpen(false);
  };

  const startNewDocument = (workspaceMode: WorkspaceMode): void => {
    if (documentState.dirty || editingId) return;
    handleExit();
    clearSelection();
    documentSession.newUntitled(workspaceMode, createEmptySnapshot());
    resetZoom();
    setDocumentError(null);
    setWorkspaceEntryOpen(false);
  };

  const canSplitTextBlock =
    editingId === null &&
    soleObj?.type === 'text' &&
    splitTextContent(soleObj.content) !== null;
  const arrangeTextBlockPlacements = useMemo(
    () => editingId === null ? planArrangeNearbyTextBlocks(snapshot.objects, selection) : [],
    [editingId, snapshot.objects, selection],
  );
  const canArrangeNearbyTextBlocks = arrangeTextBlockPlacements.length > 0;

  const arrangeNearbyTextBlocks = (): void => {
    if (editingId !== null) return;
    if (arrangeTextBlockPlacements.length === 0) return;
    dispatcher.dispatch({ kind: 'arrangeTextBlocks', placements: arrangeTextBlockPlacements });
    setDocumentError(null);
  };

  const splitSelectedTextBlock = (): void => {
    if (editingId !== null || !soleObj || soleObj.type !== 'text') return;
    const split = splitTextContent(soleObj.content);
    if (!split) return;
    const firstId = nanoid();
    const secondId = nanoid();
    const firstObj: Obj = { ...soleObj, id: firstId, content: split.first };
    const secondObj: Obj = {
      id: secondId,
      type: 'text',
      x: soleObj.x,
      y: soleObj.y + estimateTextBlockHeight(split.first, soleObj.w) + 16,
      w: soleObj.w,
      content: split.second,
    };
    dispatcher.dispatch({
      kind: 'replaceObjectWithObjects',
      id: soleObj.id,
      objs: [firstObj, secondObj],
    });
    selectIds([secondId]);
    setDocumentError(null);
  };

  return (
    <>
      <Toolbar
        dispatcher={dispatcher}
        camera={camera}
        documentState={documentState}
        documentError={documentError}
        canOpenDocument={canOpenDocument}
        selectionSize={selection.size}
        onResetZoom={resetZoom}
        onDelete={deleteSelection}
        onAddText={addText}
        onAddFormula={addFormula}
        onNewDoc={() => startNewDocument('doc')}
        onNewCanvas={() => startNewDocument('canvas')}
        onSplitTextBlock={splitSelectedTextBlock}
        onArrangeNearbyTextBlocks={arrangeNearbyTextBlocks}
        onOpenDocument={() => void openDocument()}
        onSaveDocument={() => void saveDocument()}
        onSaveAsDocument={() => void saveAsDocument()}
        canStartNewDocument={!documentState.dirty && editingId === null}
        canSplitTextBlock={canSplitTextBlock}
        canArrangeNearbyTextBlocks={canArrangeNearbyTextBlocks}
      />
      {workspaceEntryOpen && (
        <WorkspaceEntry
          mode={documentState.workspaceMode}
          onChoose={chooseWorkspaceMode}
        />
      )}
      <div
        ref={viewportRef}
        className={`viewport ${documentState.workspaceMode}-mode${spaceHeld ? ' space' : ''}`}
        {...handlers}
      >
        <div ref={worldRef} className="world">
          {documentState.workspaceMode === 'doc' && <div className="doc-page-guide" aria-hidden="true" />}
          {renderedObjects}
          {lineEndpointObject && (
            <LineEndpointHandles
              obj={lineEndpointObject}
              zoom={camera.k}
              onEndpointStart={startLineEndpoint}
            />
          )}
          {resizeObject && (
            <SelectionResizeHandles
              obj={resizeObject}
              zoom={camera.k}
              onResizeStart={startResize}
            />
          )}
          {editingObject && (
            <EditingSurface
              obj={editingObject}
              isNew={editingIsNew}
              dispatcher={dispatcher}
              commitRef={commitEditRef}
              onExit={handleExit}
            />
          )}
        </div>
        <div ref={marqueeRef} className="marquee" style={{ display: 'none' }} />
      </div>
    </>
  );
}

function WorkspaceEntry({
  mode,
  onChoose,
}: {
  mode: WorkspaceMode;
  onChoose: (mode: WorkspaceMode) => void;
}) {
  return (
    <div className="workspace-entry" aria-label="Workspace entry">
      {(['doc', 'canvas'] as const).map((entryMode) => (
        <button
          key={entryMode}
          type="button"
          className={entryMode === mode ? 'active' : ''}
          onClick={() => onChoose(entryMode)}
          title={`Use ${workspaceModeLabel(entryMode)} workspace`}
        >
          {workspaceModeLabel(entryMode)}
        </button>
      ))}
    </div>
  );
}

function EditingSurface({
  obj,
  isNew,
  dispatcher,
  commitRef,
  onExit,
}: {
  obj: Obj;
  isNew: boolean;
  dispatcher: CommandDispatcher;
  commitRef: React.MutableRefObject<(() => void) | null>;
  onExit: () => void;
}) {
  if (obj.type === 'text') {
    return (
      <TextObjectEditor
        obj={obj}
        isNew={isNew}
        dispatcher={dispatcher}
        commitRef={commitRef}
        onExit={onExit}
      />
    );
  }
  if (obj.type === 'formula') {
    return (
      <FormulaEditor
        obj={obj}
        isNew={isNew}
        dispatcher={dispatcher}
        commitRef={commitRef}
        onExit={onExit}
      />
    );
  }
  return null;
}
