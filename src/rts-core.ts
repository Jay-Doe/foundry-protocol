// Deterministic RTS simulation. The keyboard, the terminal and player scripts all issue the same
// orders through applyOrder(), and step() advances the clock. This file is staged into the script
// sandbox next to foundry-core.ts, so it must not import anything else.
import {
  GPU_DISPATCH_CYCLES,
  GPU_HALO_CYCLES,
  GPU_LANES,
  MAX_CPU_CORES,
  type FoundryState,
  type Workload,
} from './foundry-core';

export const TICKS_PER_SECOND = 2;
export const GRID = { minColumn: -13, maxColumn: 12, minRow: -9, maxRow: 8 } as const;
/** One DIMM bank. */
export const RAM_PER_BANK = 8;
/** Two memory channels with two DIMM banks each, like a desktop memory controller. */
export const BANKS_PER_DIE = 4;
/** Usable PCIe lanes on a desktop CPU: enough for x8 + x8 + x4. */
export const LANES_PER_DIE = 20;
/** Bounded run queue: arrivals beyond this are dropped. */
export const QUEUE_CAPACITY = 8;
/** Signals cross this many bus tiles per tick, so distance costs time. */
export const HOPS_PER_TICK = 3;
export const ROOT_ID = 1;
const MAX_STRUCTURES = (GRID.maxColumn - GRID.minColumn + 1) * (GRID.maxRow - GRID.minRow + 1);
const SLA_WINDOW = 20;

/** Board areas already occupied by voltage regulators and mounting hardware. */
export const keepouts = [
  { column: -8, row: -6, width: 3, height: 2 },
  { column: 5, row: -7, width: 2, height: 3 },
  { column: -10, row: 3, width: 2, height: 3 },
  { column: 6, row: 4, width: 3, height: 2 },
] as const;

export type StructureKind = 'cpu' | 'bus' | 'ram' | 'storage' | 'gpu' | 'optic';
export type JobKind = Workload['kind'];
export type Processor = 'cpu' | 'gpu';

export interface Blueprint {
  kind: StructureKind;
  name: string;
  /** Pressed after B in the build menu. */
  key: string;
  width: number;
  height: number;
  /** CPU cores held busy while it is being brought up. */
  cores: number;
  ticks: number;
  /** GB pinned for as long as the structure exists. */
  ram: number;
  lanes: number;
  summary: string;
  unlock: string;
}

export const blueprints: Record<StructureKind, Blueprint> = {
  bus: {
    kind: 'bus', name: 'System Bus', key: 'b', width: 1, height: 1, cores: 1, ticks: 1, ram: 0, lanes: 0,
    summary: 'Carries address, data and control lines. Every device must touch it.',
    unlock: 'Pass gate 03 · src/bus.ts',
  },
  ram: {
    kind: 'ram', name: 'RAM Bank', key: 'r', width: 2, height: 1, cores: 1, ticks: 8, ram: 0, lanes: 0,
    summary: `Adds ${RAM_PER_BANK} GB. Uses one of ${BANKS_PER_DIE} DIMM slots per CPU die.`,
    unlock: 'Pass gate 04 · src/ram.ts',
  },
  storage: {
    kind: 'storage', name: 'Storage', key: 'd', width: 2, height: 2, cores: 1, ticks: 10, ram: 1, lanes: 4,
    summary: 'Durable database volume. Required by io jobs.',
    unlock: 'Pass gate 07 · src/database.ts',
  },
  gpu: {
    kind: 'gpu', name: 'GPU', key: 'g', width: 3, height: 2, cores: 2, ticks: 16, ram: 2, lanes: 8,
    summary: `${GPU_LANES} SIMD lanes. Frees the dispatching core once the transfer finishes.`,
    unlock: 'Pass gate 09 · src/gpu-kernel.ts',
  },
  cpu: {
    kind: 'cpu', name: 'CPU Die', key: 'c', width: 2, height: 2, cores: 4, ticks: 24, ram: 4, lanes: 0,
    summary: `Adds ${MAX_CPU_CORES} cores, ${BANKS_PER_DIE} DIMM slots and ${LANES_PER_DIE} PCIe lanes.`,
    unlock: 'Pass gate 10 · src/scheduler.ts',
  },
  optic: {
    kind: 'optic', name: 'Optic Array', key: 'o', width: 1, height: 1, cores: 1, ticks: 8, ram: 1, lanes: 4,
    summary: 'Streams camera frames into the run queue.',
    unlock: 'Pass gate V1 · src/optic.ts',
  },
};
/** Build menu order. */
export const buildOrder: readonly StructureKind[] = ['bus', 'ram', 'storage', 'gpu', 'cpu', 'optic'];

