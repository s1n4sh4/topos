import { memo, type CSSProperties, type PointerEvent } from 'react';
import type { Id, Obj } from '../model/types';
import type { LineEndpoint } from '../interaction/state-machine';

type LineObj = Extract<Obj, { type: 'line' | 'arrow' }>;

interface LineEndpointHandlesProps {
  obj: LineObj;
  zoom: number;
  onEndpointStart: (e: PointerEvent<HTMLElement>, id: Id, endpoint: LineEndpoint) => void;
}

export const LineEndpointHandles = memo(function LineEndpointHandles({
  obj,
  zoom,
  onEndpointStart,
}: LineEndpointHandlesProps) {
  const size = 10 / zoom;
  return (
    <>
      <button
        type="button"
        data-adornment-for={obj.id}
        data-drag-transform="translate(-50%, -50%)"
        aria-label="Move line start"
        className="line-endpoint-handle"
        style={handleStyle(obj.x1, obj.y1, size)}
        onPointerDown={(e) => onEndpointStart(e, obj.id, 'start')}
      />
      <button
        type="button"
        data-adornment-for={obj.id}
        data-drag-transform="translate(-50%, -50%)"
        aria-label="Move line end"
        className="line-endpoint-handle"
        style={handleStyle(obj.x2, obj.y2, size)}
        onPointerDown={(e) => onEndpointStart(e, obj.id, 'end')}
      />
    </>
  );
});

function handleStyle(x: number, y: number, size: number): CSSProperties {
  return {
    left: x,
    top: y,
    width: size,
    height: size,
  };
}
