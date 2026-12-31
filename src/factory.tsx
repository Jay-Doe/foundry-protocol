import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  CpuIcon,
  EyeIcon,
  FastForwardIcon,
  GaugeIcon,
  GraphicsCardIcon,
  HardDrivesIcon,
  InfoIcon,
  PlugsConnectedIcon,
  RobotIcon,
  TargetIcon,
} from '@phosphor-icons/react';
import { pickTile, projectTile } from './factory-camera';
import { CommandCard, NodePanel, QueuePanel, type Commands, type Mode } from './factory-console';
import type { PointerTools } from './factory-navigation';
import { FactoryOverview } from './factory-overview';
import { useFactoryViewport } from './factory-viewport';
import type { Cursor } from './factory-world';
import { COMMANDER_PATH } from './missions';
import {
  blueprints,
  buildOrder,
  level,
  placementIssue,
  resources,
  sla,
  structureAt,
  TICKS_PER_SECOND,
  type Job,
  type Processor,
  type StructureKind,
} from './rts-core';
import type { RtsSession } from './use-rts';

const ALERT_TICKS = 14;
type Tile = { column: number; row: number };

/** Top-left tile that centres a structure on a fractional grid position. */
function anchor({ column, row }: Tile, kind?: StructureKind): Tile {
  const { width, height } = kind ? blueprints[kind] : { width: 1, height: 1 };
  return { column: Math.round(column - (width - 1) / 2), row: Math.round(row - (height - 1) / 2) };
}

