// The `game` object scripts import from "./system.ts". Orders are checked here against a snapshot so
// scripts get immediate answers, then re-checked against the live world by the client.
import { readFileSync } from 'node:fs';
import {
  applyOrder,
  coreStatus,
  nearestSite,
  parseOrder,
  placementIssue,
  resources,
  sla,
  type Job,
  type JobKind,
  type Order,
  type Processor,
  type Structure,
  type StructureKind,
  type Tech,
  type World,
} from './rts-core';

export type { JobKind, Processor, StructureKind };
export type OrderResult = { ok: true } | { ok: false; reason: string };
export type WaitingJob = Readonly<Omit<Job, 'dueAt'> & { ticksLeft: number }>;
export type PlacedStructure = Readonly<Pick<Structure, 'id' | 'kind' | 'column' | 'row' | 'state'>>;

let world = JSON.parse(readFileSync(new URL('./world.json', import.meta.url), 'utf8')) as World;

function issue(request: Order): OrderResult {
  const order = parseOrder(request);
  if (!order) return { ok: false, reason: `Invalid order: ${JSON.stringify(request)}` };
  const receipt = applyOrder(world, order);
  if (!receipt.ok) return receipt;
  world = receipt.world;
  process.stdout.write(`\x1eORDER ${JSON.stringify(order)}\x1f`);
  return { ok: true };
}

export const game = {
  get tick(): number { return world.tick; },
  /** Blueprints unlocked by passing engineering gates. */
  get tech(): Readonly<Tech> { return world.tech; },
  /** Percentage of recent jobs finished on time. */
  get sla(): number { return sla(world) ?? 100; },

  /** Each meter is { free, used, total }. */
  get cores() { return resources(world).cores; },
  get ram() { return resources(world).ram; },
  get gpus() { return resources(world).gpus; },
  get lanes() { return resources(world).lanes; },
  get dimms() { return resources(world).dimms; },
  /** Every core by id, with the task it is busy on. */
  get coreList() { return coreStatus(world); },

  /** Jobs waiting in the run queue, oldest first. */
  get jobs(): WaitingJob[] {
    return world.waiting.map(({ dueAt, ...job }) => ({ ...job, ticksLeft: dueAt - world.tick }));
  },
  get structures(): PlacedStructure[] {
    return world.structures.map(({ id, kind, column, row, state }) => ({ id, kind, column, row, state }));
  },

  /** Start a waiting job. A GPU run holds one core only while data crosses the bus. */
  run(job: string | { id: string }, options: { on?: Processor; cores?: number } = {}): OrderResult {
    const { on = 'cpu', cores = 1 } = options;
    return issue({ type: 'run', job: typeof job === 'string' ? job : job.id, on, cores });
  },
  /** Place a structure with its top-left tile at (column, row). */
  build(kind: StructureKind, column: number, row: number): OrderResult {
    return issue({ type: 'build', kind, column, row });
  },
  canBuild(kind: StructureKind, column: number, row: number): OrderResult {
    const reason = placementIssue(world, kind, column, row);
    return reason ? { ok: false, reason } : { ok: true };
  },
  /** The valid site closest to the starting die. */
  findSite(kind: StructureKind): { column: number; row: number } | undefined {
    return nearestSite(world, kind);
  },
  /** Demolish a structure, or cancel it while it is being built. */
  remove(id: number): OrderResult {
    return issue({ type: 'remove', id });
  },
};
