import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { EditorState, Prec } from '@codemirror/state';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorView, lineNumbers } from '@codemirror/view';
import { javascript } from '@codemirror/lang-javascript';
import { tags } from '@lezer/highlight';
import { getCM, Vim, vim } from '@replit/codemirror-vim';
import { basicSetup } from 'codemirror';
import { FileTsIcon, FileTextIcon } from '@phosphor-icons/react';

const actions = new WeakMap<EditorView, (command: 'save' | 'quit' | 'saveQuit', args: string) => void>();
Vim.defineEx('write', 'w', (cm, params) => actions.get(cm.cm6)?.('save', params.argString?.trim() ?? ''));
Vim.defineEx('quit', 'q', (cm, params) => actions.get(cm.cm6)?.('quit', params.argString?.trim() ?? ''));
Vim.defineEx('wq', undefined, (cm, params) => actions.get(cm.cm6)?.('saveQuit', params.argString?.trim() ?? ''));
Vim.defineEx('xit', 'x', (cm, params) => actions.get(cm.cm6)?.('saveQuit', params.argString?.trim() ?? ''));

const vimKeyGuard = Prec.highest(EditorView.domEventHandlers({
  keydown(event, view) {
    if (event.isComposing || event.altKey || event.metaKey) return false;
    const cm = getCM(view);
    const mode = cm?.state.vim;
    if (!cm || !mode) return false;

    // Support Escape, Ctrl+[, and Ctrl+c to exit Insert / Visual mode natively.
    const isEsc = !event.ctrlKey && !event.shiftKey &&
      (event.key === 'Escape' || (event.key === 'Unidentified' && event.code === 'Escape'));
    const isCtrlEsc = event.ctrlKey && !event.shiftKey &&
      (event.key === '[' || event.code === 'BracketLeft' || event.key.toLowerCase() === 'c');

    if (isEsc || isCtrlEsc) {
      if (!mode.insertMode && !mode.visualMode) return false;
      event.preventDefault();
      return Vim.multiSelectHandleKey(cm, '<Esc>', 'user') === true;
    }

    // Prevent default browser actions on core Vim Ctrl+* chords (redo, scroll, delete word, search)
    // while letting CodeMirror Vim process them directly.
    if (event.ctrlKey && !event.shiftKey) {
      const k = event.key.toLowerCase();
      if (['r', 'w', 'd', 'u', 'f', 'b', 'n', 'p', 'o', 'i', 'e', 'y', 'a', 'x'].includes(k)) {
        event.preventDefault();
      }
    }
    return false;
  },
}));

const palette = syntaxHighlighting(HighlightStyle.define([
  { tag: [tags.comment, tags.lineComment], color: '#777990', fontStyle: 'italic' },
  { tag: [tags.keyword, tags.definitionKeyword], color: '#cba9ff' },
  { tag: [tags.string, tags.special(tags.string)], color: '#efb28b' },
  { tag: [tags.number, tags.bool], color: '#efb28b' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: '#9ee1d2' },
  { tag: [tags.variableName, tags.propertyName], color: '#d8d9e7' },
  { tag: tags.typeName, color: '#f5c27e' },
  { tag: [tags.operator, tags.punctuation], color: '#aaacc0' },
]));

const theme = EditorView.theme({
  '&': { height: '100%', color: '#d8d9e7', backgroundColor: '#11121b' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--mono)', fontSize: '13px', lineHeight: '1.8' },
  '.cm-content': { padding: '15px 0', caretColor: '#e8b0fb' },
  '.cm-line': { paddingLeft: '10px' },
  '.cm-gutters': { border: 'none', backgroundColor: '#11121b', color: '#777990', paddingLeft: '7px' },
  '.cm-activeLine': { backgroundColor: '#1e1b2c' },
  '.cm-activeLineGutter': { backgroundColor: '#1e1b2c', color: '#d7c2ef' },
  '.cm-vim-panel': { fontFamily: 'var(--mono)' },
  '.cm-panels': { backgroundColor: '#2a2037', color: '#f0d7fa', borderColor: '#483355' },
  '.cm-cursor': { borderLeftColor: '#e8b0fb' },
}, { dark: true });

