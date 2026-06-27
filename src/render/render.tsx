import { useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties, type ReactElement } from 'react';
import type { BBox, Id, Obj, Snapshot } from '../model/types';
import { isRotatable } from '../model/types';
import { textContentFromDoc } from '../model/textContent';
import { textContentToHtml, hydrateMath } from './textHtml';
import { KaTeXView } from './KaTeXView';
import { getMeasuredSize, setMeasuredSize } from './measure';

// Pure render: a function of (snapshot, selection) -> DOM/SVG. No camera read
// (objects live in world coords inside the .world div, which carries the camera
// transform), no Yjs, no mutation. Selection highlight is driven by the Set.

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
        // The object being edited is rendered as an editor surface by App, not
        // by the static renderer — skip it here to avoid a double render.
        if (id === editingId) return null;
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
          data-rot={obj.rotation ?? 0}
          className={cls('obj rect', selected)}
          style={boxStyle(obj.x, obj.y, obj.w, obj.h, obj.rotation, {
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
          data-rot={obj.rotation ?? 0}
          className={cls('obj ellipse', selected)}
          style={boxStyle(obj.x, obj.y, obj.w, obj.h, obj.rotation, {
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
          className={cls('obj line', selected)}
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

// Text render with a measured size (same pattern as FormulaView): a
// ResizeObserver reports the real wrapped height into the measure cache so
// hit-test / marquee match the on-screen box (wrapping is accounted for, not
// just newline count). Paints only — never mutates the model.
function TextView({ obj, selected }: { obj: Extract<Obj, { type: 'text' }>; selected: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  // Serialize to HTML so marks/headings/lists render (recomputed only when this
  // object's content reference changes — i.e. on a committed edit, never per move).
  const html = useMemo(() => textContentToHtml(obj.content), [obj.content]);
  // Hydrate inline math placeholders into KaTeX whenever the HTML changes. The
  // ResizeObserver below then picks up the post-render size for hit-testing.
  useLayoutEffect(() => {
    if (ref.current) hydrateMath(ref.current);
  });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = (): void => setMeasuredSize(obj.id, { w: el.offsetWidth, h: el.offsetHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [obj.id]);
  // variant 'doc' = a wide, Obsidian-like page: roomy padding, comfortable
  // typography, and a soft paper card so it reads as a document among free objects.
  const doc = obj.variant === 'doc';
  const extra: CSSProperties = doc
    ? {
        padding: '28px 40px',
        fontFamily: 'system-ui, sans-serif',
        fontSize: 15,
        lineHeight: 1.7,
        color: '#1f2328',
        background: '#fff',
        border: '1px solid #e5e7eb',
        borderRadius: 10,
        boxShadow: '0 1px 4px rgba(0, 0, 0, 0.08)',
      }
    : { padding: 8, fontFamily: 'system-ui, sans-serif', fontSize: 14, lineHeight: 1.4, color: '#111' };
  return (
    <div
      key={obj.id}
      ref={ref}
      data-id={obj.id}
      data-rot={obj.rotation ?? 0}
      className={cls(`obj text rich-text${doc ? ' doc' : ''}`, selected)}
      style={boxStyle(obj.x, obj.y, obj.w, undefined, obj.rotation, extra)}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

// Formula render with a measured size: a ResizeObserver reports the real
// rendered box (world units) into the measure cache so hit-test / marquee
// match the on-screen formula instead of a hardcoded height. The component
// still only paints — it never mutates the model.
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
      key={obj.id}
      data-id={obj.id}
      data-rot={obj.rotation ?? 0}
      className={cls('obj formula', selected)}
      style={boxStyle(obj.x, obj.y, obj.w, undefined, obj.rotation, {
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

// Append the `selected` class so selection (and the :hover affordance) are
// driven by CSS rather than inline styles — see index.css.
function cls(base: string, selected: boolean): string {
  return selected ? `${base} selected` : base;
}

function boxStyle(
  x: number,
  y: number,
  w: number,
  h: number | undefined,
  rotation: number | undefined,
  extra: CSSProperties,
): CSSProperties {
  return {
    position: 'absolute',
    left: x,
    top: y,
    width: w,
    height: h,
    boxSizing: 'border-box',
    // Rotation is about the element's center (the default transform-origin).
    ...(rotation ? { transform: `rotate(${rotation}rad)` } : null),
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
      // Prefer the measured wrapped size; fall back to the line-count estimate
      // until the text has been laid out at least once.
      const m = getMeasuredSize(obj.id);
      if (m) return { x: obj.x, y: obj.y, w: m.w, h: m.h };
      const text = textContentFromDoc(obj.content);
      const lines = Math.max(1, text.split('\n').length);
      return { x: obj.x, y: obj.y, w: obj.w, h: lines * TEXT_LINE_HEIGHT + TEXT_PADDING };
    }
    case 'formula': {
      // Prefer the measured rendered size (world units); fall back to an
      // estimate until the formula has been laid out at least once.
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

// Axis-aligned bounds that ACCOUNT for rotation (objBBox is the object's local,
// unrotated box). Used by marquee + hit broad-phase + snap so a rotated object's
// footprint is correct. For unrotated objects it equals objBBox.
export function objAABB(obj: Obj): BBox {
  const bb = objBBox(obj);
  const rot = isRotatable(obj) ? obj.rotation ?? 0 : 0;
  if (!rot) return bb;
  const cx = bb.x + bb.w / 2;
  const cy = bb.y + bb.h / 2;
  const cos = Math.abs(Math.cos(rot));
  const sin = Math.abs(Math.sin(rot));
  const ew = (bb.w / 2) * cos + (bb.h / 2) * sin;
  const eh = (bb.w / 2) * sin + (bb.h / 2) * cos;
  return { x: cx - ew, y: cy - eh, w: ew * 2, h: eh * 2 };
}