export function Factory({ rts, interactive, animationsPaused, framesProcessed, visionActive, onOpenVisionPanel,
  missionOpen, missionReady, onToggleMission, actions, children }: {
  rts: RtsSession;
  /** False while a dialog or the start menu covers the map. */
  interactive: boolean;
  animationsPaused: boolean;
  framesProcessed: number;
  visionActive: boolean;
  onOpenVisionPanel: () => void;
  missionOpen: boolean;
  /** The current gate has passed and the next mission can start. */
  missionReady: boolean;
  onToggleMission: () => void;
  /** Extra buttons for the corner of the map. */
  actions: ReactNode;
  /** The mission panel, shown under the corner buttons while open. */
  children?: ReactNode;
}) {
  const { world, alerts, paused, speed, commander, commanderNote, issue, notify } = rts;
  const [mode, setMode] = useState<Mode>({ type: 'idle' });
  const [hover, setHover] = useState<Tile>();
  const [selectedId, setSelectedId] = useState<number>();
  const strokeEnd = useRef<Tile>(null);

  const selected = world.structures.find(s => s.id === selectedId);
  const placing = mode.type === 'place' ? mode.kind : undefined;
  const placement = useMemo(() => {
    if (!placing || !hover) return;
    const tile = anchor(hover, placing);
    const reason = placementIssue(world, placing, tile.column, tile.row);
    return { reason, cursor: { kind: placing, ...tile, ok: !reason } satisfies Cursor };
  }, [world, placing, hover]);

  function place(kind: StructureKind, { column, row }: Tile) {
    const reason = issue({ type: 'build', kind, column, row });
    if (reason) notify('error', reason);
    return !reason;
  }

  function runJob(job: Job, on: Processor) {
    const reason = issue({ type: 'run', job: job.id, on, cores: 1 });
    if (reason) notify('error', reason);
  }

  const commands: Commands = {
    openMenu: () => setMode({ type: 'menu' }),
    choose: kind => {
      if (world.tech[kind]) setMode({ type: 'place', kind });
      else notify('error', `${blueprints[kind].name} is locked. ${blueprints[kind].unlock}.`);
    },
    back: () => {
      if (mode.type === 'idle') setSelectedId(undefined);
      setMode({ type: 'idle' });
    },
    togglePause: () => rts.setPaused(!paused),
    toggleCommander: () => rts.deploy(commander ? undefined : COMMANDER_PATH),
    demolish: () => {
      if (!selected) return;
      const reason = issue({ type: 'remove', id: selected.id });
      if (reason) notify('error', reason);
      else setSelectedId(undefined);
    },
  };

  const tools = useRef<PointerTools>({ hover() {}, leave() {}, tap() {}, cancel() {} });
  const { canvas, view, unavailable, navigate } = useFactoryViewport(
    { world, cursor: placement?.cursor, selected: selected?.id }, animationsPaused, tools);
  tools.current = {
    hover(x, y) {
      // Half-tile steps are enough to centre both odd and even footprints.
      const { column, row } = pickTile(view, x, y);
      const next = { column: Math.floor(column * 2) / 2 + .25, row: Math.floor(row * 2) / 2 + .25 };
      setHover(previous => previous?.column === next.column && previous.row === next.row ? previous : next);
    },
    leave: () => setHover(undefined),
    tap(x, y, keep) {
      const point = pickTile(view, x, y);
      if (placing) {
        if (place(placing, anchor(point, placing)) && !keep) setMode({ type: 'idle' });
        return;
      }
      const { column, row } = anchor(point);
      setSelectedId(structureAt(world, column, row)?.id);
    },
    stroke: placing === 'bus' ? (x, y, start) => {
      const end = anchor(pickTile(view, x, y));
      if (start || !strokeEnd.current) {
        strokeEnd.current = end;
        place('bus', end);
        return;
      }
      // Fill every tile between pointer events so fast drags leave no gaps.
      const at = strokeEnd.current;
      while (at.column !== end.column || at.row !== end.row) {
        if (at.column !== end.column) at.column += Math.sign(end.column - at.column);
        else at.row += Math.sign(end.row - at.row);
        issue({ type: 'build', kind: 'bus', column: at.column, row: at.row });
      }
    } : undefined,
    cancel: commands.back,
  };

  function onKey(event: KeyboardEvent) {
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || event.isComposing || event.defaultPrevented) return;
    const { target } = event;
    if (target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select'))) return;

    const digit = /^Digit([1-9])$/.exec(event.code)?.[1];
    if (digit) {
      const job = world.waiting[Number(digit) - 1];
      if (!job) return;
      event.preventDefault();
      runJob(job, event.shiftKey ? 'gpu' : 'cpu');
      return;
    }
    if (event.shiftKey) return;
    const key = event.key.toLowerCase();
    if (key === 'i' || (key === 'escape' && missionOpen && mode.type === 'idle')) {
      event.preventDefault();
      onToggleMission();
      return;
    }
    const kind = mode.type === 'idle' ? undefined : buildOrder.find(item => blueprints[item].key === key);
    const command = key === 'escape' ? commands.back
      : kind ? () => commands.choose(kind)
        : mode.type !== 'idle' ? undefined
          : { b: commands.openMenu, a: commands.toggleCommander, p: commands.togglePause, x: commands.demolish }[key];
    if (!command) return;
    event.preventDefault();
    command();
  }
  const keyHandler = useRef(onKey);
  keyHandler.current = onKey;
  useEffect(() => {
    if (!interactive) return;
    const listener = (event: KeyboardEvent) => keyHandler.current(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [interactive]);

  const { cores, ram, gpus, lanes, dimms } = resources(world);
  const rating = sla(world);
  const seconds = Math.floor(world.tick / TICKS_PER_SECOND);
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  const tile = hover && anchor(hover);
  const meters = [
    { label: 'Cores', icon: CpuIcon, meter: cores, unit: '', hint: 'CPU cores: free / total' },
    { label: 'RAM', icon: HardDrivesIcon, meter: ram, unit: ' GB', hint: `Memory: free / total. ${dimms.free} of ${dimms.total} DIMM slots open` },
    { label: 'GPUs', icon: GraphicsCardIcon, meter: gpus, unit: '', hint: 'GPUs: free / total' },
    { label: 'PCIe', icon: PlugsConnectedIcon, meter: lanes, unit: '', hint: 'PCIe lanes: free / total' },
  ];
  const bars = world.structures.flatMap(s => {
    const { width, height, ticks } = blueprints[s.kind];
    const run = world.running.find(item => item.gpu === s.id);
    const progress = run ? 1 - (run.load + run.compute) / run.total : s.progress / ticks;
    if (s.state === 'online' ? !run : s.kind === 'bus') return [];
    const { x, y } = projectTile(view, s.column + (width - 1) / 2, s.row + (height - 1) / 2, 2.1);
    return [{ id: s.id, x, y, progress, label: run ? run.job.id : s.state === 'queued' ? 'queued' : 'building' }];
  });

  return (
    <section className="factory-panel" aria-labelledby="factory-heading" data-tour="factory">
      <div className={`factory-scene${unavailable ? ' map-only' : ''}${placing ? ' is-placing' : ''}`}>
        <canvas className="factory-canvas" ref={canvas} tabIndex={0}
          aria-label="Build grid. Drag or use arrow keys to pan, plus and minus to zoom, Home to return to the CPU, B to build." />
        <FactoryOverview view={view} navigate={navigate} unavailable={unavailable} world={world}
          cursor={placement?.cursor} selected={selected?.id} />
        {bars.map(({ id, x, y, progress, label }) => (
          <div key={id} className="structure-bar" style={{ left: x, top: y }}>
            <span>{label}</span><i><b style={{ width: `${progress * 100}%` }} /></i>
          </div>
        ))}
        <header className="factory-hud">
          <div className="view-label">
            <span>{paused ? 'PAUSED' : clock} · LOAD {level(world)}{tile && ` · TILE ${tile.column}, ${tile.row}`}</span>
            <h1 id="factory-heading">NODE 0</h1>
          </div>
          <div className="hud-status-stack">
            <div className="hud-top">
              <dl className="resource-bar" data-tour="resources">
                {meters.map(({ label, icon: MeterIcon, meter, unit, hint }) => (
                  <div key={label} title={hint} className={!meter.total ? 'is-none' : !meter.free ? 'is-spent' : undefined}>
                    <MeterIcon size={16} /><dt>{label}</dt><dd>{meter.free}<small>/{meter.total}{unit}</small></dd>
                  </div>
                ))}
                <div title="Recent jobs finished before their deadline" className={rating !== undefined && rating < 80 ? 'is-spent' : undefined}>
                  <TargetIcon size={16} /><dt>SLA</dt><dd>{rating === undefined ? '—' : `${rating}%`}</dd>
                </div>
                <div title="Jobs completed on time"><GaugeIcon size={16} /><dt>Done</dt><dd>{world.completed}</dd></div>
              </dl>
              <button type="button" className={`mission-toggle${missionOpen ? ' is-open' : ''}${missionReady ? ' is-ready' : ''}`}
                data-tour="brief" aria-label="Mission and tutorial" aria-keyshortcuts="I" aria-expanded={missionOpen} aria-controls="mission-panel"
                title={missionReady ? 'Gate passed. Next mission ready (I)' : 'Mission and tutorial (I)'} onClick={onToggleMission}>
                <InfoIcon size={16} /><kbd>I</kbd>
              </button>
            </div>
            <div className="hud-buttons">
              {commander && <span className="commander-state" title={commanderNote || commander}>
                <RobotIcon size={13} weight="fill" /> {commander.replace('src/', '')}{commanderNote && `: ${commanderNote}`}</span>}
              <button type="button" className="hud-button" title="Toggle game speed"
                onClick={() => rts.setSpeed(speed === 1 ? 2 : 1)}><FastForwardIcon size={13} /> {speed}x</button>
              <button type="button" className={`hud-button${visionActive ? ' is-open' : ''}`}
                title="Open the Optic Array inspector" onClick={onOpenVisionPanel}>
                <EyeIcon size={13} weight={world.tech.optic ? 'fill' : 'regular'} /> Vision{framesProcessed > 0 && ` · ${framesProcessed}`}
              </button>
              {actions}
            </div>
            {children}
          </div>
        </header>
        <ol className="alert-feed" aria-live="polite" aria-label="Alerts">
          {alerts.filter(alert => world.tick - alert.tick < ALERT_TICKS).map(alert =>
            <li key={alert.id} className={`alert-${alert.tone}`}>{alert.text}</li>)}
        </ol>
      </div>
      <div className="rts-console" data-tour="console">
        <NodePanel world={world} mode={mode} selected={selected} issue={placement?.reason} />
        <QueuePanel world={world} onRun={runJob} />
        <CommandCard world={world} mode={mode} selected={selected} paused={paused} commander={commander} commands={commands} />
      </div>
    </section>
  );
}
