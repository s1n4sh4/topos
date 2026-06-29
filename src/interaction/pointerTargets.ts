import type { ScreenPoint, ScreenRect } from '../camera/types';
import type { Id } from '../model/types';

interface ClosestTarget {
  closest(selector: string): Element | null;
}

interface EditableTarget {
  tagName: string;
  isContentEditable: boolean;
}

export function objectIdFromPointerTarget(target: EventTarget | null): Id | null {
  if (!hasClosest(target)) return null;
  const hit = target.closest('[data-hit-id]');
  const hitId = hit?.getAttribute('data-hit-id');
  if (hitId) return hitId;
  const el = target.closest('[data-id]');
  return el?.getAttribute('data-id') ?? null;
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!hasEditableShape(target)) return false;
  const tagName = target.tagName.toUpperCase();
  return tagName === 'INPUT' || tagName === 'TEXTAREA' || target.isContentEditable;
}

export function isScreenPointInsideRect(rect: ScreenRect, p: ScreenPoint): boolean {
  return (
    p.sx >= rect.left &&
    p.sx <= rect.left + rect.width &&
    p.sy >= rect.top &&
    p.sy <= rect.top + rect.height
  );
}

function hasClosest(target: EventTarget | null): target is EventTarget & ClosestTarget {
  return typeof (target as { closest?: unknown } | null)?.closest === 'function';
}

function hasEditableShape(target: EventTarget | null): target is EventTarget & EditableTarget {
  const candidate = target as { tagName?: unknown; isContentEditable?: unknown } | null;
  return typeof candidate?.tagName === 'string' && typeof candidate.isContentEditable === 'boolean';
}
