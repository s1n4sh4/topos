import { memo, type PointerEvent } from 'react';
import type { Id, Obj } from '../model/types';
import type { ResizeHandle } from '../interaction/state-machine';

type BoxObj = Extract<Obj, { type: 'rect' | 'ellipse' }>;

interface SelectionResizeHandlesProps {
  obj: BoxObj;
  zoom: number;
  onResizeStart: (e: PointerEvent<HTMLElement>, id: Id, handle: ResizeHandle) => void;
}

const HANDLES: ResizeHandle[] = ['nw', 'ne', 'sw', 'se'];

const HANDLE_TRANSFORMS: Record<ResizeHandle, string> = {
  nw: 'translate(-50%, -50%)',
  ne: 'translate(50%, -50%)',
  sw: 'translate(-50%, 50%)',
  se: 'translate(50%, 50%)',
};

export const SelectionResizeHandles = memo(function SelectionResizeHandles({
  obj,
  zoom,
  onResizeStart,
}: SelectionResizeHandlesProps) {
  const size = 10 / zoom;
  return (
    <>
      {HANDLES.map((handle) => {
        const point = handlePoint(obj, handle);
        return (
          <button
            key={handle}
            type="button"
            data-adornment-for={obj.id}
            data-resize-handle={handle}
            data-drag-transform={HANDLE_TRANSFORMS[handle]}
            aria-label={`Resize ${handle}`}
            className={`resize-handle resize-handle-${handle}`}
            style={{
              left: point.x,
              top: point.y,
              width: size,
              height: size,
            }}
            onPointerDown={(e) => onResizeStart(e, obj.id, handle)}
          />
        );
      })}
    </>
  );
});

function handlePoint(obj: BoxObj, handle: ResizeHandle): { x: number; y: number } {
  const right = obj.x + obj.w;
  const bottom = obj.y + obj.h;
  switch (handle) {
    case 'nw':
      return { x: obj.x, y: obj.y };
    case 'ne':
      return { x: right, y: obj.y };
    case 'sw':
      return { x: obj.x, y: bottom };
    case 'se':
      return { x: right, y: bottom };
  }
}
