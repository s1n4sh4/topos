import { useEffect, useMemo, useReducer, useRef, type ReactNode } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import type { CommandDispatcher } from '../commands/dispatch';
import type { Obj, TextContent } from '../model/types';
import { textContentFromDoc } from '../model/textContent';
import { Math, MathLivePreview, demathifyDoc, mathifyDoc } from './math/math';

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
  const editor = useEditor({
    extensions: useMemo(() => [StarterKit, Math, MathLivePreview], []),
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

  // Commit when the editor loses focus (e.g. user clicks another focusable
  // element). The committedRef guard prevents a double commit when Escape also
  // blurs. NOTE: the format toolbar buttons preventDefault on pointerdown so they
  // never steal focus — otherwise clicking a button would blur → commit → exit.
  useEffect(() => {
    if (!editor) return;
    const handler = (): void => doCommitRef.current();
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
        background: '#fff',
        border: '2px solid #6366f1',
        borderRadius: 4,
        outline: 'none',
      }}
    >
      <FormatToolbar editor={editor} />
      <EditorContent editor={editor} />
    </div>
  );
}

// Floating rich-text controls shown above the editing box. Each button uses the
// StarterKit commands already loaded — no new extensions. Buttons preventDefault
// on pointerdown so focus (and thus the ProseMirror selection) stays in the
// editor; clicking would otherwise blur and commit the edit.
function FormatToolbar({ editor }: { editor: Editor | null }) {
  if (!editor) return null;
  const isActive = (name: string, attrs?: Record<string, unknown>): boolean =>
    editor.isActive(name, attrs);
  return (
    <div className="fmt-toolbar" contentEditable={false}>
      <FmtBtn label="B" title="Bold (⌘/Ctrl+B)" active={isActive('bold')}
        run={() => editor.chain().focus().toggleBold().run()} style={{ fontWeight: 700 }} />
      <FmtBtn label="I" title="Italic (⌘/Ctrl+I)" active={isActive('italic')}
        run={() => editor.chain().focus().toggleItalic().run()} style={{ fontStyle: 'italic' }} />
      <FmtBtn label="S" title="Strikethrough" active={isActive('strike')}
        run={() => editor.chain().focus().toggleStrike().run()} style={{ textDecoration: 'line-through' }} />
      <FmtBtn label="<>" title="Inline code" active={isActive('code')}
        run={() => editor.chain().focus().toggleCode().run()} mono />
      <span className="fmt-sep" />
      <FmtBtn label="H1" title="Heading 1" active={isActive('heading', { level: 1 })}
        run={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} />
      <FmtBtn label="H2" title="Heading 2" active={isActive('heading', { level: 2 })}
        run={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} />
      <span className="fmt-sep" />
      <FmtBtn label="•" title="Bullet list" active={isActive('bulletList')}
        run={() => editor.chain().focus().toggleBulletList().run()} />
      <FmtBtn label="1." title="Numbered list" active={isActive('orderedList')}
        run={() => editor.chain().focus().toggleOrderedList().run()} />
    </div>
  );
}

function FmtBtn({
  label,
  title,
  active,
  run,
  style,
  mono,
}: {
  label: ReactNode;
  title: string;
  active: boolean;
  run: () => void;
  style?: React.CSSProperties;
  mono?: boolean;
}) {
  return (
    <button
      type="button"
      className={`fmt-btn${active ? ' active' : ''}${mono ? ' mono' : ''}`}
      title={title}
      // Keep focus (and the ProseMirror selection) in the editor: preventing the
      // mousedown default stops the button from becoming the focus target, so the
      // editor never blurs → never commits + exits when a button is clicked.
      onMouseDown={(e) => e.preventDefault()}
      onClick={run}
      style={style}
    >
      {label}
    </button>
  );
}
