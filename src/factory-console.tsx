// The bottom console: node status on the left, the run queue in the middle, commands on the right.
import {
  CpuIcon,
  DatabaseIcon,
  EyeIcon,
  GitBranchIcon,
  GraphicsCardIcon,
  HardDrivesIcon,
  type Icon,
} from '@phosphor-icons/react';
import {
  bankUsage,
  blueprints,
  buildOrder,
  coreStatus,
  isParallel,
  liveNetwork,
  RAM_PER_BANK,
  ROOT_ID,
  type Job,
  type Processor,
  type Structure,
  type StructureKind,
  type World,
} from './rts-core';

export type Mode = { type: 'idle' } | { type: 'menu' } | { type: 'place'; kind: StructureKind };

export const structureIcons: Record<StructureKind, Icon> = {
  cpu: CpuIcon, bus: GitBranchIcon, ram: HardDrivesIcon, storage: DatabaseIcon, gpu: GraphicsCardIcon, optic: EyeIcon,
};

function cost(kind: StructureKind) {
  const { cores, ticks, ram, lanes } = blueprints[kind];
  return [
    `${cores} ${cores === 1 ? 'core' : 'cores'} × ${ticks}t`,
    ram && `${ram} GB`,
    lanes && `${lanes} lanes`,
    kind === 'ram' && '1 DIMM slot',
  ].filter(Boolean).join(' · ');
}

function CoreGrid({ world, die }: { world: World; die?: number }) {
  return (
    <ul className="core-grid" aria-label="CPU cores">
      {coreStatus(world).filter(core => die === undefined || core.die === die).map(core => (
        <li key={core.id} className={core.task ? 'busy' : 'free'} title={`Core ${core.id}: ${core.task ?? 'free'}`}>
          <span>{core.id}</span><small>{core.task ?? 'free'}</small>
        </li>
      ))}
    </ul>
  );
}

function describe(world: World, { id, kind, state, progress, cores }: Structure) {
  const plan = blueprints[kind];
  if (state === 'queued') return `Waiting for a live bus link and free cores (${cores.length}/${plan.cores})`;
  if (state === 'building') return `Building · ${progress}/${plan.ticks} ticks`;
  const hops = liveNetwork(world).hops.get(id);
  const distance = `${hops} ${hops === 1 ? 'hop' : 'hops'} from a CPU die`;
  switch (kind) {
    case 'ram': return `${bankUsage(world).get(id) ?? 0}/${RAM_PER_BANK} GB used · ${distance}`;
    case 'gpu': {
      const run = world.running.find(item => item.gpu === id);
      return `${run ? `${run.load ? 'Receiving' : 'Running'} ${run.job.id}` : 'Free'} · ${distance}`;
    }
    case 'storage': return `${world.running.filter(run => run.job.kind === 'io').length} io jobs active · ${distance}`;
    case 'optic': return `Streaming frames · ${distance}`;
    case 'bus': return distance;
    case 'cpu': return id === ROOT_ID && world.tech.cores < 4
      ? `${world.tech.cores} of 4 cores awake · pass gate 02 for the rest` : plan.summary;
  }
}

