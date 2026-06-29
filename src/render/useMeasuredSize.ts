import { useEffect, type RefObject } from 'react';
import { clearMeasuredSize, setMeasuredSize } from '../geometry/measure';
import type { Id } from '../model/types';

export function useMeasuredSize(id: Id, ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const measure = (): void => {
      setMeasuredSize(id, { w: el.offsetWidth, h: el.offsetHeight });
    };

    measure();

    if (typeof ResizeObserver === 'undefined') {
      return () => clearMeasuredSize(id);
    }

    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      ro.disconnect();
      clearMeasuredSize(id);
    };
  }, [id, ref]);
}
