import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowRightIcon, BookOpenIcon, BooksIcon, CaretDownIcon, CaretRightIcon, CheckIcon, CircuitryIcon, CompassIcon, HouseIcon, LightbulbIcon, LockSimpleIcon, PlayCircleIcon } from '@phosphor-icons/react';
import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import { Documentation } from './documentation';
import { Editor, type EditorHandle } from './editor';
import { Factory } from './factory';
import { devVisionFoundry, initialFoundry, type RunTelemetry } from './foundry-core';
import { LessonDeck } from './lesson-deck';
import { lessons } from './lessons';
import { Onboarding, shouldShowTour } from './onboarding';
import { loadProjectFromStorage, normalizeProject, STORAGE_KEY, type ProjectState } from './project-state';
import { VisionBriefing } from './vision-briefing';
import { VisionPanel } from './vision-panel';
import { captureScene, renderAsciiFrame, VISIBLE_SEEDS } from './vision-scenes';
import { StartMenu, type StartMenuStage } from './start-menu';
import { shouldShowStartMenu } from './start-menu-data';
import { Terminal, type Entry } from './terminal';
import {
  isProjectPath,
  isVisionMission,
  missions,
  missionStageGate,
  starterFiles,
  SYSTEM_API_PATH,
  validProject,
  type MissionId,
  type ProjectFiles,
  type RunResult,
  type TickResult,
} from './missions';
import { getTerm } from './vocabulary';
import './styles.css';

const number = (index: number) => String(index + 1).padStart(2, '0');
const say = (text: string, tone: Entry['tone'] = 'normal'): Entry[] => [{ text, tone }];
const VISION_START_INDEX = missions.findIndex(m => m.id === 'vision-optic');

function loadProject(): ProjectState {
  try {
    return loadProjectFromStorage(localStorage, Boolean(window.foundryDesktop?.isDev));
  } catch {
    return normalizeProject(null, Boolean(window.foundryDesktop?.isDev));
  }
}