/** `cores` counts the awake cores on the starting die; the rest are unlocked blueprints. */
export interface Tech {
  cores: number;
  cpu: boolean;
  bus: boolean;
  ram: boolean;
  storage: boolean;
  gpu: boolean;
  optic: boolean;
}

export interface Allocation { bank: number; gb: number }

export interface Structure {
  id: number;
  kind: StructureKind;
  column: number;
  row: number;
  state: 'queued' | 'building' | 'online';
  progress: number;
  /** Cores working on construction. */
  cores: string[];
  memory: Allocation[];
}

export interface Job {
  id: string;
  kind: JobKind;
  items: number;
  ram: number;
  dueAt: number;
}

export interface Run {
  job: Job;
  on: Processor;
  /** Cores held right now. A GPU run hands its core back once the transfer completes. */
  cores: string[];
  gpu?: number;
  memory: Allocation[];
  load: number;
  compute: number;
  total: number;
}

export interface World {
  version: 1;
  tick: number;
  nextId: number;
  seed: number;
  nextArrival: number;
  tech: Tech;
  structures: Structure[];
  waiting: Job[];
  running: Run[];
  completed: number;
  missed: number;
  /** Offered load. Grows while deadlines are met and backs off when they are not. */
  demand: number;
  /** Recent job outcomes, newest last. */
  recent: boolean[];
}

export type Order =
  | { type: 'build'; kind: StructureKind; column: number; row: number }
  | { type: 'remove'; id: number }
  | { type: 'run'; job: string; on: Processor; cores: number };
export type Receipt = { ok: true; world: World } | { ok: false; reason: string };
export type WorldEvent = { tone: 'info' | 'success' | 'error'; text: string };

export function techOf(foundry: FoundryState): Tech {
  return {
    cores: foundry.cpuCores,
    cpu: foundry.realtime,
    bus: foundry.bus,
    ram: foundry.ram,
    storage: foundry.database,
    gpu: foundry.gpu,
    optic: foundry.vision,
  };
}

export function initialWorld(tech: Tech, seed = 1): World {
  return {
    version: 1,
    tick: 0,
    nextId: ROOT_ID + 1,
    seed: seed >>> 0,
    nextArrival: 6,
    tech,
    structures: [{ id: ROOT_ID, kind: 'cpu', column: -1, row: -1, state: 'online', progress: 0, cores: [], memory: [] }],
    waiting: [],
    running: [],
    completed: 0,
    missed: 0,
    demand: 1,
    recent: [],
  };
}

// ---------------------------------------------------------------------------
// Grid & bus network
// ---------------------------------------------------------------------------

const tileKey = (column: number, row: number) => `${column},${row}`;

type Site = Pick<Structure, 'kind' | 'column' | 'row'>;

export function footprint({ kind, column, row }: Site) {
  const { width, height } = blueprints[kind];
  const covered: { column: number; row: number }[] = [];
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) covered.push({ column: column + x, row: row + y });
  }
  return covered;
}

export function onBoard(column: number, row: number) {
  return column >= GRID.minColumn && column <= GRID.maxColumn && row >= GRID.minRow && row <= GRID.maxRow;
}

export function isKeepout(column: number, row: number) {
  return keepouts.some(area => column >= area.column && column < area.column + area.width &&
    row >= area.row && row < area.row + area.height);
}

function occupancy(structures: readonly Structure[]) {
  const owners = new Map<string, Structure>();
  for (const structure of structures) {
    for (const { column, row } of footprint(structure)) owners.set(tileKey(column, row), structure);
  }
  return owners;
}

