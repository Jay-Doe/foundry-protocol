import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, CompassIcon } from '@phosphor-icons/react';
import { placeTour } from './tour-layout';

const storageKey = 'foundry_protocol.tour.v3';

export function shouldShowTour() {
  try { return localStorage.getItem(storageKey) !== 'seen'; }
  catch { return true; }
}

function rememberTour() {
  try { localStorage.setItem(storageKey, 'seen'); }
  catch { /* The tour can still be dismissed in this tab. */ }
}

export function Onboarding({ file, onClose }: {
  file: string;
  onClose: (finished: boolean) => void;
}) {
  const steps = [
    { title: 'Welcome to Node 0', copy: <>You start at the center of Node 0 with only <strong>1 of 4 CPU cores</strong> online (3 cycles). Unlock all 4 cores, energize the encircling <strong>System Bus</strong> and <strong>RAM ring</strong>, then wire your Database, GPU Bus & GPU, and expand across scattered network nodes.</> },
    { target: 'brief', title: 'Read the engineering gate', copy: <>Each mission defines a real hardware or contract gate—not string printing. Open <strong>Mission steps</strong> for commands, <strong>Open lesson</strong> for slides, or <strong>Docs</strong> for systems vocabulary.</> },
    { target: 'factory', title: 'Explore the concentric node & sector map', copy: <>Watch Node 0 light up from center outward: 4 CPU cores → System Bus ring → encircling RAM → Storage Bus & Database → GPU Bus & GPU. Zoom out anytime to inspect scattered identical peer nodes and shared distributed systems ahead.</> },
    { target: 'editor', title: 'Edit in native Vim', copy: <>Open a file with <code>vim {file}</code> or <kbd>Shift+E</kbd>. Press <kbd>i</kbd> to insert, <kbd>Esc</kbd> or <kbd>Ctrl+[</kbd> for Normal mode, <kbd>Ctrl+r</kbd> to redo, and <code>:wq</code> to save and exit.</> },
    { target: 'terminal', title: 'Run locally with Bun', copy: <>From Vim Normal mode, press <kbd>Shift+T</kbd> to focus the terminal. Run <code>bun run {file}</code> to execute and verify live hardware telemetry on your own machine.</> },
  ];
  const [index, setIndex] = useState(0);
  const step = steps[index]!;
  const last = index === steps.length - 1;
  const modal = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const spotlight = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);

  useLayoutEffect(() => {
    const dialog = modal.current!;
    const panel = card.current!;
    const highlight = spotlight.current!;
    const target = step.target && document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);

    function updatePlacement() {
      const scroller = document.scrollingElement!;
      const viewport = { width: dialog.clientWidth, height: dialog.clientHeight };
      const size = { width: panel.offsetWidth, height: panel.offsetHeight };
      const targetBounds = target ? target.getBoundingClientRect() : undefined;
      const placement = placeTour(viewport, size, targetBounds, scroller.scrollTop, scroller.scrollHeight - scroller.clientHeight);

      if (placement.scrollBy) window.scrollBy({ top: placement.scrollBy, behavior: 'instant' });
      panel.style.left = `${placement.left}px`;
      panel.style.top = `${placement.top}px`;

      const bounds = target ? target.getBoundingClientRect() : undefined;
      highlight.hidden = !bounds;
      if (bounds) {
        Object.assign(highlight.style, {
          left: `${bounds.left - 4}px`,
          top: `${bounds.top - 4}px`,
          width: `${bounds.width + 8}px`,
          height: `${bounds.height + 8}px`,
        });
      }
    }

    panel.scrollTop = 0;
    title.current?.focus({ preventScroll: true });
    updatePlacement();
    const observer = new ResizeObserver(updatePlacement);
    observer.observe(dialog);
    observer.observe(panel);
    if (target) observer.observe(target);
    return () => observer.disconnect();
  }, [step.target]);

  function dismiss(finished: boolean) {
    rememberTour();
    modal.current?.close();
    onClose(finished);
  }

  return (
    <dialog className="tour" ref={modal} aria-labelledby="tour-title" aria-describedby="tour-step tour-description"
      onCancel={event => {
        event.preventDefault();
        dismiss(false);
      }}>
      <div className="tour-spotlight" ref={spotlight} aria-hidden="true" hidden />
      <div className="tour-card" ref={card}>
        <div className="tour-meta">
          <span id="tour-step"><CompassIcon size={16} /> Tour · Step {index + 1} of {steps.length}</span>
          <button type="button" className="tour-skip" onClick={() => dismiss(false)}>Skip tour</button>
        </div>
        <div className="tour-progress" aria-hidden="true">
          {steps.map(({ title }, position) => <span key={title} className={position <= index ? 'visited' : undefined} />)}
        </div>
        <h2 id="tour-title" ref={title} key={index} tabIndex={-1}>{step.title}</h2>
        <p id="tour-description">{step.copy}</p>
        <div className="tour-actions">
          <button type="button" className="tour-previous" disabled={index === 0} onClick={() => setIndex(index - 1)}>
            <ArrowLeftIcon size={14} /> Previous
          </button>
          <button type="button" className="tour-next" onClick={() => last ? dismiss(true) : setIndex(index + 1)}>
            {last ? <>Start booting <CheckIcon size={15} weight="bold" /></> : <>Next <ArrowRightIcon size={15} /></>}
          </button>
        </div>
      </div>
    </dialog>
  );
}
