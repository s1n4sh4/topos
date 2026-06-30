import { useEffect, useMemo, useRef, useState } from 'react';
import { TextSelection } from '@tiptap/pm/state';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import type { CommandDispatcher } from '../commands/dispatch';
import type { Obj, TextContent } from '../model/types';
import { textContentFromDoc } from '../model/textContent';
import {
  Math,
  MathLivePreview,
  activeDisplayMathEndPosition,
  activeDisplayMathPreview,
  demathifyDoc,
  mathifyDoc,
  renderKatex,
} from './math/math';
import { MarkdownLivePreview } from './markdownLivePreview';
import {
  handlePairedDelimiterBeforeInput,
  handlePairedDelimiterKey,
  handlePairedDelimiterTextInput,
} from './pairedDelimiters';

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
}

/**
 * The editing surface for one text object. Mounts a TipTap editor initialized
 * from the object's stored JSON doc. Typing updates the editor's internal
 * ProseMirror state ONLY — onUpdate is a no-op, so there is no per-keystroke
 * dispatch, no Yjs churn, and no canvas re-render. Exactly ONE setObjectContent
 * command is dispatched on blur / Escape (one undo step), then onExit() unmounts
 * this surface and the static renderer takes over.
 */
export function TextObjectEditor({ obj, isNew, dispatcher, commitRef, onExit }: TextObjectEditorProps) {
  const committedRef = useRef(false);
  const [displayMathPreview, setDisplayMathPreview] = useState<string | null>(null);
  const editor = useEditor({
    extensions: useMemo(() => [StarterKit, Math, MathLivePreview, MarkdownLivePreview], []),
    content: obj.content,
    editable: true,
    // No per-keystroke commit — the whole point of the hot-path rule.
    onUpdate: () => {},
    editorProps: {
      attributes: { class: 'tiptap-edit', 'data-editing': 'true' },
      handleDOMEvents: {
        beforeinput: (view, event) => handlePairedDelimiterBeforeInput(view, event),
      },
      handleKeyDown: (_view, e) => {
        if (e.key === 'Escape') {
          doCommitRef.current();
          return true;
        }
        if (e.key === 'End') {
          const displayMathEnd = activeDisplayMathEndPosition(_view.state);
          if (displayMathEnd !== null) {
            _view.dispatch(
              _view.state.tr.setSelection(TextSelection.create(_view.state.doc, displayMathEnd)).scrollIntoView(),
            );
            return true;
          }
        }
        if (handlePairedDelimiterKey(_view, e)) return true;
        return false;
      },
      handleTextInput: (view, from, to, text) => handlePairedDelimiterTextInput(view, from, to, text),
    },
  });

  // Keep a ref to the latest commit so handleKeyDown / onBlur never close over a
  // stale editor instance.
  const doCommit = (): void => {
    if (committedRef.current || !editor) return;
    committedRef.current = true;
    // Render any `$…$` source still sitting in plain text before serializing, so
    // leaving the editor renders math the input rules didn't catch (paste, edits).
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

  useEffect(() => {
    if (!editor) return;
    const updatePreview = (): void => {
      setDisplayMathPreview(activeDisplayMathPreview(editor.state));
    };
    updatePreview();
    editor.on('update', updatePreview);
    editor.on('selectionUpdate', updatePreview);
    editor.on('transaction', updatePreview);
    return () => {
      editor.off('update', updatePreview);
      editor.off('selectionUpdate', updatePreview);
      editor.off('transaction', updatePreview);
    };
  }, [editor]);

  // Commit when the editor loses focus (e.g. user clicks another focusable
  // element). The committedRef guard prevents a double commit when Escape also
  // blurs.
  useEffect(() => {
    if (!editor) return;
    const handler = (): void => doCommitRef.current();
    editor.on('blur', handler);
    return () => {
      editor.off('blur', handler);
    };
  }, [editor]);

  return (
    <div
      data-id={obj.id}
      data-editing="true"
      className="obj text editing"
      style={{
        position: 'absolute',
        left: obj.x,
        top: obj.y,
        width: obj.w,
        boxSizing: 'border-box',
        padding: 8,
        border: '2px solid #6366f1',
        borderRadius: 4,
        outline: 'none',
      }}
    >
      <EditorContent editor={editor} />
      {displayMathPreview !== null && <DisplayMathDraftPreview latex={displayMathPreview} />}
    </div>
  );
}

function DisplayMathDraftPreview({ latex }: { latex: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const renderKey = `display:${latex}`;
    if (el.dataset.katexKey === renderKey && el.firstChild) return;
    el.dataset.katexKey = renderKey;
    el.textContent = '';
    renderKatex(el, latex, true);
  }, [latex]);

  return <div ref={ref} className="math-draft-preview" aria-hidden="true" />;
}
