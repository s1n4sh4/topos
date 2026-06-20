import { useState } from 'react';
import { nanoid } from 'nanoid';
import { ModelStore } from '../model/store';
import { CommandDispatcher } from '../commands/dispatch';
import { useSnapshot } from './useSnapshot';
import { renderObjects } from '../render/render';
import { SelectionHandles, isResizable } from '../render/SelectionHandles';
import { TextObjectEditor } from '../render/TextObjectEditor';
import { FormulaEditor } from '../render/FormulaEditor';
import { Toolbar } from './Toolbar';
import { useInteraction } from '../interaction/useInteraction';
import { screenToWorld } from '../camera/transform';
import { textDocFromString } from '../model/textContent';
import type { Obj } from '../model/types';

export function App() {
  const [store] = useState(() => new ModelStore());
  const [dispatcher] = useState(() => new CommandDispatcher(store));
  const snapshot = useSnapshot(store);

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
    handlesRef,
    vGuideRef,
    hGuideRef,
    handlers,
    beginEdit,
    startResize,
    startLineEndpoint,
    startRotate,
    handleExit,
    resetZoom,
    deleteSelection,
    reorderSelection,
    groupSelection,
    ungroupSelection,
    organize,
  } = useInteraction({ dispatcher, snapshot });

  // World point at the center of the current viewport — used to place new
  // objects where the user is looking.
  const worldCenter = () => {
    const { wx, wy } = screenToWorld(window.innerWidth / 2, window.innerHeight / 2, camera);
    return { wx, wy };
  };

  const addText = () => {
    const { wx, wy } = worldCenter();
    const id = nanoid();
    dispatcher.dispatch({
      kind: 'addObject',
      obj: { id, type: 'text', x: wx - 150, y: wy - 20, w: 300, content: textDocFromString('') },
    });
    // Drop straight into edit mode so the user can type immediately.
    beginEdit(id, true);
  };

  const addFormula = () => {
    const { wx, wy } = worldCenter();
    const id = nanoid();
    dispatcher.dispatch({
      kind: 'addObject',
      obj: { id, type: 'formula', x: wx - 130, y: wy - 30, w: 260, latex: 'x^2' },
    });
    // Drop straight into edit mode so the user can set the LaTeX immediately.
    beginEdit(id, true);
  };

  const addRect = () => {
    const { wx, wy } = worldCenter();
    dispatcher.dispatch({
      kind: 'addObject',
      obj: { id: nanoid(), type: 'rect', x: wx - 60, y: wy - 40, w: 120, h: 80, stroke: '#10b981', fill: '#d1fae5' },
    });
  };

  const addEllipse = () => {
    const { wx, wy } = worldCenter();
    dispatcher.dispatch({
      kind: 'addObject',
      obj: { id: nanoid(), type: 'ellipse', x: wx - 60, y: wy - 45, w: 120, h: 90, stroke: '#f59e0b', fill: '#fef3c7' },
    });
  };

  const addLine = () => {
    const { wx, wy } = worldCenter();
    dispatcher.dispatch({
      kind: 'addObject',
      obj: { id: nanoid(), type: 'line', x1: wx - 80, y1: wy, x2: wx + 80, y2: wy, stroke: '#6b7280' },
    });
  };

  const addArrow = () => {
    const { wx, wy } = worldCenter();
    dispatcher.dispatch({
      kind: 'addObject',
      obj: { id: nanoid(), type: 'arrow', x1: wx - 80, y1: wy, x2: wx + 80, y2: wy, stroke: '#ef4444' },
    });
  };

  const editingObj = editingId ? snapshot.objects.get(editingId) : undefined;

  // Resize handles show for a single, resizable, non-editing selection.
  const soleId = selection.size === 1 ? [...selection][0] : undefined;
  const soleObj = soleId ? snapshot.objects.get(soleId) : undefined;
  const handleObj = soleObj && soleObj.id !== editingId && isResizable(soleObj) ? soleObj : undefined;

  return (
    <>
      <Toolbar
        dispatcher={dispatcher}
        camera={camera}
        selectionSize={selection.size}
        onResetZoom={resetZoom}
        onDelete={deleteSelection}
        onAddText={addText}
        onAddFormula={addFormula}
        onAddRect={addRect}
        onAddEllipse={addEllipse}
        onAddLine={addLine}
        onAddArrow={addArrow}
        onReorder={reorderSelection}
        onGroup={groupSelection}
        onUngroup={ungroupSelection}
        onOrganize={organize}
      />
      <div
        ref={viewportRef}
        className={`viewport${spaceHeld ? ' space' : ''}`}
        {...handlers}
      >
        <div ref={worldRef} className="world">
          {renderObjects(snapshot, selection, editingId)}
          {handleObj && (
            <SelectionHandles
              key={handleObj.id}
              obj={handleObj}
              zoom={camera.k}
              onResizeStart={startResize}
              onLineEndpointStart={startLineEndpoint}
              onRotateStart={startRotate}
              handlesRef={handlesRef}
            />
          )}
          {editingObj && (
            <EditingSurface
              key={editingObj.id}
              obj={editingObj}
              isNew={editingIsNew}
              dispatcher={dispatcher}
              commitRef={commitEditRef}
              onExit={handleExit}
            />
          )}
        </div>
        <div ref={marqueeRef} className="marquee" style={{ display: 'none' }} />
        <div ref={vGuideRef} className="snap-guide v" style={{ display: 'none' }} />
        <div ref={hGuideRef} className="snap-guide h" style={{ display: 'none' }} />
      </div>
    </>
  );
}

// Mounts the right editor for the object being edited. Rendered as a sibling of
// the static objects inside the (camera-transformed) world div so it sits in
// world coords and scales with zoom.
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