export interface EditorHandle {
  focus: () => void;
  hasNormalModeFocus: (target: EventTarget | null) => boolean;
}

export function Editor({ file, source, active, onSave, onClose, ref }: {
  file: string;
  source: string;
  active: boolean;
  onSave: (source: string) => boolean;
  onClose: () => void;
  ref: Ref<EditorHandle>;
}) {
  const mount = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView>(null);
  const initialSource = useRef(source);
  const callbacks = useRef({ onSave, onClose });
  const [notice, setNotice] = useState('');
  const [dirty, setDirty] = useState(false);
  callbacks.current = { onSave, onClose };

  useImperativeHandle(ref, () => ({
    focus: () => viewRef.current?.focus(),
    hasNormalModeFocus: target => {
      const view = viewRef.current;
      if (!view || !(target instanceof Node) || !view.contentDOM.contains(target)) return false;
      const mode = getCM(view)?.state.vim;
      return !!mode && !mode.insertMode && !mode.visualMode && !mode.exMode;
    },
  }), []);

  useEffect(() => {
    if (!mount.current) return;
    let saved = initialSource.current;
    const view = new EditorView({
      parent: mount.current,
      state: EditorState.create({
        doc: saved,
        extensions: [
          ...(active
            ? [vimKeyGuard, Prec.high(vim({ status: true })), basicSetup]
            : [lineNumbers(), EditorView.editable.of(false), EditorState.readOnly.of(true)]),
          ...(file.endsWith('.ts') ? [javascript({ typescript: true })] : []),
          palette, theme,
          EditorView.contentAttributes.of({ 'aria-label': active ? `Vim editor for ${file}` : `Saved ${file}` }),
          EditorView.updateListener.of(update => {
            if (update.docChanged) {
              setDirty(update.state.doc.toString() !== saved);
              setNotice('');
            }
          }),
        ],
      }),
    });
    viewRef.current = view;
    if (active) {
      actions.set(view, (command, args) => {
        const draft = view.state.doc.toString();
        if (command === 'quit') {
          if (args === '!' || (args === '' && draft === saved)) callbacks.current.onClose();
          else setNotice(args ? 'Use :q or :q!.' : 'Unsaved changes. Use :wq to save or :q! to discard.');
          return;
        }
        if (args) {
          setNotice('Use :w to save the current file, or :wq / :x to save and return to the terminal.');
          return;
        }
        if (!callbacks.current.onSave(draft)) {
          setNotice('Workspace is full or this file exceeds 16 KiB. Shorten it and try again.');
          return;
        }
        saved = draft;
        setDirty(false);
        setNotice(`${file} written`);
        if (command === 'saveQuit') callbacks.current.onClose();
      });
      view.focus();
    }
    return () => {
      actions.delete(view);
      viewRef.current = null;
      view.destroy();
    };
  }, [active, file]);

  const FileIcon = file.endsWith('.ts') ? FileTsIcon : FileTextIcon;
  return (
    <section className={`editor-panel${active ? ' editing' : ''}`} aria-label="Project editor" aria-keyshortcuts="Shift+E" data-tour="editor">
      <header className="pane-head">
        <span className="file-tab"><FileIcon size={16} /> {file}{dirty && <span aria-label="Unsaved changes"> *</span>}</span>
        <span className="editor-kind">{active ? 'VIM' : 'SAVED FILE'} · Shift+E</span>
      </header>
      <div className="editor-content" ref={mount} />
      <footer className="pane-foot">
        <span role="status">{notice || (active ? 'i insert · Esc / Ctrl+[ normal · :wq save & quit · Ctrl+r redo' : `vim ${file}`)}</span>
        {active && <button className="editor-escape" type="button" aria-label="Return to Vim Normal mode" onClick={() => {
          const view = viewRef.current;
          const cm = view && getCM(view);
          if (view && cm) {
            Vim.multiSelectHandleKey(cm, '<Esc>', 'user');
            view.focus();
          }
        }}>Esc</button>}
      </footer>
    </section>
  );
}
