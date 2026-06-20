import type { CSSProperties, PointerEvent, RefObject } from 'react';
import type { Id, Obj } from '../model/types';
import { isRotatable } from '../model/types';
import type { HandleDir, LineEndpoint } from '../interaction/state-machine';
import { objBBox } from './render';

// Resize-handle overlay for the single selected object. Sits inside the
// (camera-transformed) .world div as a sibling of the objects, positioned at the
// object's bounding box. Handles are kept a CONSTANT screen size by dividing
// their size by the zoom (they live in the scaled world). This is paint-only;
// dragging a handle calls back into the interaction engine via onResizeStart.

const HANDLE_PX = 9; // on-screen handle size
const BORDER_PX = 1.5; // on-screen handle border
const ROTATE_OFFSET_PX = 22; // on-screen gap from the top edge to the rotate knob

// Fractional position of each handle within the bbox (0 = left/top, 1 = right/bottom).
const POS: Record<HandleDir, { l: number; t: number }> = {
  nw: { l: 0, t: 0 },
  n: { l: 0.5, t: 0 },
  ne: { l: 1, t: 0 },
  e: { l: 1, t: 0.5 },
  se: { l: 1, t: 1 },
  s: { l: 0.5, t: 1 },
  sw: { l: 0, t: 1 },
  w: { l: 0, t: 0.5 },
};

const CURSOR: Record<HandleDir, string> = {
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  nw: 'nwse-resize',
  se: 'nwse-resize',
};

const BOX_HANDLES: HandleDir[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
// Text/formula have no model height (content-driven), so only width is resizable.
const WIDTH_HANDLES: HandleDir[] = ['e', 'w'];

interface SelectionHandlesProps {
  obj: Obj;
  zoom: number;
  onResizeStart: (e: PointerEvent, id: Id, handle: HandleDir) => void;
  onLineEndpointStart: (e: PointerEvent, id: Id, endpoint: LineEndpoint) => void;
  onRotateStart: (e: PointerEvent, id: Id) => void;
  handlesRef: RefObject<HTMLDivElement | null>;
}

export function SelectionHandles({
  obj,
  zoom,
  onResizeStart,
  onLineEndpointStart,
  onRotateStart,
  handlesRef,
}: SelectionHandlesProps) {
  const bb = objBBox(obj);
  const size = HANDLE_PX / zoom;
  const border = BORDER_PX / zoom;
  if (obj.type === 'line' || obj.type === 'arrow') {
    return (
      <div
        ref={handlesRef}
        className="resize-handles"
        style={{
          position: 'absolute',
          left: bb.x,
          top: bb.y,
          width: bb.w,
          height: bb.h,
          pointerEvents: 'none',
        }}
      >
        <LineEndpointHandle
          obj={obj}
          endpoint="start"
          size={size}
          border={border}
          onLineEndpointStart={onLineEndpointStart}
        />
        <LineEndpointHandle
          obj={obj}
          endpoint="end"
          size={size}
          border={border}
          onLineEndpointStart={onLineEndpointStart}
        />
      </div>
    );
  }

  const box = obj.type === 'rect' || obj.type === 'ellipse';
  const handles = box ? BOX_HANDLES : WIDTH_HANDLES;
  const rotation = isRotatable(obj) ? obj.rotation ?? 0 : 0;

  return (
    <div
      ref={handlesRef}
      className="resize-handles"
      data-rot={rotation}
      style={{
        position: 'absolute',
        left: bb.x,
        top: bb.y,
        width: bb.w,
        height: bb.h,
        // Rotate the overlay about its center to hug the rotated object.
        transform: rotation ? `rotate(${rotation}rad)` : undefined,
        pointerEvents: 'none',
      }}
    >
      <div
        data-rotate
        title="Drag to rotate · double-click to straighten"
        onPointerDown={(e) => onRotateStart(e, obj.id)}
        style={{
          position: 'absolute',
          left: '50%',
          top: 0,
          width: size,
          height: size,
          transform: `translate(-50%, -50%) translateY(${-ROTATE_OFFSET_PX / zoom}px)`,
          background: '#fff',
          border: `${border}px solid #6366f1`,
          borderRadius: '50%',
          boxSizing: 'border-box',
          cursor: 'grab',
          pointerEvents: 'auto',
          touchAction: 'none',
        }}
      />
      {handles.map((h) => {
        const p = POS[h];
        const style: CSSProperties = {
          position: 'absolute',
          left: `${p.l * 100}%`,
          top: `${p.t * 100}%`,
          width: size,
          height: size,
          transform: 'translate(-50%, -50%)',
          background: '#fff',
          border: `${border}px solid #6366f1`,
          borderRadius: 2,
          boxSizing: 'border-box',
          cursor: CURSOR[h],
          pointerEvents: 'auto',
          touchAction: 'none',
        };
        return (
          <div
            key={h}
            data-handle={h}
            style={style}
            onPointerDown={(e) => onResizeStart(e, obj.id, h)}
          />
        );
      })}
    </div>
  );
}

function LineEndpointHandle({
  obj,
  endpoint,
  size,
  border,
  onLineEndpointStart,
}: {
  obj: Extract<Obj, { type: 'line' | 'arrow' }>;
  endpoint: LineEndpoint;
  size: number;
  border: number;
  onLineEndpointStart: (e: PointerEvent, id: Id, endpoint: LineEndpoint) => void;
}) {
  const bb = objBBox(obj);
  const x = endpoint === 'start' ? obj.x1 : obj.x2;
  const y = endpoint === 'start' ? obj.y1 : obj.y2;
  const left = ((x - bb.x) / bb.w) * 100;
  const top = ((y - bb.y) / bb.h) * 100;
  return (
    <div
      data-line-endpoint={endpoint}
      title={endpoint === 'start' ? 'Drag line start' : 'Drag line end'}
      onPointerDown={(e) => onLineEndpointStart(e, obj.id, endpoint)}
      style={{
        position: 'absolute',
        left: `${left}%`,
        top: `${top}%`,
        width: size,
        height: size,
        transform: 'translate(-50%, -50%)',
        background: '#fff',
        border: `${border}px solid #6366f1`,
        borderRadius: 2,
        boxSizing: 'border-box',
        cursor: 'crosshair',
        pointerEvents: 'auto',
        touchAction: 'none',
      }}
    />
  );
}

// Whether an object exposes resize handles. Text (width) and rect/ellipse (full)
// have a meaningful box to resize. Lines/arrows resize via endpoint handles.
// Formulas are content-sized (the glyphs don't scale with box width), so excluded.
export function isResizable(obj: Obj): boolean {
  return obj.type === 'rect' || obj.type === 'ellipse' || obj.type === 'text' || obj.type === 'line' || obj.type === 'arrow';
}
