import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import type { CommandDispatcher } from '../commands/dispatch';
import type { Obj, TextContent, TextNode, BBox } from '../model/types';
import { textContentFromDoc } from '../model/textContent';
import { blocksToObject } from '../model/document';
import { Math, MathLivePreview, demathifyDoc, mathifyDoc, stripEmptyMath } from './math/math';
import { MultiSelect, getMarkedRanges, type MarkedRange } from './multiSelect';
import { MarkdownShortcuts } from './markdownShortcuts';

interface TextObjectEditorProps {
  obj: Extract<Obj, { type: 'text' }>;
  // True when this edit session created the object (double-click empty, +Text).
  // On commit, an empty NEW object is removed instead of saved as empty.
  isNew: boolean;
  dispatcher: CommandDispatcher;
  // useInteraction registers its "commit the current edit" trigger here so a
  // pointerdown outside the editor can flush the edit before exiting.
  commitRef: React.MutableRefObject<(() => void) | null>;
  onExit: () => void;
  // Resolve a non-overlapping spot for a popped-out note (anti-stacking). Provided
  // by App, which has the snapshot; returns a top-left near the requested box.
  resolvePlacement: (box: { x: number; y: number; w: number; h: number }) => { x: number; y: number };
}

/**
 * The editing surface for one text object. Mounts a TipTap editor initialized
 * from the object's stored JSON doc. Typing updates the editor's internal
 * ProseMirror state ONLY — onUpdate is a no-op, so there is no per-keystroke
 * dispatch, no Yjs churn, and no canvas re-render. Exactly ONE setObjectContent
 * command is dispatched on blur / Escape (one undo step), then onExit() unmounts
 * this surface and the static renderer takes over.
 */
