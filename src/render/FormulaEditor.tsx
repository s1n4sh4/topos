import { useEffect, useRef, useState } from 'react';
import type { CommandDispatcher } from '../commands/dispatch';
import type { Obj } from '../model/types';

interface FormulaEditorProps {
  obj: Extract<Obj, { type: 'formula' }>;
  // True when this edit session created the object (+Formula). On commit, an
  // empty NEW formula is removed instead of saved as empty.
  isNew: boolean;
  dispatcher: CommandDispatcher;
  commitRef: React.MutableRefObject<(() => void) | null>;
  onExit: () => void;
}

/**
 * The editing surface for a formula object: a monospace textarea overlay
 * pre-filled with the object's raw LaTeX source. The user edits the LaTeX
 * manually (this is the "set formulas manually" affordance). One setFormulaLatex
 * command is dispatched on blur / Enter (one undo step); Escape reverts to the
 * original source and exits without committing.
 */
export function FormulaEditor({ obj, isNew, dispatcher, commitRef, onExit }: FormulaEditorProps) {
  const [draft, setDraft] = useState(obj.latex);
  const committedRef = useRef(false);
  const taRef = useRef<HTMLTextAreaElement>(null);

  const doCommit = (): void => {
    if (committedRef.current) return;
    committedRef.current = true;
    if (isNew && draft.trim() === '') {
      // Abandoned new formula: remove it.
      dispatcher.dispatch({ kind: 'removeObjects', ids: [obj.id] });
    } else if (draft !== obj.latex) {
      // Avoid an undo step when nothing changed.
      dispatcher.dispatch({ kind: 'setFormulaLatex', id: obj.id, latex: draft });
    }
    onExit();
  };
  const doCommitRef = useRef(doCommit);
  doCommitRef.current = doCommit;

  useEffect(() => {
    commitRef.current = () => doCommitRef.current();
    return () => {
      commitRef.current = null;
    };
  }, [commitRef]);

  // Focus on mount and select all so typing replaces the source.
  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.focus();
    ta.select();
  }, []);

  return (
    <div
      data-id={obj.id}
      data-editing="true"
      className="obj formula editing"
      style={{
        position: 'absolute',
        left: obj.x,
        top: obj.y,
        width: obj.w,
        boxSizing: 'border-box',
        padding: 8,
        background: '#fff',
        border: '2px solid #6366f1',
        borderRadius: 6,
        outline: 'none',
        zIndex: 6,
      }}
    >
      <div className="formula-editor-label">LaTeX</div>
      <textarea
        ref={taRef}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => doCommitRef.current()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            committedRef.current = true; // skip commit; revert
            onExit();
          } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            doCommitRef.current();
          }
        }}
        rows={3}
        spellCheck={false}
        style={{
          width: '100%',
          boxSizing: 'border-box',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
          fontSize: 13,
          padding: 6,
          border: '1px solid #d1d5db',
          borderRadius: 4,
          resize: 'vertical',
          outline: 'none',
        }}
      />
    </div>
  );
}
