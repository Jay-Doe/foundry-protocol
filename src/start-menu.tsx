import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BooksIcon,
  CheckCircleIcon,
  CircuitryIcon,
  DesktopIcon,
  EyeIcon,
  LockSimpleIcon,
  PlayCircleIcon,
  SpeakerHighIcon,
} from '@phosphor-icons/react';
import whyTsClip from './media/why-typescript.mp4' with { type: 'file' };
import whyTsPoster from './media/why-typescript.png' with { type: 'file' };
import {
  languageTracks,
  markCampaignStarted,
  whyTypeScriptHighlights,
  whyTypeScriptTranscript,
} from './start-menu-data';

export type StartMenuStage = 'languages' | 'typescript-intro';

export function StartMenu({
  initialStage = 'languages',
  hasProgress,
  completedCount,
  totalMissions,
  devMode = false,
  onEnterFoundry,
  onStartVision,
  onOpenDocs,
}: {
  initialStage?: StartMenuStage;
  hasProgress: boolean;
  completedCount: number;
  totalMissions: number;
  devMode?: boolean;
  onEnterFoundry: () => void;
  onStartVision?: (step: number, openBriefing?: boolean) => void;
  onOpenDocs: () => void;
}) {
  const [stage, setStage] = useState<StartMenuStage>(initialStage);
  const [videoFailed, setVideoFailed] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    setStage(initialStage);
  }, [initialStage]);

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [stage]);

  function launchFoundry() {
    markCampaignStarted('typescript');
    onEnterFoundry();
  }

  function launchVision(step: number, openBriefing = false) {
    markCampaignStarted('typescript');
    onStartVision?.(step, openBriefing);
  }

  return (
    <div className="start-menu" role="region" aria-label="Foundry Protocol Start Menu">
      <div className="start-menu-inner">
        <header className="start-menu-bar">
          <div className="wordmark">
            <span className="logo-mark"><CircuitryIcon size={23} weight="duotone" /></span>
            <span>foundry<span>_</span>protocol</span>
          </div>
          <div className="start-menu-badges">
            {devMode && <span className="dev-badge">DEV</span>}
            <span className="start-pill"><DesktopIcon size={14} weight="duotone" /> Desktop-first · Local PC execution</span>
            <button type="button" className="start-ghost-btn" onClick={onOpenDocs}>
              <BooksIcon size={16} /> Docs
            </button>
            {hasProgress && (
              <button type="button" className="start-resume-btn" onClick={launchFoundry}>
                Resume Foundry ({completedCount}/{totalMissions}) <ArrowRightIcon size={15} />
              </button>
            )}
          </div>
        </header>

        {stage === 'languages' ? (
          <section className="start-stage" aria-labelledby="start-heading">
            <div className="start-hero">
              <p className="start-eyebrow">NEW CAMPAIGN · SELECT YOUR STARTING LANGUAGE</p>
              <h1 id="start-heading" ref={headingRef} tabIndex={-1}>Boot Node 0 from bare silicon and grow the network.</h1>
              <p className="start-lead">
                Learn systems engineering and programming with real files, native desktop Vim, and local Bun execution—starting with a lone CPU core on an empty board, unlocking hardware with code, and commanding it all from your own scripts.
              </p>
            </div>

            <div className="language-grid" role="list" aria-label="Programming language tracks">
              {devMode && onStartVision && (
                <article role="listitem" className="language-card is-dev-vision">
                  <div className="language-card-top">
                    <span className="language-emblem emblem-vision" aria-hidden="true">CV</span>
                    <div className="language-meta">
                      <span className="language-stage is-dev-stage">
                        <EyeIcon size={13} weight="fill" />
                        Dev direct launch · 7 gates (V1–V7)
                      </span>
                      <h2>Computer Vision · Optic Array</h2>
                    </div>
                    <span className="dev-badge">DEV ONLY</span>
                  </div>
                  <p className="language-tagline">Frames, row-major indexing, GPU stencils, connected components, FIFO streams & centroid ML</p>
                  <p className="language-summary">
                    Skip the Stage 1 campaign and jump straight into any Vision mission with a valid Node 0 hardware preset and the Optic Array inspector open.
                  </p>
                  <div className="language-actions">
                    <button
                      type="button"
                      className="start-primary-btn"
                      onClick={() => launchVision(1, false)}
                    >
                      <EyeIcon size={18} weight="duotone" />
                      <span>Start Computer Vision (V1)</span>
                      <ArrowRightIcon size={16} />
                    </button>
                    <button
                      type="button"
                      className="start-secondary-btn"
                      onClick={() => launchVision(1, true)}
                    >
                      <PlayCircleIcon size={16} weight="duotone" />
                      Watch Optic Array Briefing
                    </button>
                    <div className="dev-menu-jumps" role="group" aria-label="Jump to specific Vision mission">
                      {[1, 2, 3, 4, 5, 6, 7].map(step => (
                        <button key={step} type="button" onClick={() => launchVision(step, false)}>
                          V{step}
                        </button>
                      ))}
                    </div>
                  </div>
                </article>
              )}
              {languageTracks.map(track => {
                const available = track.status === 'available';
                return (
                  <article
                    key={track.id}
                    role="listitem"
                    className={`language-card${available ? ' is-featured' : ' is-locked'}`}
                  >
                    <div className="language-card-top">
                      <span className={`language-emblem emblem-${track.id}`} aria-hidden="true">{track.badge}</span>
                      <div className="language-meta">
                        <span className="language-stage">
                          {available ? <CheckCircleIcon size={13} weight="fill" /> : <LockSimpleIcon size={13} />}
                          {track.stageLabel}
                        </span>
                        <h2>{track.name}</h2>
                      </div>
                      {available && <span className="language-recommended">Start here</span>}
                    </div>

                    <p className="language-tagline">{track.tagline}</p>
                    <p className="language-summary">{track.summary}</p>

                    <ul className="language-highlights">
                      {track.highlights.map(item => <li key={item}>{item}</li>)}
                    </ul>

                    {available ? (
                      <div className="language-actions">
                        <button
                          type="button"
                          className="start-primary-btn"
                          onClick={() => setStage('typescript-intro')}
                        >
                          <PlayCircleIcon size={19} weight="duotone" />
                          <span>Choose TypeScript · Watch Briefing</span>
                          <ArrowRightIcon size={16} />
                        </button>
                        <button type="button" className="start-secondary-btn" onClick={launchFoundry}>
                          {hasProgress ? 'Return to workspace' : 'Skip briefing'}
                        </button>
                      </div>
                    ) : (
                      <div className="language-locked-note">
                        Unlocks after TypeScript foundations & local systems tracks
                      </div>
                    )}
                  </article>
                );
              })}
            </div>

            <footer className="start-architecture-note">
              <DesktopIcon size={18} weight="duotone" />
              <p>
                <strong>Local desktop architecture:</strong> Full campaigns run natively on your PC using your local CPU, disk, Vim bindings, and Bun runtime.
              </p>
            </footer>
          </section>
        ) : (
          <section className="start-stage start-briefing" aria-labelledby="ts-briefing-heading">
            <div className="briefing-topbar">
              <button type="button" className="start-ghost-btn" onClick={() => setStage('languages')}>
                <ArrowLeftIcon size={15} /> All languages
              </button>
              <span className="briefing-voice-pill">
                <SpeakerHighIcon size={14} weight="duotone" /> Narrated Manim briefing · ElevenLabs voiceover
              </span>
            </div>

            <div className="briefing-header">
              <div>
                <p className="start-eyebrow">SELECTED TRACK · TYPESCRIPT + BUN</p>
                <h1 id="ts-briefing-heading" ref={headingRef} tabIndex={-1}>Why TypeScript?</h1>
                <p className="start-lead">
                  A brief history of how TypeScript evolved from JavaScript into a modern web standard—and why its static type system is the sharpest foundation for building the Core Foundry.
                </p>
              </div>
              <button type="button" className="start-primary-btn briefing-launch-top" onClick={launchFoundry}>
                <span>Enter the Core Foundry</span>
                <ArrowRightIcon size={16} />
              </button>
            </div>

            <div className="briefing-player-shell">
              {videoFailed ? (
                <img
                  src={whyTsPoster}
                  alt="Why TypeScript presentation covering its history from 1995 JavaScript to 2012 TypeScript, modern web ubiquity, static type checking, gradual types, and Bun execution in the Core Foundry."
                  width={1280}
                  height={720}
                />
              ) : (
                <video
                  src={whyTsClip}
                  poster={whyTsPoster}
                  width={1280}
                  height={720}
                  controls
                  playsInline
                  preload="metadata"
                  aria-label="Narrated Manim explanation video on why Foundry Protocol starts with TypeScript"
                  onError={() => setVideoFailed(true)}
                />
              )}
            </div>

            <div className="briefing-highlights">
              {whyTypeScriptHighlights.map(item => (
                <article key={item.title} className="briefing-card">
                  <span>{item.kicker}</span>
                  <h2>{item.title}</h2>
                  <p>{item.copy}</p>
                </article>
              ))}
            </div>

            <details className="briefing-transcript">
              <summary>Read voiceover transcript</summary>
              <div>
                {whyTypeScriptTranscript.map((paragraph, idx) => <p key={idx}>{paragraph}</p>)}
              </div>
            </details>

            <footer className="briefing-footer">
              <button type="button" className="start-secondary-btn" onClick={() => setStage('languages')}>
                <ArrowLeftIcon size={15} /> Back to language selection
              </button>
              <button type="button" className="start-primary-btn" onClick={launchFoundry}>
                <span>Start Foundations Campaign</span>
                <ArrowRightIcon size={16} />
              </button>
            </footer>
          </section>
        )}
      </div>
    </div>
  );
}