export function NodePanel({ world, mode, selected, issue }: {
  world: World;
  mode: Mode;
  selected?: Structure;
  /** Why the structure being placed cannot go under the cursor. */
  issue?: string;
}) {
  const kind = mode.type === 'place' ? mode.kind : selected?.kind;
  const SelectedIcon = kind ? structureIcons[kind] : CpuIcon;
  return (
    <section className="console-panel node-panel" aria-label="Selection">
      <h2><SelectedIcon size={15} /> {kind ? blueprints[kind].name : 'Node 0'}
        {mode.type !== 'place' && selected && <small>#{selected.id} at {selected.column}, {selected.row}</small>}</h2>
      {mode.type === 'place' ? <>
        <p>{blueprints[mode.kind].summary}</p>
        <p className="console-cost">{cost(mode.kind)}</p>
        <p className={issue ? 'console-issue' : 'console-hint'}>
          {issue ?? (mode.kind === 'bus' ? 'Drag to lay a line. Esc to stop.' : 'Click to place. Hold Shift to place several.')}
        </p>
      </> : selected ? <>
        <p>{describe(world, selected)}</p>
        {selected.kind === 'cpu' && selected.state === 'online' && <CoreGrid world={world} die={selected.id} />}
      </> : <CoreGrid world={world} />}
    </section>
  );
}

export function QueuePanel({ world, onRun }: { world: World; onRun: (job: Job, on: Processor) => void }) {
  return (
    <section className="console-panel queue-panel" aria-label="Jobs">
      <h2>Run queue <small>{world.waiting.length} waiting · {world.running.length} running</small></h2>
      <ol>
        {world.waiting.map((job, index) => {
          const left = job.dueAt - world.tick;
          return (
            <li key={job.id} className={left <= job.items ? 'urgent' : undefined}>
              <button type="button" onClick={() => onRun(job, 'cpu')} title={`Run ${job.id} on one core (${index + 1})`}>
                <kbd>{index + 1}</kbd><strong>{job.id}</strong>
                <span>{job.items} items{job.ram ? ` · ${job.ram} GB` : ''}</span><em>{left}t</em>
              </button>
              {isParallel(job.kind) && world.tech.gpu && (
                <button type="button" className="run-gpu" onClick={() => onRun(job, 'gpu')}
                  title={`Run ${job.id} on a GPU (Shift+${index + 1})`}>GPU</button>
              )}
            </li>
          );
        })}
        {world.running.map(run => (
          <li key={run.job.id} className="running">
            <strong>{run.job.id}</strong>
            <span>{run.on === 'gpu' ? `GPU #${run.gpu}${run.load ? ' · transfer' : ''}` : `${run.cores.length} × CPU`}</span>
            <progress max={run.total} value={run.total - run.load - run.compute} aria-label={`${run.job.id} progress`} />
          </li>
        ))}
        {!world.waiting.length && !world.running.length && <li className="console-hint">Waiting for the next job to arrive.</li>}
      </ol>
    </section>
  );
}

export interface Commands {
  openMenu: () => void;
  choose: (kind: StructureKind) => void;
  back: () => void;
  togglePause: () => void;
  toggleCommander: () => void;
  demolish: () => void;
}

export function CommandCard({ world, mode, selected, paused, commander, commands }: {
  world: World;
  mode: Mode;
  selected?: Structure;
  paused: boolean;
  commander?: string;
  commands: Commands;
}) {
  const removable = selected && selected.id !== ROOT_ID;
  return (
    <section className="console-panel command-card" aria-label="Commands">
      {mode.type === 'idle' ? <>
        <button type="button" onClick={commands.openMenu} title="Open the build menu"><kbd>B</kbd>Build</button>
        <button type="button" onClick={commands.toggleCommander} aria-pressed={Boolean(commander)}
          title={commander ? `Recall ${commander}` : 'Run src/commander.ts every second'}>
          <kbd>A</kbd>{commander ? 'Recall' : 'Autopilot'}</button>
        <button type="button" onClick={commands.togglePause} aria-pressed={paused}><kbd>P</kbd>{paused ? 'Resume' : 'Pause'}</button>
        <button type="button" onClick={commands.demolish} disabled={!removable} title="Demolish or cancel the selected structure">
          <kbd>X</kbd>{selected && selected.state !== 'online' ? 'Cancel' : 'Demolish'}</button>
      </> : <>
        {buildOrder.map(kind => {
          const { name, key, unlock } = blueprints[kind];
          const unlocked = world.tech[kind];
          return (
            <button key={kind} type="button" disabled={!unlocked} aria-pressed={mode.type === 'place' && mode.kind === kind}
              title={unlocked ? `${name}: ${cost(kind)}` : `Locked. ${unlock}`} onClick={() => commands.choose(kind)}>
              <kbd>{key.toUpperCase()}</kbd>{name}
            </button>
          );
        })}
        <button type="button" onClick={commands.back}><kbd>Esc</kbd>Back</button>
      </>}
    </section>
  );
}
