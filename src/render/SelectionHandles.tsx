import type { PointerEvent, Ref } from 'react';
import type { Id, Obj } from '../model/types';
import type { ResizeHandle } from '../interaction/state-machine';

type BoxObj = Extract<Obj, { type: 'rect' | 'ellipse' }>;

interface SelectionHandlesProps {
  obj: BoxObj;
  zoom: number;
  overlayRef: Ref<HTMLDivElement>;
  onResizeStart: (e: PointerEvent<HTMLElement>, id: Id, handle: ResizeHandle) => void;
}

const HANDLES: ResizeHandle[] = ['nw', 'ne', 'sw', 'se'];

export function SelectionHandles({ obj, zoom, overlayRef, onResizeStart }: SelectionHandlesProps) {
  const size = 10 / zoom;
  return (
    <div
      ref={overlayRef}
      className="resize-handles"
      style={{
        left: obj.x,
        top: obj.y,
        width: obj.w,
        height: obj.h,
      }}
    >
      {HANDLES.map((handle) => (
        <button
          key={handle}
          type="button"
          aria-label={`Resize ${handle}`}
          className={`resize-handle resize-handle-${handle}`}
          style={{ width: size, height: size }}
          onPointerDown={(e) => onResizeStart(e, obj.id, handle)}
        />
      ))}
    </div>
  );
}