export function TextObjectEditor({ obj, isNew, dispatcher, commitRef, onExit, resolvePlacement }: TextObjectEditorProps) {
  const committedRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const editor = useEditor({
    extensions: useMemo(() => [StarterKit, Math, MathLivePreview, MultiSelect, MarkdownShortcuts], []),
    content: obj.content,
    editable: true,
    // No per-keystroke commit — the whole point of the hot-path rule.
    onUpdate: () => {},
    editorProps: {
      attributes: { class: 'tiptap-edit', 'data-editing': 'true' },
      handleKeyDown: (_view, e) => {
        if (e.key === 'Escape') {
          doCommitRef.current();
          return true;
        }
        return false;
      },
    },
  });

  // Keep a ref to the latest commit so handleKeyDown / onBlur never close over a
  // stale editor instance.
  const doCommit = (): void => {
    if (committedRef.current || !editor) return;
    committedRef.current = true;
    // Strip abandoned empty math delimiters (e.g. an auto-paired `$$$$` the user
    // never filled in), then render any `$…$` source still sitting in plain text
    // so leaving the editor renders math the input rules didn't catch (paste,
    // edits).
    stripEmptyMath(editor);
    mathifyDoc(editor);
    const content = editor.getJSON() as unknown as TextContent;
    if (isNew && textContentFromDoc(content).trim() === '') {
      // Abandoned new text box: remove it so empty clicks don't litter.
      dispatcher.dispatch({ kind: 'removeObjects', ids: [obj.id] });
    } else {
      dispatcher.dispatch({ kind: 'setObjectContent', id: obj.id, content });
    }
    onExit();
  };
  const doCommitRef = useRef(doCommit);
  doCommitRef.current = doCommit;

  // Register/unregister the commit trigger for external callers (useInteraction).
  useEffect(() => {
    commitRef.current = () => doCommitRef.current();
    return () => {
      commitRef.current = null;
    };
  }, [commitRef]);

  // On mount: turn any stored math atoms back into `$…$` source so they live-
  // preview (and can be edited as source), then focus so typing works immediately.
  useEffect(() => {
    if (!editor) return;
    demathifyDoc(editor);
    editor.commands.focus();
  }, [editor]);

  // True while the right-click menu is open, so the blur it causes (focus moves to
  // a menu item in a sibling portal) does NOT commit + exit the editor. Menu
  // commands refocus the editor, so editing continues seamlessly.
  const menuOpenRef = useRef(false);

  // Commit when the editor loses focus (e.g. user clicks another focusable
  // element) — UNLESS the menu is open (interacting with it). The committedRef
  // guard also prevents a double commit when Escape also blurs.
  useEffect(() => {
    if (!editor) return;
    const handler = (): void => {
      if (menuOpenRef.current) return;
      doCommitRef.current();
    };
    editor.on('blur', handler);
    return () => {
      editor.off('blur', handler);
    };
  }, [editor]);

  // Re-render the toolbar when the editor's selection/marks change so the active
  // (highlighted) buttons stay in sync. This re-renders only this small editor
  // component, not the canvas, and never dispatches — the hot-path rule (no
  // per-keystroke model commit) is preserved.
  const [, forceTick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!editor) return;
    const handler = (): void => forceTick();
    editor.on('transaction', handler);
    return () => {
      editor.off('transaction', handler);
    };
  }, [editor]);

  // Right-click menu position (screen px) while open, else null.
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);

  // Pop the SELECTED part out of the doc onto the canvas as its own object: the
  // exact selected slice is removed from the editor (the doc reflows) and re-added
  // as one extracted note — both in a single `extractBlock` command (one undo
  // step). A lone $$…$$ selection pops out as a formula. The note lands beside the
  // selection and is anti-stacked so notes don't pile up.
  const popOutSelection = (): void => {
    if (!editor) return;
    // Gather the ranges to pop: the inline multi-selection set if any, else the
    // current selection, else (collapsed, no marks) the block at the cursor — so
    // the action is never a silent no-op. Then merge overlaps in document order.
    const marked = getMarkedRanges(editor.state);
    const sel = editor.state.selection;
    let ranges: MarkedRange[] =
      marked.length > 0 ? [...marked] : sel.to > sel.from ? [{ from: sel.from, to: sel.to }] : [];
    if (ranges.length === 0) {
      const $f = sel.$from;
      const f = $f.depth >= 1 ? $f.before(1) : 0;
      const t = $f.depth >= 1 ? $f.after(1) : editor.state.doc.content.size;
      ranges = [{ from: f, to: t }];
    }
    ranges.sort((a, b) => a.from - b.from);
    const merged: MarkedRange[] = [];
    for (const r of ranges) {
      const last = merged[merged.length - 1];
      if (last && r.from <= last.to) last.to = r.to > last.to ? r.to : last.to;
      else merged.push({ ...r });
    }

    // One note per disjoint selection: each merged range becomes its OWN popped-
    // out object placed beside the part it came from, so a multi-selection does
    // NOT get jumbled into one note (each part lands beside its own source). Only
    // ranges that yield content become notes — and only those are deleted from
    // the doc — so nothing selected is silently dropped.
    const localBoxes: BBox[] = [];
    const pops: { range: MarkedRange; obj: Obj }[] = [];
    for (const r of merged) {
      const sliced = editor.state.doc.slice(r.from, r.to).content.toJSON();
      const blocks: TextNode[] = Array.isArray(sliced) ? (sliced as TextNode[]) : [];
      if (blocks.length === 0) continue;
      const preferred = placeBesideSelection(editor, containerRef.current, obj, r.from);
      // Anti-stack against existing canvas objects (resolvePlacement) AND notes
      // popped earlier in this same call (localBoxes — the model isn't updated
      // until the single dispatch below, so resolvePlacement can't see them). The
      // two are interleaved to a fixed point: a local nudge can land on a canvas
      // object, which the next resolvePlacement pass then clears.
      const box = placeNoteBox(preferred, localBoxes, resolvePlacement);
      localBoxes.push(box);
      pops.push({ range: r, obj: blocksToObject(blocks, { x: box.x, y: box.y }) });
    }
    if (pops.length === 0) return;

    // Delete only the popped ranges, high→low, in ONE editor transaction marked
    // non-undoable. Non-undoable is essential: this deletion mirrors the
    // extractBlock Yjs step, so it must NOT enter ProseMirror's own history —
    // otherwise Cmd+Z in the editor would un-delete just these slices (diverging
    // from Yjs) and a later commit would re-serialize them, duplicating the
    // popped content across the doc and the notes.
    const tr = editor.state.tr;
    for (let i = pops.length - 1; i >= 0; i--) tr.delete(pops[i].range.from, pops[i].range.to);
    tr.setMeta('addToHistory', false);
    editor.view.dispatch(tr);
    const content = editor.getJSON() as unknown as TextContent;
    // One extractBlock = one undo step for the whole multi-pop (doc edit + N notes).
    dispatcher.dispatch({ kind: 'extractBlock', docId: obj.id, content, objs: pops.map((p) => p.obj) });
  };

  // Match the static 'doc' page look (padding/radius) so entering edit doesn't
  // shift the layout; typography is handled by `.obj.text.doc .tiptap-edit` in CSS.
  const doc = obj.variant === 'doc';
  return (
    <div
      ref={containerRef}
      data-id={obj.id}
      data-editing="true"
      className={`obj text editing${doc ? ' doc' : ''}`}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        menuOpenRef.current = true;
        setMenu({ x: e.clientX, y: e.clientY });
      }}
      style={{
        position: 'absolute',
        left: obj.x,
        top: obj.y,
        width: obj.w,
        boxSizing: 'border-box',
        // Cap the height and scroll while editing tall content (a doc gets a taller
        // pane than a plain text block). The wheel handler lets this scroll natively.
        maxHeight: doc ? 640 : 420,
        overflowY: 'auto',
        padding: doc ? '28px 40px' : 8,
        background: '#fff',
        border: '2px solid #6366f1',
        borderRadius: doc ? 10 : 4,
        outline: 'none',
      }}
    >
      <EditorContent editor={editor} />
      {menu && editor && (
        <EditorContextMenu
          editor={editor}
          pos={menu}
          onClose={() => {
            menuOpenRef.current = false;
            setMenu(null);
          }}
          onPopOut={doc ? popOutSelection : undefined}
        />
      )}
    </div>
  );
}

