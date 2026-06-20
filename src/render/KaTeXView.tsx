import { useLayoutEffect, useRef } from 'react';
import katex from 'katex';

interface KaTeXViewProps {
  latex: string;
  // displayMode = block (centered, larger); inline = within text. Formula
  // objects are block-level; the TipTap math node (later) uses inline.
  displayMode?: boolean;
}

/**
 * Render a LaTeX string into a ref'd element via katex.render (imperative).
 * throwOnError:false so malformed LaTeX renders fallback text instead of
 * throwing. KaTeX uses `em` units internally, so the output scales correctly
 * under the world container's CSS `transform: scale(k)` — no special handling.
 *
 * Stateless from the model's perspective: it never mutates, only paints.
 */
export function KaTeXView({ latex, displayMode = true }: KaTeXViewProps) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const renderKey = `${displayMode ? 'display' : 'inline'}:${latex}`;
    if (el.dataset.katexKey === renderKey && el.firstChild) return;
    el.dataset.katexKey = renderKey;
    // Clear first so re-render doesn't append to stale output.
    el.textContent = '';
    try {
      katex.render(latex, el, {
        displayMode,
        throwOnError: false,
        output: 'html',
      });
    } catch {
      // throwOnError is false, so this is unreachable in practice; keep the
      // guard so a future option change can't crash the canvas.
      el.textContent = latex;
    }
  });

  return <div ref={ref} className="katex-out" />;
}
