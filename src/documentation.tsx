import { useLayoutEffect, useRef, useState } from 'react';
import { MagnifyingGlassIcon, XIcon } from '@phosphor-icons/react';
import { getTermColor, searchVocabulary } from './vocabulary';

export function Documentation({ initialQuery, onClose }: { initialQuery: string; onClose: () => void }) {
  const [query, setQuery] = useState(initialQuery);
  const modal = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const entries = searchVocabulary(query);

  useLayoutEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    heading.current?.focus({ preventScroll: true });
    return () => { if (dialog.open) dialog.close(); };
  }, []);

  function dismiss() {
    modal.current?.close();
    onClose();
  }

  return (
    <dialog className="lesson-deck docs-window" ref={modal} aria-labelledby="docs-title"
      onCancel={event => {
        event.preventDefault();
        dismiss();
      }}>
      <header className="lesson-header">
        <h2 id="docs-title" ref={heading} tabIndex={-1}>Documentation</h2>
        <button type="button" className="lesson-close" aria-label="Close documentation" onClick={dismiss}><XIcon size={20} /></button>
      </header>
      <div className="docs-content">
        <div className="docs-search">
          <label htmlFor="docs-query"><MagnifyingGlassIcon size={18} /> Search vocabulary</label>
          <input id="docs-query" type="search" value={query} onChange={event => setQuery(event.target.value)} autoComplete="off" />
          <p role="status">{entries.length === 0 ? 'No matching terms' : `${entries.length} ${entries.length === 1 ? 'term' : 'terms'}`}</p>
        </div>
        <dl className="docs-entries">
          {entries.map(entry => (
            <div key={entry.title}>
              <dt style={{ color: getTermColor(entry) }}>{entry.title}</dt>
              <dd>{entry.definition}{entry.example && <code>{entry.example}</code>}</dd>
            </div>
          ))}
        </dl>
      </div>
    </dialog>
  );
}
