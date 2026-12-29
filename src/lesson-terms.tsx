import { createContext, useContext, type ReactNode } from 'react';
import { getTerm, getTermColor, type TermId } from './vocabulary';

export const TermLookup = createContext<((term: TermId) => void) | null>(null);

export function Term({ id, children }: { id: TermId; children: ReactNode }) {
  const lookup = useContext(TermLookup);
  const style = { color: getTermColor(getTerm(id)) };
  return lookup
    ? <button type="button" className="lesson-term" style={style} aria-haspopup="dialog" onClick={event => {
      event.currentTarget.focus({ preventScroll: true });
      lookup(id);
    }}>{children}</button>
    : <strong style={style}>{children}</strong>;
}

export function Token({ id, children }: { id: TermId; children: ReactNode }) {
  return <span className="lesson-token" style={{ color: getTermColor(getTerm(id)) }}>{children}</span>;
}