// Where a popped-out note should land: just right of the doc, vertically aligned
// with the selection's top (so it sits beside the part it came from). Converts the
// selection's screen position to world units via the editor's on-screen rect (which
// also gives the live zoom). Falls back to the doc's top if coords aren't available.
// The doc editor scrolls internally (maxHeight + overflow-y), so coordsAtPos returns
// the VISIBLE (scroll-adjusted) screen position — container.scrollTop (in world px,
// since the camera scale is on the ancestor .world) is added back to recover the
// true content offset, otherwise notes land too high on scrolled docs.
function placeBesideSelection(
  editor: Editor,
  container: HTMLElement | null,
  obj: Extract<Obj, { type: 'text' }>,
  pos: number,
): { x: number; y: number } {
  const x = obj.x + obj.w + 40;
  const rect = container?.getBoundingClientRect();
  if (!rect || rect.width <= 0) return { x, y: obj.y };
  const k = rect.width / obj.w; // screen px per world px (current zoom)
  const size = editor.state.doc.content.size;
  const clamped = pos < 0 ? 0 : pos > size ? size : pos;
  const top = editor.view.coordsAtPos(clamped).top; // screen px (scroll-adjusted)
  const scrollTop = container?.scrollTop ?? 0; // world px scrolled within the pane
  return { x, y: obj.y + (top - rect.top) / k + scrollTop };
}

// Two world-space boxes overlap iff they intersect on BOTH axes.
function boxesOverlap(a: BBox, b: BBox): boolean {
  return !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
}

// Find a non-overlapping spot for a freshly popped note: nudge it down past
// existing canvas objects (resolvePlacement) AND past notes already placed in
// this same pop (localBoxes), iterating to a fixed point. resolvePlacement only
// knows about objects already in the model, so without the local pass two notes
// from one multi-pop (whose sources share a line) could land on top of each
// other; and without re-running resolvePlacement, a local nudge could drop a
// note onto a canvas object. Both passes only nudge DOWN, so this converges.
// (Note height is estimated at 140 — the note isn't laid out yet — matching
// resolvePlacement's own estimate.)
function placeNoteBox(
  preferred: { x: number; y: number },
  localBoxes: BBox[],
  resolvePlacement: (box: BBox) => { x: number; y: number },
): BBox {
  const box: BBox = { x: preferred.x, y: preferred.y, w: 320, h: 140 };
  for (let guard = 0; guard < 200; guard++) {
    const before = box.y;
    box.y = resolvePlacement(box).y; // clear existing canvas objects
    const localHit = localBoxes.find((b) => boxesOverlap(box, b));
    if (localHit) box.y = localHit.y + localHit.h + 16; // clear same-round notes
    if (box.y === before) break; // stable
  }
  return box;
}