function neighbours(site: Site, owners: Map<string, Structure>) {
  const found = new Set<Structure>();
  for (const { column, row } of footprint(site)) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const owner = owners.get(tileKey(column + dx, row + dy));
      if (owner && !(owner.kind === site.kind && owner.column === site.column && owner.row === site.row)) found.add(owner);
    }
  }
  return found;
}

export function structureAt(world: World, column: number, row: number) {
  return world.structures.find(s => footprint(s).some(tile => tile.column === column && tile.row === row));
}

/**
 * Walk the bus out from the starting die. Signals travel over bus tiles and through CPU dies.
 * Hops count bus tiles to the nearest die.
 */
export function survey(structures: readonly Structure[]) {
  const owners = occupancy(structures);
  const links = new Map(structures.map(s => [s.id, [...neighbours(s, owners)].filter(other =>
    s.kind === 'bus' || other.kind === 'bus')]));
  const root = structures.find(s => s.id === ROOT_ID)!;
  const linked = new Set([root.id]);
  const frontier: Structure[] = [root];
  for (const at of frontier) {
    if (at.kind !== 'bus' && at.kind !== 'cpu') continue;
    for (const next of links.get(at.id)!) {
      if (linked.has(next.id)) continue;
      linked.add(next.id);
      frontier.push(next);
    }
  }

  const hops = new Map<number, number>();
  const wave = structures.filter(s => s.kind === 'cpu' && linked.has(s.id));
  for (const die of wave) hops.set(die.id, 0);
  for (const at of wave) {
    for (const next of links.get(at.id)!) {
      if (next.kind !== 'bus' || hops.has(next.id)) continue;
      hops.set(next.id, hops.get(at.id)! + 1);
      wave.push(next);
    }
  }
  for (const device of structures) {
    if (hops.has(device.id) || !linked.has(device.id)) continue;
    hops.set(device.id, Math.min(...links.get(device.id)!.map(bus => hops.get(bus.id) ?? Infinity)));
  }
  return { linked, hops };
}

const online = (world: World) => world.structures.filter(s => s.state === 'online');
export const liveNetwork = (world: World) => survey(online(world));
const attached = (live: readonly Structure[], site: Structure) => survey([...live, site]).linked.has(site.id);
const busTicks = (hops: number) => Math.ceil(hops / HOPS_PER_TICK);

// ---------------------------------------------------------------------------
// Resources
// ---------------------------------------------------------------------------

export interface CoreStatus { id: string; die: number; task?: string }

export function coreStatus(world: World): CoreStatus[] {
  const tasks = new Map<string, string>();
  for (const s of world.structures) for (const core of s.cores) tasks.set(core, `build ${s.kind}`);
  for (const run of world.running) for (const core of run.cores) tasks.set(core, run.job.id);
  return online(world).filter(s => s.kind === 'cpu').flatMap(die =>
    Array.from({ length: die.id === ROOT_ID ? world.tech.cores : MAX_CPU_CORES }, (_, index) => {
      const id = `${die.id}.${index}`;
      return { id, die: die.id, task: tasks.get(id) };
    }));
}

/** GB held on each RAM bank. */
export function bankUsage(world: World) {
  const usage = new Map<number, number>();
  for (const { memory } of [...world.structures, ...world.running]) {
    for (const { bank, gb } of memory) usage.set(bank, (usage.get(bank) ?? 0) + gb);
  }
  return usage;
}

export interface Meter { free: number; used: number; total: number }
const meter = (used: number, total: number): Meter => ({ free: Math.max(0, total - used), used, total });

export function resources(world: World) {
  const live = online(world);
  const count = (kind: StructureKind) => live.filter(s => s.kind === kind).length;
  const cores = coreStatus(world);
  const dies = count('cpu');
  return {
    cores: meter(cores.filter(core => core.task).length, cores.length),
    ram: meter([...bankUsage(world).values()].reduce((sum, gb) => sum + gb, 0), count('ram') * RAM_PER_BANK),
    gpus: meter(world.running.filter(run => run.gpu !== undefined).length, count('gpu')),
    // Slots and lanes are claimed as soon as something is placed.
    lanes: meter(world.structures.reduce((sum, s) => sum + blueprints[s.kind].lanes, 0), dies * LANES_PER_DIE),
    dimms: meter(world.structures.filter(s => s.kind === 'ram').length, dies * BANKS_PER_DIE),
  };
}

