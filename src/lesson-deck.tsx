import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeftIcon, ArrowRightIcon, SpeakerHighIcon, XIcon } from '@phosphor-icons/react';
import type { Lesson, LessonSlide } from './lessons';
import { TermLookup } from './lesson-terms';
import type { TermId } from './vocabulary';

export function LessonDeck({ lesson, onClose, onLookup }: {
  lesson: Lesson;
  onClose: () => void;
  onLookup: (term: TermId) => void;
}) {
  const [index, setIndex] = useState(0);
  const modal = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const slide = lesson.slides[index]!;
  const total = lesson.slides.length;
  const last = index === total - 1;

  useLayoutEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);

  useLayoutEffect(() => {
    modal.current!.scrollTop = 0;
    heading.current?.focus({ preventScroll: true });
  }, [index]);

  function move(delta: number) {
    setIndex(current => Math.max(0, Math.min(total - 1, current + delta)));
  }

  function dismiss() {
    modal.current?.close();
    onClose();
  }

  return (
    <dialog className="lesson-deck" ref={modal} aria-labelledby="lesson-name"
      onCancel={event => {
        event.preventDefault();
        dismiss();
      }}
      onKeyDown={event => {
        if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          event.target instanceof HTMLVideoElement || event.target instanceof HTMLAudioElement) return;
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        move(event.key === 'ArrowLeft' ? -1 : 1);
      }}>
      <header className="lesson-header">
        <span id="lesson-name">{lesson.title}</span>
        <button type="button" className="lesson-close" aria-label="Close lesson" onClick={dismiss}><XIcon size={20} /></button>
      </header>
      <section className="lesson-slide" aria-labelledby="lesson-slide-title" key={index}>
        <h2 id="lesson-slide-title" ref={heading} tabIndex={-1}>{slide.title}</h2>
        <TermLookup.Provider value={onLookup}><p>{slide.copy}</p></TermLookup.Provider>
        {slide.narration && (
          <div className="lesson-voiceover" aria-label="Slide voiceover">
            <span className="lesson-voiceover-tag"><SpeakerHighIcon size={15} weight="duotone" /> Voiceover</span>
            <audio key={slide.narration} src={slide.narration} controls preload="none" />
          </div>
        )}
        <div className="lesson-visual">
          {slide.animation ? <LessonClip {...slide.animation} /> : slide.example}
        </div>
        {slide.animation && (
          <div className="lesson-video-meta">
            <SpeakerHighIcon size={14} weight="duotone" />
            <span>Narrated Manim animation — press play for voiceover</span>
          </div>
        )}
        {slide.animation && slide.example && <details className="lesson-transcript">
          <summary>Show code</summary>
          <div className="lesson-visual">{slide.example}</div>
        </details>}
      </section>
      <footer className="lesson-nav">
        <button type="button" disabled={index === 0} onClick={() => move(-1)}><ArrowLeftIcon size={16} /> Previous</button>
        <span aria-live="polite">{index + 1} / {total}</span>
        <button className="lesson-next" type="button" onClick={() => last ? dismiss() : move(1)}>
          {last ? 'Back to mission' : <>Next <ArrowRightIcon size={16} /></>}
        </button>
      </footer>
    </dialog>
  );
}

function LessonClip({ clip, poster, description }: NonNullable<LessonSlide['animation']>) {
  const [failed, setFailed] = useState(false);
  return failed
    ? <img src={poster} alt={description} width={960} height={384} />
    : <video src={clip} poster={poster} aria-label={description} width={960} height={384}
        controls playsInline preload="metadata" onError={() => setFailed(true)} />;
}