// The text editor's right-click menu: rich-text formatting plus (for docs) a
// "Pop out selection" action. Rendered through a portal to <body> so the camera
// transform on the canvas can't clip or mis-position it. Items preventDefault on
// mousedown so the editor keeps focus + its selection while the command runs.
function EditorContextMenu({
  editor,
  pos,
  onClose,
  onPopOut,
}: {
  editor: Editor;
  pos: { x: number; y: number };
  onClose: () => void;
  onPopOut?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Close on a click outside the menu, or on Escape. The Escape listener is in the
  // capture phase so it closes the menu WITHOUT reaching the editor (which would
  // otherwise commit + exit on Escape).
  useEffect(() => {
    const onDown = (e: PointerEvent): void => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [onClose]);

  const isActive = (name: string, attrs?: Record<string, unknown>): boolean =>
    editor.isActive(name, attrs);
  // Run a command then close the menu.
  const cmd = (run: () => void) => (): void => {
    run();
    onClose();
  };

  return createPortal(
    <div
      ref={ref}
      className="context-menu"
      style={{ left: pos.x, top: pos.y }}
      // React events bubble through the React tree (not the DOM), so without this a
      // pointerdown on the menu would reach the viewport's handler, which — seeing a
      // target outside the editor — would commit + exit the edit. Stop it here.
      onPointerDown={(e) => e.stopPropagation()}
    >
      <MenuItem label="Bold" hint="⌘B" active={isActive('bold')}
        run={cmd(() => editor.chain().focus().toggleBold().run())} />
      <MenuItem label="Italic" hint="⌘I" active={isActive('italic')}
        run={cmd(() => editor.chain().focus().toggleItalic().run())} />
      <MenuItem label="Strikethrough" active={isActive('strike')}
        run={cmd(() => editor.chain().focus().toggleStrike().run())} />
      <MenuItem label="Inline code" active={isActive('code')}
        run={cmd(() => editor.chain().focus().toggleCode().run())} />
      <div className="context-menu-sep" />
      <MenuItem label="Heading 1" active={isActive('heading', { level: 1 })}
        run={cmd(() => editor.chain().focus().toggleHeading({ level: 1 }).run())} />
      <MenuItem label="Heading 2" active={isActive('heading', { level: 2 })}
        run={cmd(() => editor.chain().focus().toggleHeading({ level: 2 }).run())} />
      <MenuItem label="Bullet list" active={isActive('bulletList')}
        run={cmd(() => editor.chain().focus().toggleBulletList().run())} />
      <MenuItem label="Numbered list" active={isActive('orderedList')}
        run={cmd(() => editor.chain().focus().toggleOrderedList().run())} />
      {onPopOut && (
        <>
          <div className="context-menu-sep" />
          <MenuItem label="⤴ Pop out selection" run={cmd(onPopOut)} />
        </>
      )}
    </div>,
    // Portal into the React root container (NOT document.body): the menu must live
    // inside the createRoot tree for React's delegated click/mousedown to fire, yet
    // outside the camera-transformed `.world` so `position: fixed` lands on screen.
    document.getElementById('root') ?? document.body,
  );
}

function MenuItem({
  label,
  hint,
  active,
  run,
}: {
  label: string;
  hint?: string;
  active?: boolean;
  run: () => void;
}) {
  return (
    <button
      type="button"
      className={`context-menu-item${active ? ' active' : ''}`}
      // Keep focus (and the ProseMirror selection) in the editor: preventing the
      // mousedown default stops the item from becoming the focus target, so the
      // editor never blurs → never commits + exits when an item is clicked.
      onMouseDown={(e) => e.preventDefault()}
      onClick={run}
    >
      <span className="context-menu-label">{label}</span>
      {hint && <span className="context-menu-hint">{hint}</span>}
    </button>
  );
}
