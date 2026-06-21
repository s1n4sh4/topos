import { useState } from 'react';
import { ModelStore } from '../model/store';
import { CommandDispatcher } from '../commands/dispatch';
import { useSnapshot } from './useSnapshot';
import { renderObjects } from '../render/render';
import { SelectionHandles } from '../render/SelectionHandles';
import { Toolbar } from './Toolbar';
import { useInteraction } from '../interaction/useInteraction';

// Wires the model + command layer + interaction engine to the DOM. The viewport
// owns the pointer/wheel/keyboard handlers; the .world div carries the camera
// transform and holds the objects (in world units). The marquee is a viewport
// child drawn in screen space.
export function App() {
  const [store] = useState(() => new ModelStore());
  const [dispatcher] = useState(() => new CommandDispatcher(store));
  const snapshot = useSnapshot(store);

  const {
    camera,
    selection,
    spaceHeld,
    viewportRef,
    worldRef,
    marqueeRef,
    handlesRef,
    handlers,
    startResize,
    resetZoom,
    deleteSelection,
  } = useInteraction({ dispatcher, snapshot });

  const soleId = selection.size === 1 ? [...selection][0] : undefined;
  const soleObj = soleId ? snapshot.objects.get(soleId) : undefined;
  const resizeObj = soleObj && (soleObj.type === 'rect' || soleObj.type === 'ellipse') ? soleObj : undefined;

  return (
    <>
      <Toolbar
        dispatcher={dispatcher}
        camera={camera}
        selectionSize={selection.size}
        onResetZoom={resetZoom}
        onDelete={deleteSelection}
      />
      <div
        ref={viewportRef}
        className={`viewport${spaceHeld ? ' space' : ''}`}
        {...handlers}
      >
        <div ref={worldRef} className="world">
          {renderObjects(snapshot, selection)}
          {resizeObj && (
            <SelectionHandles
              obj={resizeObj}
              zoom={camera.k}
              overlayRef={handlesRef}
              onResizeStart={startResize}
            />
          )}
        </div>
        <div ref={marqueeRef} className="marquee" style={{ display: 'none' }} />
      </div>
    </>
  );
}
