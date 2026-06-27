import type { CSSProperties, ReactElement } from 'react';
import type { BBox, Id, Obj, Snapshot } from '../model/types';

// Pure render: a function of (snapshot, selection) -> DOM/SVG. No camera read
// (objects live in world coords inside the .world div, which carries the camera
// transform), no Yjs, no mutation. Selection highlight is driven by the Set.

const SELECTED_OUTLINE = '2px solid #6366f1';
const TEXT_LINE_HEIGHT = 20; // px per line (fontSize 14 * 1.4 ≈ 19.6)
const TEXT_PADDING = 16; // 8px top + 8px bottom

export function renderObjects(snapshot: Snapshot, selection: ReadonlySet<Id>): ReactElement {
  return (
    <>
      {snapshot.z.map((id) => {
        const obj = snapshot.objects.get(id);
        if (!obj) return null;
        return renderObject(obj, selection.has(id));
      })}
    </>
  );
}

function renderObject(obj: Obj, selected: boolean): ReactElement {
  switch (obj.type) {
    case 'rect':
      return (
        <div
          key={obj.id}
          data-id={obj.id}
          className="obj rect"
          style={boxStyle(obj.x, obj.y, obj.w, obj.h, selected, {
            border: `1px solid ${obj.stroke}`,
            background: obj.fill,
          })}
        />
      );
    case 'ellipse':
      return (
        <div
          key={obj.id}
          data-id={obj.id}
          className="obj ellipse"
          style={boxStyle(obj.x, obj.y, obj.w, obj.h, selected, {
            border: `1px solid ${obj.stroke}`,
            background: obj.fill,
            borderRadius: '50%',
          })}
        />
      );
    case 'text':
      return (
        <div
          key={obj.id}
          data-id={obj.id}
          className="obj text"
          style={boxStyle(obj.x, obj.y, obj.w, undefined, selected, {
            padding: 8,
            whiteSpace: 'pre-wrap',
            fontFamily: 'system-ui, sans-serif',
            fontSize: 14,
            lineHeight: 1.4,
            color: '#111',
          })}
        >
          {obj.content}
        </div>
      );
    case 'line':
    case 'arrow': {
      const minX = Math.min(obj.x1, obj.x2);
      const minY = Math.min(obj.y1, obj.y2);
      const w = Math.max(1, Math.abs(obj.x2 - obj.x1));
      const h = Math.max(1, Math.abs(obj.y2 - obj.y1));
      const lx1 = obj.x1 - minX;
      const ly1 = obj.y1 - minY;
      const lx2 = obj.x2 - minX;
      const ly2 = obj.y2 - minY;
      const markerId = `arrow-${obj.id}`;
      return (
        <svg
          key={obj.id}
          data-id={obj.id}
          className="obj line"
          width={w}
          height={h}
          viewBox={`0 0 ${w} ${h}`}
          style={{
            position: 'absolute',
            left: minX,
            top: minY,
            width: w,
            height: h,
            overflow: 'visible',
            outline: selected ? SELECTED_OUTLINE : undefined,
            outlineOffset: 1,
          }}
        >
          {obj.type === 'arrow' ? (
            <defs>
              <marker
                id={markerId}
                markerWidth="10"
                markerHeight="10"
                refX="8"
                refY="3"
                orient="auto"
                markerUnits="strokeWidth"
              >
                <path d="M0,0 L8,3 L0,6 Z" fill={obj.stroke} />
              </marker>
            </defs>
          ) : null}
          <line
            x1={lx1}
            y1={ly1}
            x2={lx2}
            y2={ly2}
            stroke="transparent"
            strokeWidth={14}
            pointerEvents="stroke"
          />
          <line
            x1={lx1}
            y1={ly1}
            x2={lx2}
            y2={ly2}
            stroke={obj.stroke}
            strokeWidth={2}
            markerEnd={obj.type === 'arrow' ? `url(#${markerId})` : undefined}
            pointerEvents="none"
          />
        </svg>
      );
    }
  }
}

function boxStyle(
  x: number,
  y: number,
  w: number,
  h: number | undefined,
  selected: boolean,
  extra: CSSProperties,
): CSSProperties {
  return {
    position: 'absolute',
    left: x,
    top: y,
    width: w,
    height: h,
    boxSizing: 'border-box',
    outline: selected ? SELECTED_OUTLINE : undefined,
    outlineOffset: 1,
    ...extra,
  };
}

// Bounding box in world units for hit-test + marquee. (Text height is estimated;
// the rendered selection outline uses the div's real auto-height, so the visual
// is accurate — only hit-testing uses this estimate.)
export function objBBox(obj: Obj): BBox {
  switch (obj.type) {
    case 'rect':
    case 'ellipse':
      return { x: obj.x, y: obj.y, w: obj.w, h: obj.h };
    case 'text': {
      const lines = Math.max(1, obj.content.split('\n').length);
      return { x: obj.x, y: obj.y, w: obj.w, h: lines * TEXT_LINE_HEIGHT + TEXT_PADDING };
    }
    case 'line':
    case 'arrow': {
      const minX = Math.min(obj.x1, obj.x2);
      const minY = Math.min(obj.y1, obj.y2);
      return {
        x: minX,
        y: minY,
        w: Math.max(1, Math.abs(obj.x2 - obj.x1)),
        h: Math.max(1, Math.abs(obj.y2 - obj.y1)),
      };
    }
  }
}
