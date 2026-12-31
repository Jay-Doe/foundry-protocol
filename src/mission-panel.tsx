// Mission brief, lesson and tutorial. Hidden until the player presses I or its button on the map.
import type { ReactNode } from 'react';
import { ArrowRightIcon, BookOpenIcon, CaretDownIcon, CaretRightIcon, CheckIcon, CompassIcon, LightbulbIcon, LockSimpleIcon, PlayCircleIcon, XIcon } from '@phosphor-icons/react';
import { lessons } from './lessons';
import { missions, type MissionId } from './missions';

export function MissionPanel({
  index, completed, edited, attempted, hintOpen, label, isUnlocked, onHint, onLesson, onTour, onWhyTypeScript, onJump, onClose, children,
}: {
  index: number;
  completed: MissionId[];
  edited: boolean;
  attempted: boolean;
  hintOpen: boolean;
  label: (index: number) => string;
  isUnlocked: (index: number) => boolean;
  onHint: (open: boolean) => void;
  onLesson: () => void;
  onTour: () => void;
  onWhyTypeScript: () => void;
  /** Set in dev mode, where any mission can be opened from the log. */
  onJump?: (index: number) => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  const mission = missions[index]!;
  const done = completed.includes(mission.id);
  const saved = edited || done;
  const verified = attempted || done;

  return (
    <aside className="mission-panel" id="mission-panel" aria-label="Mission and tutorial">
      <section className="brief" aria-labelledby="mission-title">
        <div className="brief-tag">
          <span>MISSION {label(index)}</span><i /> {mission.concept}
          <button type="button" className="mission-close" aria-label="Close mission panel" title="Close (I)" onClick={onClose}><XIcon size={14} /></button>
        </div>
        <h2 id="mission-title">{mission.name}</h2>
        <p>{mission.edit}</p>
        <div className="mission-target">
          <span>{done ? 'Gate passed' : 'Engineering gate'}</span><code>{mission.gate}</code>
        </div>
        {done && index + 1 < missions.length && <div className="next-command"><ArrowRightIcon size={16} /> Continue with <code>mission next</code></div>}
        <button type="button" className="lesson-trigger" aria-haspopup="dialog" aria-label={`Open lesson on ${lessons[mission.id].title}`} onClick={onLesson}>
          <BookOpenIcon size={17} /> <span>Open lesson</span> <CaretRightIcon size={14} />
        </button>
        <div className="tutorial-actions">
          <button type="button" aria-haspopup="dialog" onClick={onTour}><CompassIcon size={15} /> Tutorial</button>
          <button type="button" onClick={onWhyTypeScript}><PlayCircleIcon size={15} /> Why TypeScript</button>
        </div>
        <details className="quest-details" key={mission.id}>
          <summary>Mission steps <CaretDownIcon size={12} /></summary>
          <p>{mission.brief}</p>
          <ol className="objectives" aria-label="Mission instructions">
            <li><span className={`step${saved ? ' checked' : ''}`}>{saved ? <CheckIcon size={12} weight="bold" /> : '1'}</span><div><strong>Open and edit</strong><code>vim {mission.file}</code></div></li>
            <li><span className={`step${verified ? ' checked' : ''}`}>{verified ? <CheckIcon size={12} weight="bold" /> : '2'}</span><div><strong>Save and verify</strong><span>Use <code>:wq</code> in Vim, then run</span><code>bun run {mission.file}</code></div></li>
          </ol>
        </details>
        <details className="quest-details hint" key={mission.id + '-hint'} open={hintOpen} onToggle={event => onHint(event.currentTarget.open)}>
          <summary><LightbulbIcon size={16} /> Show hint <CaretDownIcon size={12} /></summary>
          <p>{mission.hint}</p>
        </details>
      </section>
      <details className="mission-list quest-details">
        <summary>Mission log <small>{completed.length}/{missions.length} gates</small> <CaretDownIcon size={12} /></summary>
        <ol>
          {missions.map((item, position) => (
            <li key={item.id} aria-current={position === index ? 'step' : undefined}>
              <span>{label(position)}</span>
              {onJump
                ? <button type="button" className="mission-jump-btn" onClick={() => onJump(position)}>{item.name}</button>
                : <strong>{item.name}</strong>}
              {completed.includes(item.id)
                ? <CheckIcon size={14} aria-label="Complete" />
                : isUnlocked(position)
                  ? <span className="available-dot" aria-label="Available" />
                  : <LockSimpleIcon size={14} aria-label="Locked" />}
            </li>
          ))}
        </ol>
      </details>
      {children}
    </aside>
  );
}
