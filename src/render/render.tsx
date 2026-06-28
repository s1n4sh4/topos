import { memo, useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties, type ReactElement } from 'react';
import type { BBox, Id, Obj, Snapshot } from '../model/types';
import { textContentFromDoc } from '../model/textContent';
import { textContentToHtml, hydrateMath } from './textHtml';
import { KaTeXView } from './KaTeXView';
import { getMeasuredSize, setMeasuredSize } from './measure';

// Pure render: a function of (snapshot, selection) -> DOM/SVG. No camera read
// (objects live in world coords inside the .world div, which carries the camera
// transform), no Yjs, no mutation. Selection highlight is driven by the Set.

const SELECTED_OUTLINE = '2px solid #6366f1';
const TEXT_LINE_HEIGHT = 20; // px per line (fontSize 14 * 1.4 ≈ 19.6)
const TEXT_PADDING = 16; // 8px top + 8px bottom

export function renderObjects(
  snapshot: Snapshot,
  selection: ReadonlySet<Id>,
  editingId: Id | null = null,
): ReactElement {
  return (
    <>
      {snapshot.z.map((id) => {
        const obj = snapshot.objects.get(id);
        if (!obj) return null;
        if (id === editingId) return null;
        return <ObjectView key={obj.id} obj={obj} selected={selection.has(id)} />;
      })}
    </>
  );
}

const ObjectView = memo(function ObjectView({ obj, selected }: { obj: Obj; selected: boolean }): ReactElement {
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
      return <TextView key={obj.id} obj={obj} selected={selected} />;
    case 'formula':
      return <FormulaView key={obj.id} obj={obj} selected={selected} />;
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
});

function TextView({ obj, selected }: { obj: Extract<Obj, { type: 'text' }>; selected: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const renderedHtmlRef = useRef<string | null>(null);
  const html = useMemo(() => textContentToHtml(obj.content), [obj.content]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (renderedHtmlRef.current !== html) {
      el.innerHTML = html;
      renderedHtmlRef.current = html;
    }
    hydrateMath(el);
  }, [html]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = (): void => setMeasuredSize(obj.id, { w: el.offsetWidth, h: el.offsetHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [obj.id]);
  return (
    <div
      data-id={obj.id}
      className="obj text"
      style={boxStyle(obj.x, obj.y, obj.w, undefined, false, {
        pointerEvents: 'none',
      })}
    >
      <div
        ref={ref}
        data-hit-id={obj.id}
        className="rich-text rich-text-hit"
        style={{
          display: 'inline-block',
          maxWidth: '100%',
          padding: 8,
          fontFamily: 'system-ui, sans-serif',
          fontSize: 14,
          lineHeight: 1.4,
          color: '#111',
          outline: selected ? SELECTED_OUTLINE : undefined,
          outlineOffset: 1,
          pointerEvents: 'auto',
        }}
      />
    </div>
  );
}

function FormulaView({ obj, selected }: { obj: Extract<Obj, { type: 'formula' }>; selected: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = (): void => setMeasuredSize(obj.id, { w: el.offsetWidth, h: el.offsetHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [obj.id]);
  return (
    <div
      ref={ref}
      data-id={obj.id}
      className="obj formula"
      style={boxStyle(obj.x, obj.y, obj.w, undefined, selected, {
        padding: 8,
        background: '#fff',
        border: '1px solid #e5e7eb',
        borderRadius: 6,
      })}
    >
      <KaTeXView latex={obj.latex} displayMode />
    </div>
  );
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
      const m = getMeasuredSize(obj.id);
      if (m) return { x: obj.x, y: obj.y, w: m.w, h: m.h };
      const text = textContentFromDoc(obj.content);
      const lines = Math.max(1, text.split('\n').length);
      return { x: obj.x, y: obj.y, w: obj.w, h: lines * TEXT_LINE_HEIGHT + TEXT_PADDING };
    }
    case 'formula': {
      const m = getMeasuredSize(obj.id);
      return { x: obj.x, y: obj.y, w: m?.w ?? obj.w, h: m?.h ?? 56 };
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
