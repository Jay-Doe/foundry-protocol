import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import { ArrowBendDownLeftIcon, TerminalWindowIcon } from '@phosphor-icons/react';

export type Entry = { tone: 'system' | 'command' | 'normal' | 'error' | 'success'; text: string };

const initialEntries: Entry[] = [
  { tone: 'system', text: 'Node 0 · one CPU die, Core 0 awake · local Bun runtime' },
  { tone: 'normal', text: 'Press I on the map (Esc leaves the terminal) for your mission and the tutorial. vim src/cpu.ts starts the first gate. deploy runs src/commander.ts as autopilot. help lists the rest.' },
];

export function Terminal({ inputRef, busy, onCommand }: {
  inputRef: RefObject<HTMLInputElement | null>;
  busy: boolean;
  onCommand: (command: string) => Promise<Entry[]>;
}) {
  const log = useRef<HTMLDivElement>(null);
  const pending = useRef(false);
  const history = useRef<string[]>([]);
  const cursor = useRef(0);
  const draft = useRef('');
  const [entries, setEntries] = useState(initialEntries);
  const [input, setInput] = useState('');

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [entries, busy]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const command = input.trim();
    if (!command || pending.current || busy) return;
    setInput('');
    history.current = [...history.current.slice(-49), command];
    cursor.current = history.current.length;
    draft.current = '';
    if (command === 'clear') {
      setEntries([]);
      return;
    }
    setEntries(previous => [...previous.slice(-35), { tone: 'command', text: `$ ${command}` }]);
    pending.current = true;
    try {
      const output = await onCommand(command);
      if (output.length) setEntries(previous => [...previous.slice(-35), ...output]);
    } finally {
      pending.current = false;
    }
  }

  return (
    <section className="terminal-panel" aria-label="Bun terminal" data-tour="terminal">
      <header className="pane-head">
        <span className="terminal-title"><TerminalWindowIcon size={16} /> Terminal</span>
        <span className="terminal-profile"><i /> Bun shell · Shift+T</span>
      </header>
      <div className="terminal-log" ref={log} role="log" aria-label="Terminal output">
        {entries.map((entry, index) => <div key={index} className={`log-${entry.tone}`}>{entry.text}</div>)}
        {busy && <div className="log-system" role="status">Executing on local Bun runtime…</div>}
      </div>
      <form className="terminal-input" onSubmit={submit}>
        <span aria-hidden="true">❯</span>
        <input ref={inputRef} aria-label="Terminal command" aria-keyshortcuts="Shift+T" autoComplete="off" autoCapitalize="none"
          spellCheck={false} enterKeyHint="go" maxLength={120} placeholder="Enter a command" value={input}
          onChange={event => setInput(event.target.value)} onKeyDown={event => {
            // Hand the keyboard back to the map hotkeys.
            if (event.key === 'Escape') {
              event.preventDefault();
              event.currentTarget.blur();
              return;
            }
            if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
            if (!history.current.length) return;
            event.preventDefault();
            if (cursor.current === history.current.length) draft.current = input;
            const next = cursor.current + (event.key === 'ArrowUp' ? -1 : 1);
            cursor.current = Math.min(history.current.length, Math.max(0, next));
            setInput(history.current[cursor.current] ?? draft.current);
          }} />
        <button type="submit" disabled={busy || !input.trim()} aria-label="Enter command"><ArrowBendDownLeftIcon size={15} /></button>
      </form>
      <footer className="pane-foot"><span>↑ ↓ history · Esc map keys</span><span>help · clear</span></footer>
    </section>
  );
}