function App() {
  const [devMode, setDevMode] = useState(() => Boolean(window.foundryDesktop?.isDev));
  const [project, setProject] = useState<ProjectState>(loadProject);
  const [diskHydrated, setDiskHydrated] = useState(() => !window.foundryDesktop?.isDesktop);
  const [menuStage, setMenuStage] = useState<StartMenuStage | undefined>(() =>
    shouldShowStartMenu(undefined, project.completed.length) ? 'languages' : undefined,
  );
  const [hasEnteredCampaign, setHasEnteredCampaign] = useState(() =>
    !shouldShowStartMenu(undefined, project.completed.length),
  );
  const [tourOpen, setTourOpen] = useState(shouldShowTour);
  const [lessonId, setLessonId] = useState<MissionId>();
  const [visionBriefingOpen, setVisionBriefingOpen] = useState(false);
  const [visionPanelOpen, setVisionPanelOpen] = useState(false);
  const [docsQuery, setDocsQuery] = useState<string>();
  const [openFile, setOpenFile] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [paused, setPaused] = useState(false);
  const [attempted, setAttempted] = useState<MissionId[]>([]);
  const [saveUnavailable, setSaveUnavailable] = useState(false);
  const [telemetry, setTelemetry] = useState<RunTelemetry>();
  const [rtsPaused, setRtsPaused] = useState(false);
  const [rtsSpeed, setRtsSpeed] = useState<1 | 2>(1);
  const [rtsWaveNumber, setRtsWaveNumber] = useState(1);
  const [rtsLastOk, setRtsLastOk] = useState(true);

  const terminalInput = useRef<HTMLInputElement>(null);
  const editor = useRef<EditorHandle>(null);
  const hint = useRef<HTMLDetailsElement>(null);
  const tickInFlight = useRef(false);
  const projectRef = useRef(project);
  projectRef.current = project;

  const mission = missions[project.index]!;
  const done = project.completed.includes(mission.id);
  const nextAvailable = project.index + 1 < missions.length && done;
  const file = openFile ?? mission.file;
  const code = project.files[file] ?? '';
  const edited = project.files[mission.file] !== mission.starter;

  // Confirm authoritative dev flag from server /api/health and hydrate workspace from disk.
  useEffect(() => {
    let active = true;
    void fetch('/api/health')
      .then(res => (res.ok ? res.json() : null))
      .then((health: { dev?: boolean } | null) => {
        if (!active || !health?.dev) return;
        setDevMode(true);
      })
      .catch(() => {});
    fetch('/api/project')
      .then(res => (res.ok ? res.json() : null))
      .then((data: { project?: Partial<ProjectState> | null; persistedOnDisk?: boolean } | null) => {
        if (!active) return;
        if (data?.persistedOnDisk && data.project) {
          const restored = normalizeProject(data.project, Boolean(window.foundryDesktop?.isDev));
          setProject(restored);
          if (restored.completed.length > 0) {
            setMenuStage(undefined);
            setHasEnteredCampaign(true);
          }
        }
        setDiskHydrated(true);
      })
      .catch(() => {
        if (active) setDiskHydrated(true);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
      setSaveUnavailable(false);
    } catch { setSaveUnavailable(true); }
    if (!diskHydrated) return;
    void fetch('/api/project', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(project),
    }).catch(() => {});
  }, [project, diskHydrated]);

  const executeLiveTick = useCallback(async () => {
    if (tickInFlight.current || busy) return;
    const snap = projectRef.current;
    if (!snap.foundry.realtime) return;
    tickInFlight.current = true;
    const nextWave = rtsWaveNumber + 1;
    try {
      const response = await fetch('/api/tick', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          files: snap.files,
          foundry: snap.foundry,
          waveNumber: nextWave,
        }),
      });
      if (!response.ok) return;
      const tick = await response.json() as TickResult;
      setRtsWaveNumber(tick.waveNumber);
      setRtsLastOk(tick.ok);
      setTelemetry(tick.telemetry);
      setProject(previous => ({ ...previous, foundry: tick.foundry }));
    } catch {
      /* Next tick will retry automatically. */
    } finally {
      tickInFlight.current = false;
    }
  }, [busy, rtsWaveNumber]);

  // Continuous real-time RTS tick loop unlocks after Mission 10!
  useEffect(() => {
    if (!project.foundry.realtime || rtsPaused || paused || menuStage || tourOpen || lessonId || visionBriefingOpen || docsQuery !== undefined) {
      return;
    }
    const intervalMs = rtsSpeed === 2 ? 1800 : 3600;
    const id = window.setInterval(() => {
      void executeLiveTick();
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [project.foundry.realtime, rtsPaused, paused, rtsSpeed, menuStage, tourOpen, lessonId, visionBriefingOpen, docsQuery, executeLiveTick]);

  useEffect(() => {
    if (menuStage || tourOpen || lessonId || visionBriefingOpen || docsQuery !== undefined) return;
    function switchPane(event: KeyboardEvent) {
      if (!event.shiftKey || event.altKey || event.ctrlKey || event.metaKey || event.isComposing || event.defaultPrevented) return;
      const key = event.key.toLowerCase();
      if (key !== 't' && key !== 'e') return;
      const target = event.target;
      const typing = target instanceof HTMLElement &&
        (target.isContentEditable || target.matches('input, textarea, select'));
      if (key === 't') {
        if (target === terminalInput.current || (typing && !editor.current?.hasNormalModeFocus(target))) return;
        event.preventDefault();
        terminalInput.current?.focus();
      } else {
        if (typing && target !== terminalInput.current) return;
        event.preventDefault();
        if (openFile) editor.current?.focus();
        else setOpenFile(mission.file);
      }
    }
    window.addEventListener('keydown', switchPane, true);
    return () => window.removeEventListener('keydown', switchPane, true);
  }, [mission.file, openFile, menuStage, tourOpen, lessonId, visionBriefingOpen, docsQuery]);

  function jumpToVision(step: number) {
    const idx = VISION_START_INDEX + Math.max(0, Math.min(6, step - 1));
    const target = missions[idx]!;
    setOpenFile(undefined);
    setHasEnteredCampaign(true);
    setMenuStage(undefined);
    setProject(previous => ({
      ...previous,
      index: idx,
      foundry: devVisionFoundry(step >= 2),
    }));
    setVisionPanelOpen(true);
    return target;
  }

  function resetWorkspace() {
    setOpenFile(undefined);
    setTelemetry(undefined);
    setAttempted([]);
    setVisionPanelOpen(false);
    setProject({
      files: starterFiles(),
      completed: [],
      index: 0,
      foundry: initialFoundry(),
    });
  }

  function isMissionUnlocked(index: number) {
    if (devMode) return true;
    const item = missions[index]!;
    const gate = missionStageGate(item);
    if (gate === 'stage4' || gate === 'stage6') return false;
    return index <= project.completed.length;
  }

  function saveFile(path: string, source: string) {
    const files: ProjectFiles = { ...project.files, [path]: source };
    if (!validProject(files)) return false;
    setProject(previous => ({ ...previous, files }));
    return true;
  }

  function closeEditor() {
    setOpenFile(undefined);
    terminalInput.current?.focus();
  }

  function enterFoundry() {
    setHasEnteredCampaign(true);
    setMenuStage(undefined);
  }

  async function onCommand(command: string): Promise<Entry[]> {
    const parts = command.split(/[ \t]+/);
    if (parts[0] === 'vim') {
      const targetPath = parts[1]?.replace(/^\.\//, '');
      if (parts.length !== 2 || !targetPath || !isProjectPath(targetPath)) return say('Usage: vim src/<file>.ts or vim README.md', 'error');
      if (targetPath === SYSTEM_API_PATH) return say('src/system.ts is the read-only hardware contract. Use cat README.md to inspect its API.', 'system');
      if (targetPath === openFile) {
        editor.current?.focus();
        return [];
      }
      if (openFile) return say('Use Shift+E to return to the open file. Close it with :q or :wq before opening another.', 'error');
      if (!(targetPath in project.files) && !validProject({ ...project.files, [targetPath]: '' })) return say('The project has reached its file limit.', 'error');
      setOpenFile(targetPath);
      return [];
    }
    if (command === 'hint') {
      if (hint.current) hint.current.open = true;
      return say(mission.hint, 'system');
    }
    if (command === 'lesson') {
      setLessonId(mission.id);
      return [];
    }
    if (command === 'menu') {
      setMenuStage('languages');
      return [];
    }
    if (command === 'why-ts') {
      setMenuStage('typescript-intro');
      return [];
    }
    if (parts[0] === 'docs') {
      setDocsQuery(parts.slice(1).join(' '));
      return [];
    }
    if (parts[0] === 'vision') {
      if (parts[1] === 'intro') {
        setVisionBriefingOpen(true);
        return say('Opened Optic Array Manim briefing.', 'system');
      }
      if (parts[1] === 'panel') {
        setVisionPanelOpen(prev => !prev);
        return say('Toggled Optic Array Vision inspector panel.', 'system');
      }
      if (parts[1] === 'frame') {
        const seed = parts[2] ? Number(parts[2]) : VISIBLE_SEEDS.optic;
        if (!Number.isInteger(seed) || seed < 0) return say('Usage: vision frame [seed]', 'error');
        const frame = captureScene(seed);
        return say(`Frame seed=${seed} (${frame.width}×${frame.height} u8):\n${renderAsciiFrame(frame)}`);
      }
      if (parts[1] === 'status' || parts.length === 1) {
        return say(
          `Optic Array · Bus: ${project.foundry.visionBus ? 'ONLINE' : 'OFFLINE'} · Camera: ${project.foundry.vision ? 'ONLINE' : 'OFFLINE'} · Frames processed: ${project.foundry.framesProcessed}`,
          project.foundry.vision ? 'success' : 'system',
        );
      }
      return say('Usage: vision status | frame [seed] | panel | intro', 'error');
    }
    if (parts[0] === 'dev') {
      if (!devMode) return say('Dev commands are only available in dev mode (FOUNDRY_DEV=1).', 'error');
      if (parts[1] === 'intro') {
        setVisionBriefingOpen(true);
        return say('[DEV] Opened Vision Manim briefing.', 'system');
      }
      if (parts[1] === 'state' && parts[2] === 'reset') {
        resetWorkspace();
        return say('[DEV] Workspace reset to Mission 01 boot state.', 'system');
      }
      if (parts[1] === 'vision') {
        const arg = (parts[2] ?? 'v1').toLowerCase();
        const m = arg.match(/^v([1-7])$/);
        if (!m) return say('Usage: dev vision v1..v7 | dev intro | dev state reset', 'error');
        const step = Number(m[1]);
        const target = jumpToVision(step);
        return say(`[DEV] Jumped to V${step} · ${target.name} (optic=${step >= 2 ? 'online' : 'handshake ready'})`, 'success');
      }
      return say('Usage: dev vision v1..v7 | dev intro | dev state reset', 'error');
    }
    if (parts[0] === 'rts') {
      if (!project.foundry.realtime) {
        return say('Continuous real-time RTS loop unlocks after Mission 10 (Route mixed workloads).', 'system');
      }
      if (parts[1] === 'pause') {
        setRtsPaused(true);
        return say('RTS real-time wave loop paused.', 'system');
      }
      if (parts[1] === 'resume') {
        setRtsPaused(false);
        return say('RTS real-time wave loop resumed.', 'system');
      }
      if (parts[1] === 'step') {
        await executeLiveTick();
        return say(`Stepped live wave #${rtsWaveNumber + 1}.`, 'system');
      }
      if (parts[1] === 'status' || parts.length === 1) {
        return say(
          `RTS ${rtsPaused ? 'PAUSED' : 'LIVE'} (${rtsSpeed}x) · waves settled: ${project.foundry.wavesSettled} · GPU waves: ${project.foundry.gpuWavesTotal} · last wave: ${rtsLastOk ? 'SLA OK' : 'DEGRADED'}`,
          rtsLastOk ? 'success' : 'error',
        );
      }
      return say('Usage: rts status | pause | resume | step', 'error');
    }
    if (command === 'help') return say([
      'ls [src]                 list saved files', 'pwd                      show the working directory',
      'cat <file>               read a saved file', 'vim <file>               open a file · i, Esc/Ctrl+[, :wq',
      'bun --version            show the local Bun runtime version', 'bun run <file>           execute & verify TypeScript on Node 0',
      'Shift+T / Shift+E        focus terminal (from Normal mode) / editor',
      'lesson                   open the current mission lesson', 'hint                     show mission guidance',
      'docs [term]              look up systems & TypeScript vocabulary',
      'menu | why-ts            open the start menu or Why TypeScript briefing',
      'vision status|frame|panel|intro  inspect the Optic Array vision module',
      'missions                 list missions', 'mission next | <n>       switch missions',
      ...(devMode ? ['dev vision v1..v7|intro|state reset  jump & test directly (dev mode)'] : []),
      'rts status|pause|resume  control the live RTS wave loop (Stage 1 capstone+)',
      'factory pause | resume   control 3D animations', 'clear                    clear terminal output',
    ].join('\n'));
    if (command === 'missions') return say(missions.map((item, index) => {
      const gate = missionStageGate(item);
      const status = project.completed.includes(item.id)
        ? 'complete'
        : isMissionUnlocked(index)
          ? 'available'
          : gate === 'stage4'
            ? 'stage 4'
            : gate === 'stage6'
              ? 'stage 6'
              : 'locked';
      return `${number(index)}  ${item.name} [${status}]`;
    }).join('\n'));
    if (parts[0] === 'mission') {
      let target: number;
      if (parts[1] === 'next') target = project.index + 1;
      else if (parts[1] && /^v[1-7]$/i.test(parts[1])) target = VISION_START_INDEX + Number(parts[1].slice(1)) - 1;
      else target = Number(parts[1]) - 1;
      const targetMission = missions[target];
      if (parts.length !== 2 || !Number.isInteger(target) || !targetMission) return say('Choose an existing mission with mission <number> or mission v1..v7.', 'error');
      if (!isMissionUnlocked(target)) {
        const gate = missionStageGate(targetMission);
        return say(
          gate === 'stage4' || gate === 'stage6'
            ? `Unlocks in ${gate === 'stage4' ? 'Stage 4 (Message Queue)' : 'Stage 6'} (or run in dev mode via FOUNDRY_DEV=1).`
            : 'Complete earlier engineering gates to unlock this mission.',
          'error',
        );
      }
      setProject(previous => ({ ...previous, index: target }));
      return say(`Mission ${number(target)} · ${targetMission.name}`, 'system');
    }
    if (command === 'factory pause' || command === 'factory resume') {
      const pause = command === 'factory pause';
      setPaused(pause);
      return say(pause ? '3D node animations paused.' : '3D node animations resumed.', 'system');
    }

    setBusy(true);
    try {
      const response = await fetch('/api/run', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command, missionId: mission.id, files: project.files, foundry: project.foundry }),
      });
      const result = await response.json() as RunResult | { error: string };
      if ('error' in result) return say(result.error, 'error');
      const entries: Entry[] = [];
      if (result.stdout) entries.push({ tone: 'normal', text: result.stdout.trimEnd() });
      if (result.stderr) entries.push({ tone: 'error', text: result.stderr.trimEnd() });
      if (result.stopped) entries.push({ tone: 'error', text: result.stopped === 'time' ? 'Stopped at the time limit.' : 'Stopped at the output limit.' });
      else if (result.exitCode !== 0) entries.push({ tone: 'error', text: `Process exited with code ${result.exitCode}.` });
      if (result.telemetry) {
        setTelemetry(result.telemetry);
        if (result.telemetry.vision) setVisionPanelOpen(true);
      }
      if (result.matched !== undefined) setAttempted(previous => previous.includes(mission.id) ? previous : [...previous, mission.id]);
      if (result.foundry || result.matched) {
        setProject(previous => ({
          ...previous,
          foundry: result.foundry ?? previous.foundry,
          completed: result.matched && !previous.completed.includes(mission.id)
            ? [...previous.completed, mission.id] : previous.completed,
        }));
      }
      if (result.matched) {
        const isCapstone = mission.id === 'scheduler';
        if (isCapstone) setVisionBriefingOpen(true);
        const suffix = isCapstone
          ? ' Stage 1 complete — live RTS waves are running and Optic Array (Vision I) is now unlocked! Type mission next.'
          : project.index + 1 < missions.length
            ? ' Type mission next to continue.'
            : ' All engineering gates complete!';
        entries.push({ tone: 'success', text: `${mission.success}${suffix}` });
      } else if (result.matched === false && result.exitCode === 0) {
        entries.push({ tone: 'system', text: 'Program ran, but the engineering gate has not passed yet. Check the telemetry above.' });
      }
      return entries;
    } catch {
      return say('The local Bun runner could not be reached. Launch foundry_protocol through the desktop app or local server.', 'error');
    } finally { setBusy(false); }
  }

  const desktopMode = Boolean(window.foundryDesktop?.isDesktop);

  return (
    <>
      {menuStage ? (
        <StartMenu
          initialStage={menuStage}
          hasProgress={hasEnteredCampaign || project.completed.length > 0}
          completedCount={project.completed.length}
          totalMissions={missions.length}
          onEnterFoundry={enterFoundry}
          onOpenDocs={() => setDocsQuery('')}
        />
      ) : (
        <>
          <header className="topbar">
            <div className="topbar-inner">
              <button type="button" className="wordmark wordmark-button" aria-label="Open start menu" onClick={() => setMenuStage('languages')}>
                <span className="logo-mark"><CircuitryIcon size={23} weight="duotone" /></span><span>foundry<span>_</span>protocol</span>
              </button>
              <div className="campaign">
                <span>{isVisionMission(mission) ? 'TYPESCRIPT · OPTIC ARRAY' : 'TYPESCRIPT · STAGE 1'}</span>
                <strong>{isVisionMission(mission) ? 'Computer Vision' : 'Boot Node 0'}</strong>
              </div>
              <div className="top-progress" aria-label={`${project.completed.length} of ${missions.length} engineering gates passed`}>
                <span>GATES</span>
                <div className="progress-bars" aria-hidden="true">{missions.map((item, index) => <i key={item.id} className={index < project.completed.length ? 'filled' : ''} />)}</div>
                <strong>{project.completed.length}/{missions.length}</strong>
              </div>
              <div className="topbar-actions">
                <button type="button" aria-label="Start menu" onClick={() => setMenuStage('languages')}>
                  <HouseIcon size={17} /><span>Menu</span>
                </button>
                <button type="button" aria-label="Why TypeScript briefing" onClick={() => setMenuStage('typescript-intro')}>
                  <PlayCircleIcon size={17} /><span>Why TS</span>
                </button>
                <button type="button" aria-label="Documentation" aria-haspopup="dialog" onClick={() => setDocsQuery('')}>
                  <BooksIcon size={18} /><span>Docs</span>
                </button>
                <button type="button" aria-label="Interface tour" aria-haspopup="dialog" onClick={() => setTourOpen(true)}>
                  <CompassIcon size={17} /><span>Tour</span>
                </button>
              </div>
            </div>
            {devMode && (
              <div className="dev-strip" role="region" aria-label="Developer Vision testing controls">
                <span className="dev-badge">DEV</span>
                {[1, 2, 3, 4, 5, 6, 7].map(step => (
                  <button
                    key={step}
                    type="button"
                    className={mission.id === missions[VISION_START_INDEX + step - 1]?.id ? 'is-active' : ''}
                    onClick={() => jumpToVision(step)}
                  >
                    V{step}
                  </button>
                ))}
                <button type="button" onClick={() => setVisionBriefingOpen(true)}>Briefing</button>
                <button type="button" onClick={() => setVisionPanelOpen(p => !p)}>Panel</button>
                <button type="button" onClick={resetWorkspace}>Reset</button>
              </div>
            )}
          </header>
          <main className="shell">
            <Factory
              foundry={project.foundry}
              focusDevice={mission.device}
              paused={paused}
              telemetry={telemetry}
              visionActive={visionPanelOpen}
              onOpenVisionPanel={() => setVisionPanelOpen(prev => !prev)}
              rts={{
                paused: rtsPaused,
                speed: rtsSpeed,
                waveNumber: rtsWaveNumber,
                lastOk: rtsLastOk,
                onTogglePause: () => setRtsPaused(p => !p),
                onStep: () => { void executeLiveTick(); },
                onToggleSpeed: () => setRtsSpeed(s => (s === 1 ? 2 : 1)),
              }}
            />
            <aside className="quest-rail" aria-label="Missions" data-tour="brief">
              <section className="brief" aria-labelledby="mission-title">
                <div className="brief-tag"><span>MISSION {number(project.index)}</span><i /> {mission.concept}</div>
                <h2 id="mission-title">{mission.name}</h2>
                <p>{mission.edit}</p>
                <div className="mission-target">
                  <span>{done ? 'Gate passed' : 'Engineering gate'}</span><code>{mission.gate}</code>
                </div>
                <button type="button" className="lesson-trigger" aria-haspopup="dialog" aria-label={`Open lesson on ${lessons[mission.id].title}`} onClick={() => setLessonId(mission.id)}>
                  <BookOpenIcon size={17} /> <span>Open lesson</span> <CaretRightIcon size={14} />
                </button>
                <details className="quest-details" key={mission.id}>
                  <summary>Mission steps <CaretDownIcon size={12} /></summary>
                  <p>{mission.brief}</p>
                  <ol className="objectives" aria-label="Mission instructions">
                    <li><span className={`step${edited || done ? ' checked' : ''}`}>{edited || done ? <CheckIcon size={12} weight="bold" /> : '1'}</span><div><strong>Open and edit</strong><code>vim {mission.file}</code></div></li>
                    <li><span className={`step${attempted.includes(mission.id) || done ? ' checked' : ''}`}>{attempted.includes(mission.id) || done ? <CheckIcon size={12} weight="bold" /> : '2'}</span><div><strong>Save and verify</strong><span>Use <code>:wq</code> in Vim, then run</span><code>bun run {mission.file}</code></div></li>
                  </ol>
                </details>
                <details className="quest-details hint" key={mission.id + '-hint'} ref={hint}>
                  <summary><LightbulbIcon size={16} /> Show hint <CaretDownIcon size={12} /></summary>
                  <p>{mission.hint}</p>
                </details>
                {nextAvailable && <div className="next-command"><ArrowRightIcon size={16} /> Continue with <code>mission next</code></div>}
              </section>
              <details className="mission-list quest-details">
                <summary>Mission log <CaretDownIcon size={12} /></summary>
                <ol>
                  {missions.map((item, index) => {
                    const unlocked = isMissionUnlocked(index);
                    const label = isVisionMission(item) ? `V${index - VISION_START_INDEX + 1}` : number(index);
                    return (
                      <li key={item.id} aria-current={index === project.index ? 'step' : undefined}>
                        <span>{label}</span>
                        {devMode ? (
                          <button
                            type="button"
                            className="mission-jump-btn"
                            onClick={() => {
                              if (isVisionMission(item)) jumpToVision(index - VISION_START_INDEX + 1);
                              else setProject(prev => ({ ...prev, index }));
                            }}
                          >
                            {item.name}
                          </button>
                        ) : (
                          <strong>{item.name}</strong>
                        )}
                        {project.completed.includes(item.id)
                          ? <CheckIcon size={14} aria-label="Complete" />
                          : !unlocked
                            ? <LockSimpleIcon size={14} aria-label="Locked" />
                            : <span className="available-dot" aria-label="Available" />}
                      </li>
                    );
                  })}
                </ol>
              </details>
            </aside>
            <section className="workspace" aria-label="Workspace">
              <div className="workspace-grid">
                <Editor ref={editor} key={`${file}:${openFile !== undefined}`} file={file} source={code} active={openFile !== undefined}
                  onSave={source => saveFile(file, source)} onClose={closeEditor} />
                <Terminal inputRef={terminalInput} busy={busy} onCommand={onCommand} />
              </div>
              <footer className="workspace-status">
                <span>
                  {desktopMode
                    ? 'Desktop app · Native Vim · Local Bun disk workspace'
                    : saveUnavailable
                      ? 'Local storage unavailable. Keep this window open to retain your progress.'
                      : 'Local Bun workspace · Run bun run desktop for native Vim'}
                </span>
                <span><kbd>Shift+T</kbd> Terminal <i /> <kbd>Shift+E</kbd> Editor</span>
              </footer>
            </section>
          </main>
          {tourOpen && <Onboarding file={file} onClose={finished => {
            setTourOpen(false);
            if (finished && !openFile) terminalInput.current?.focus();
          }} />}
          {lessonId && <LessonDeck key={lessonId} lesson={lessons[lessonId]} onClose={() => setLessonId(undefined)}
            onLookup={id => setDocsQuery(getTerm(id).title)} />}
          {visionBriefingOpen && (
            <VisionBriefing
              onClose={() => setVisionBriefingOpen(false)}
              onStartVision={() => {
                setVisionBriefingOpen(false);
                if (devMode) jumpToVision(1);
                else if (project.foundry.realtime) setProject(prev => ({ ...prev, index: VISION_START_INDEX }));
              }}
            />
          )}
          {visionPanelOpen && (
            <VisionPanel
              trace={telemetry?.vision}
              previewAllowed={devMode || project.foundry.vision}
              onClose={() => setVisionPanelOpen(false)}
              onWatchLesson={() => setLessonId(isVisionMission(mission) ? mission.id : 'vision-optic')}
            />
          )}
        </>
      )}
      {docsQuery !== undefined && <Documentation initialQuery={docsQuery} onClose={() => setDocsQuery(undefined)} />}
    </>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
