import { useState } from 'react';
import { ModelStore } from '../model/store';
import { CommandDispatcher } from '../commands/dispatch';
import { IDENTITY_CAMERA } from '../camera/types';
import { useSnapshot } from './useSnapshot';
import { renderObjects } from '../render/render';
import { Toolbar } from './Toolbar';

// Step 4: command layer + toolbar (Add rect / Undo / Redo). Camera is still
// identity and there's no interaction yet — just verifying create/undo/redo.
export function App() {
  const [store] = useState(() => new ModelStore());
  const [dispatcher] = useState(() => new CommandDispatcher(store));
  const snapshot = useSnapshot(store);

  return (
    <>
      <Toolbar
        dispatcher={dispatcher}
        camera={IDENTITY_CAMERA}
        selectionSize={0}
        onResetZoom={() => {
          /* wired in step 5 */
        }}
      />
      <div className="viewport">
        <div className="world">{renderObjects(snapshot, new Set())}</div>
      </div>
    </>
  );
}