/** Fill the banks nearest a CPU die first. */
function allocate(world: World, gb: number, hops: Map<number, number>) {
  const usage = bankUsage(world);
  const banks = online(world).filter(s => s.kind === 'ram' && hops.has(s.id))
    .sort((a, b) => hops.get(a.id)! - hops.get(b.id)!);
  const memory: Allocation[] = [];
  let missing = gb;
  let distance = 0;
  for (const bank of banks) {
    if (!missing) break;
    const take = Math.min(missing, RAM_PER_BANK - (usage.get(bank.id) ?? 0));
    if (take <= 0) continue;
    memory.push({ bank: bank.id, gb: take });
    missing -= take;
    distance = Math.max(distance, hops.get(bank.id)!);
  }
  return missing ? undefined : { memory, hops: distance };
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

/** Why a structure cannot be placed here, or undefined when it can. */
export function placementIssue(world: World, kind: StructureKind, column: number, row: number,
  owners = occupancy(world.structures)): string | undefined {
  const plan = blueprints[kind];
  if (!world.tech[kind]) return `${plan.name} is locked. ${plan.unlock}.`;
  for (const tile of footprint({ kind, column, row })) {
    if (!onBoard(tile.column, tile.row)) return 'Outside the board.';
    if (isKeepout(tile.column, tile.row)) return 'Keep-out area: regulators and mounts are here.';
    if (owners.has(tileKey(tile.column, tile.row))) return 'Those tiles are occupied.';
  }
  const around = [...neighbours({ kind, column, row }, owners)];
  if (kind === 'bus') {
    if (!around.some(s => s.kind === 'bus' || s.kind === 'cpu')) return 'Extend the bus from a CPU die or another bus tile.';
  } else if (!around.some(s => s.kind === 'bus')) {
    return 'Must touch a System Bus tile.';
  }
  const { cores, ram, lanes, dimms } = resources(world);
  if (cores.total < plan.cores) return `Needs ${plan.cores} CPU cores; this node has ${cores.total}.`;
  if (kind === 'ram' && dimms.free < 1) return `All ${dimms.total} DIMM slots are used. Add a CPU die.`;
  if (lanes.free < plan.lanes) return `Needs ${plan.lanes} PCIe lanes; ${lanes.free} free. Add a CPU die.`;
  if (ram.free < plan.ram) return `Needs ${plan.ram} GB RAM; ${ram.free} GB free.`;
}

/** The valid site closest to the starting die, or undefined when there is none. */
export function nearestSite(world: World, kind: StructureKind) {
  const owners = occupancy(world.structures);
  const { width, height } = blueprints[kind];
  let best: { column: number; row: number } | undefined;
  let bestDistance = Infinity;
  for (let column = GRID.minColumn; column <= GRID.maxColumn; column++) {
    for (let row = GRID.minRow; row <= GRID.maxRow; row++) {
      const distance = Math.hypot(column + width / 2, row + height / 2);
      if (distance >= bestDistance || placementIssue(world, kind, column, row, owners)) continue;
      best = { column, row };
      bestDistance = distance;
    }
  }
  return best;
}

export const isParallel = (kind: JobKind) => kind === 'parallel-batch' || kind === 'frame';

/** Resolve where a job would run and what it would cost, or explain why it cannot start. */
export function planRun(world: World, job: Job, on: Processor, coreCount: number): Run | string {
  const free = coreStatus(world).filter(core => !core.task);
  if (coreCount > 1 && !isParallel(job.kind)) return `${job.id} is ${job.kind}: its steps cannot be split across cores.`;
  if (on === 'gpu' && !isParallel(job.kind)) return `${job.id} is ${job.kind}: GPU lanes need independent items.`;
  if (free.length < coreCount) return `Needs ${coreCount} free ${coreCount === 1 ? 'core' : 'cores'}; ${free.length} free.`;

  const { hops } = liveNetwork(world);
  const memory = allocate(world, job.ram, hops);
  if (!memory) return `Needs ${job.ram} GB RAM; ${resources(world).ram.free} GB free.`;
  let load = busTicks(memory.hops);
  let compute = job.items;
  let gpu: number | undefined;

  if (job.kind === 'io') {
    const volumes = online(world).filter(s => s.kind === 'storage' && hops.has(s.id));
    if (!volumes.length) return `${job.id} needs Storage online.`;
    load += busTicks(Math.min(...volumes.map(s => hops.get(s.id)!)));
  }
  if (on === 'gpu') {
    const busy = new Set(world.running.map(run => run.gpu));
    const device = online(world).filter(s => s.kind === 'gpu' && !busy.has(s.id) && hops.has(s.id))
      .sort((a, b) => hops.get(a.id)! - hops.get(b.id)!)[0];
    if (!device) return 'No free GPU.';
    gpu = device.id;
    load += GPU_DISPATCH_CYCLES + busTicks(hops.get(device.id)!) + (job.kind === 'frame' ? GPU_HALO_CYCLES : 0);
    compute = Math.ceil(job.items / GPU_LANES);
  } else {
    compute = Math.ceil(job.items / coreCount);
  }
  return {
    job, on, gpu, load, compute, total: load + compute,
    cores: free.slice(0, coreCount).map(core => core.id),
    memory: memory.memory,
  };
}

function removalIssue(world: World, target: Structure): string | undefined {
  if (target.id === ROOT_ID) return 'The starting CPU die cannot be removed.';
  const rest = world.structures.filter(s => s !== target);
  if (target.state !== 'queued') {
    if (target.kind === 'ram' && bankUsage(world).has(target.id)) return 'This bank holds live allocations.';
    if (world.running.some(run => run.gpu === target.id)) return 'This GPU is running a job.';
    if (target.kind === 'storage' && world.running.some(run => run.job.kind === 'io')) return 'Storage is serving an io job.';
  }
  if (target.kind === 'cpu' && target.state === 'online') {
    if (coreStatus(world).some(core => core.die === target.id && core.task)) return 'This die has busy cores.';
    const { lanes, dimms } = resources(world);
    if (lanes.free < LANES_PER_DIE || dimms.free < BANKS_PER_DIE) return 'Its PCIe lanes or DIMM slots are in use.';
  }
  if (target.kind === 'bus' || target.kind === 'cpu') {
    const live = rest.filter(s => s.state === 'online');
    const stranded = survey(rest).linked.size !== rest.length ||
      survey(live).linked.size !== live.length ||
      rest.some(s => s.state === 'building' && !attached(live, s));
    if (stranded) return 'Removing this would cut other hardware off the bus.';
  }
}

export function applyOrder(world: World, order: Order): Receipt {
  switch (order.type) {
    case 'build': {
      const { kind, column, row } = order;
      const reason = placementIssue(world, kind, column, row);
      if (reason) return { ok: false, reason };
      const memory = allocate(world, blueprints[kind].ram, liveNetwork(world).hops);
      if (!memory) return { ok: false, reason: `Needs ${blueprints[kind].ram} GB RAM.` };
      return {
        ok: true,
        world: {
          ...world,
          nextId: world.nextId + 1,
          structures: [...world.structures, {
            id: world.nextId, kind, column, row, state: 'queued', progress: 0, cores: [], memory: memory.memory,
          }],
        },
      };
    }
    case 'remove': {
      const target = world.structures.find(s => s.id === order.id);
      if (!target) return { ok: false, reason: `No structure #${order.id}.` };
      const reason = removalIssue(world, target);
      if (reason) return { ok: false, reason };
      return { ok: true, world: { ...world, structures: world.structures.filter(s => s !== target) } };
    }
    case 'run': {
      const job = world.waiting.find(item => item.id === order.job);
      if (!job) return { ok: false, reason: `${order.job} is not in the run queue.` };
      const run = planRun(world, job, order.on, order.on === 'gpu' ? 1 : order.cores);
      if (typeof run === 'string') return { ok: false, reason: run };
      return {
        ok: true,
        world: { ...world, waiting: world.waiting.filter(item => item !== job), running: [...world.running, run] },
      };
    }
  }
}

// ---------------------------------------------------------------------------
// Clock
// ---------------------------------------------------------------------------

export const level = (world: World) => Math.floor(world.demand);

/** Percentage of recent jobs that finished on time, or undefined before any have. */
export function sla(world: World) {
  if (!world.recent.length) return;
  return Math.round(100 * world.recent.filter(Boolean).length / world.recent.length);
}

function settle(world: World, met: boolean) {
  // Additive increase, multiplicative decrease: the load finds what this node can sustain.
  if (met) {
    world.completed += 1;
    world.demand += 1 / 12;
  } else {
    world.missed += 1;
    world.demand = Math.max(1, world.demand * .92);
  }
  world.recent = [...world.recent, met].slice(-SLA_WINDOW);
}

function arrive(world: World): Job {
  const random = (span: number) => {
    world.seed = (Math.imul(world.seed, 1_664_525) + 1_013_904_223) >>> 0;
    return Math.floor(world.seed / 2 ** 32 * span);
  };
  const live = new Set(online(world).map(s => s.kind));
  const kinds: JobKind[] = ['small'];
  if (live.has('ram')) {
    kinds.push('sequential', 'parallel-batch');
    if (live.has('storage')) kinds.push('io');
    if (live.has('optic')) kinds.push('frame', 'frame');
  }
  const kind = kinds[random(kinds.length)]!;
  const spec = {
    // Small jobs fit in cache, so they need no RAM.
    small: { items: 2 + random(3), ram: 0, slack: 14 },
    sequential: { items: 5 + random(6), ram: 1, slack: 22 },
    io: { items: 2 + random(2), ram: 1, slack: 18 },
    'parallel-batch': { items: 16 + 4 * random(Math.min(12, 2 + level(world))), ram: 2, slack: 36 },
    frame: { items: 32, ram: 2, slack: 24 },
  }[kind];
  const label = kind === 'parallel-batch' ? 'batch' : kind === 'sequential' ? 'ledger' : kind;
  const job = { id: `${label}-${world.nextId}`, kind, items: spec.items, ram: spec.ram, dueAt: world.tick + spec.slack };
  world.nextId += 1;
  return job;
}

/** Advance one tick. Returns a new world; the input is never mutated. */
export function step(previous: World): { world: World; events: WorldEvent[] } {
  const world = structuredClone(previous);
  const events: WorldEvent[] = [];
  world.tick += 1;

  for (const s of world.structures) {
    if (s.state !== 'building') continue;
    s.progress += 1;
    if (s.progress < blueprints[s.kind].ticks) continue;
    s.state = 'online';
    s.cores = [];
    if (s.kind !== 'bus') events.push({ tone: 'success', text: `${blueprints[s.kind].name} online` });
  }

  world.running = world.running.filter(run => {
    if (run.load > 0) run.load -= 1;
    else run.compute -= 1;
    if (run.on === 'gpu' && run.load === 0) run.cores = [];
    if (run.compute > 0) return true;
    const met = world.tick <= run.job.dueAt;
    settle(world, met);
    if (!met) events.push({ tone: 'error', text: `${run.job.id} finished late` });
    return false;
  });

  // Placed structures claim freed cores before any new job can, one core at a time.
  const queued = world.structures.filter(s => s.state === 'queued');
  if (queued.length) {
    const free = coreStatus(world).filter(core => !core.task).map(core => core.id);
    const live = online(world);
    for (const s of queued) {
      if (!free.length) break;
      if (!attached(live, s)) continue;
      const crew = blueprints[s.kind].cores;
      s.cores.push(...free.splice(0, crew - s.cores.length));
      if (s.cores.length === crew) s.state = 'building';
    }
  }

  world.waiting = world.waiting.filter(job => {
    if (world.tick < job.dueAt) return true;
    settle(world, false);
    events.push({ tone: 'error', text: `${job.id} missed its deadline` });
    return false;
  });

  if (world.tick >= world.nextArrival) {
    const job = arrive(world);
    world.nextArrival = world.tick + Math.max(2, 12 - level(world));
    if (world.waiting.length < QUEUE_CAPACITY) {
      world.waiting.push(job);
    } else {
      settle(world, false);
      events.push({ tone: 'error', text: `Run queue full · ${job.id} dropped` });
    }
  }
  return { world, events };
}

// ---------------------------------------------------------------------------
// Untrusted input: script orders and saved games
// ---------------------------------------------------------------------------

const isObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isCount = (value: unknown, max = 1e9): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max;
const isKind = (value: unknown): value is StructureKind => typeof value === 'string' && Object.hasOwn(blueprints, value);
const isText = (value: unknown): value is string => typeof value === 'string' && value.length <= 40;

export function parseOrder(value: unknown): Order | undefined {
  if (!isObject(value)) return;
  const { type, kind, column, row, id, job, on, cores } = value;
  if (type === 'build' && isKind(kind) && Number.isInteger(column) && Number.isInteger(row)) {
    return { type, kind, column: column as number, row: row as number };
  }
  if (type === 'remove' && isCount(id)) return { type, id };
  if (type === 'run' && isText(job) && (on === 'cpu' || on === 'gpu') && isCount(cores, 1024) && cores > 0) {
    return { type, job, on, cores };
  }
}

export function validWorld(value: unknown): value is World {
  if (!isObject(value) || value.version !== 1) return false;
  const { tech, structures, waiting, running, recent } = value;
  const list = (items: unknown, max: number, check: (item: Record<string, unknown>) => boolean) =>
    Array.isArray(items) && items.length <= max && items.every(item => isObject(item) && check(item));
  const coreIds = (items: unknown) => Array.isArray(items) && items.length <= 1024 && items.every(isText);
  const memory = (items: unknown) => list(items, MAX_STRUCTURES, item => isCount(item.bank) && isCount(item.gb, RAM_PER_BANK));
  const jobKinds: unknown[] = ['small', 'sequential', 'io', 'parallel-batch', 'frame'] satisfies JobKind[];
  const job = (item: unknown) => isObject(item) && isText(item.id) && jobKinds.includes(item.kind) &&
    isCount(item.items, 1024) && isCount(item.ram, 1024) && isCount(item.dueAt);

  if (![value.tick, value.nextId, value.seed, value.nextArrival, value.completed, value.missed]
    .every(item => isCount(item, 2 ** 32))) return false;
  if (typeof value.demand !== 'number' || !(value.demand >= 1 && value.demand < 1e6)) return false;
  if (!isObject(tech) || !isCount(tech.cores, MAX_CPU_CORES) || tech.cores < 1 ||
    !buildOrder.every(kind => typeof tech[kind] === 'boolean')) return false;
  if (!Array.isArray(recent) || recent.length > SLA_WINDOW || !recent.every(item => typeof item === 'boolean')) return false;
  if (!list(structures, MAX_STRUCTURES, item => isCount(item.id) && isKind(item.kind) &&
    Number.isInteger(item.column) && Number.isInteger(item.row) &&
    ['queued', 'building', 'online'].includes(item.state as string) && isCount(item.progress) &&
    coreIds(item.cores) && memory(item.memory))) return false;
  if (!list(waiting, QUEUE_CAPACITY, job)) return false;
  if (!list(running, 1024, item => job(item.job) && (item.on === 'cpu' || item.on === 'gpu') &&
    (item.gpu === undefined || isCount(item.gpu)) && coreIds(item.cores) && memory(item.memory) &&
    isCount(item.load) && isCount(item.compute) && isCount(item.total))) return false;
  const saved = structures as Structure[];
  return saved.some(s => s.id === ROOT_ID && s.kind === 'cpu' && s.state === 'online') &&
    new Set(saved.map(s => s.id)).size === saved.length;
}
