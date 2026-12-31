import { describe, expect, test } from 'bun:test';
import { devVisionFoundry, initialFoundry } from './foundry-core';
import {
  applyOrder,
  blueprints,
  coreStatus,
  initialWorld,
  isParallel,
  liveNetwork,
  nearestSite,
  parseOrder,
  placementIssue,
  planRun,
  resources,
  ROOT_ID,
  sla,
  step,
  techOf,
  validWorld,
  type Job,
  type Order,
  type StructureKind,
  type World,
} from './rts-core';

const everything = techOf(devVisionFoundry(true));

function must(world: World, order: Order) {
  const receipt = applyOrder(world, order);
  if (!receipt.ok) throw new Error(`${JSON.stringify(order)}: ${receipt.reason}`);
  return receipt.world;
}
const refusal = (world: World, order: Order) => {
  const receipt = applyOrder(world, order);
  return receipt.ok ? undefined : receipt.reason;
};
const build = (world: World, kind: StructureKind, column: number, row: number) =>
  must(world, { type: 'build', kind, column, row });
/** Advance with arrivals switched off so tests control the queue. */
function advance(world: World, ticks: number) {
  for (let i = 0; i < ticks; i++) world = step({ ...world, nextArrival: 1e9 }).world;
  return world;
}
const withJob = (world: World, job: Partial<Job>): World =>
  ({ ...world, waiting: [...world.waiting, { id: 'job', kind: 'small', items: 2, ram: 0, dueAt: world.tick + 500, ...job }] });

/** Die at (-1..0, -1..0) with a bus line running east along row 0. */
function busLine(length: number) {
  let world = initialWorld(everything);
  for (let column = 1; column <= length; column++) world = build(world, 'bus', column, 0);
  return advance(world, length * 2 + 2);
}

describe('board', () => {
  test('starts with nothing but the CPU die and one awake core', () => {
    const world = initialWorld(techOf(initialFoundry()));
    expect(world.structures.map(s => s.kind)).toEqual(['cpu']);
    const { cores, ram, gpus } = resources(world);
    expect([cores.total, ram.total, gpus.total]).toEqual([1, 0, 0]);
    expect(placementIssue(world, 'bus', 1, 0)).toContain('locked');
  });

  test('placement follows the bus, the board edge, keep-outs and other hardware', () => {
    let world = initialWorld(everything);
    expect(placementIssue(world, 'bus', 1, 0)).toBeUndefined();
    expect(placementIssue(world, 'bus', 1, 1)).toContain('Extend the bus');
    expect(placementIssue(world, 'bus', 0, 0)).toContain('occupied');
    expect(placementIssue(world, 'bus', 13, 0)).toContain('Outside');
    expect(placementIssue(world, 'bus', 5, -6)).toContain('Keep-out');
    expect(placementIssue(world, 'ram', 1, 0)).toContain('System Bus');
    world = build(world, 'bus', 1, 0);
    expect(placementIssue(world, 'ram', 1, 1)).toBeUndefined();
    // A device conducts nothing: a bus cannot continue from the far side of a RAM bank.
    world = build(world, 'ram', 1, 1);
    expect(placementIssue(world, 'bus', 3, 1)).toContain('Extend the bus');
  });

  test('bus tiles come online outward and hops measure distance to the nearest die', () => {
    const world = busLine(5);
    const { hops } = liveNetwork(world);
    expect(world.structures.filter(s => s.kind === 'bus').map(s => hops.get(s.id))).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('resources', () => {
  test('construction keeps cores busy, then releases them', () => {
    let world = build(busLine(3), 'ram', 1, 1);
    world = advance(world, 1);
    expect(coreStatus(world).filter(core => core.task === 'build ram')).toHaveLength(1);
    world = advance(world, blueprints.ram.ticks);
    expect(resources(world).cores.used).toBe(0);
    expect(resources(world).ram).toEqual({ free: 8, used: 0, total: 8 });
  });

  test('RAM is pinned at placement, and DIMM slots and PCIe lanes cap each die', () => {
    let world = busLine(8);
    expect(placementIssue(world, 'gpu', 1, 1)).toContain('GB RAM');
    for (const [column, row] of [[1, -1], [3, -1], [1, 1], [3, 1]] as const) world = build(world, 'ram', column, row);
    expect(placementIssue(world, 'ram', 5, 1)).toContain('DIMM');
    world = advance(world, 20);
    expect(resources(world).ram.total).toBe(32);

    world = build(world, 'gpu', 5, 1);
    expect(resources(world).ram.used).toBe(2);
    world = build(world, 'gpu', 8, 1);
    expect(placementIssue(world, 'optic', 9, 0)).toBeUndefined();
    world = build(world, 'storage', 7, -2);
    expect(resources(world).lanes.free).toBe(0);
    expect(placementIssue(world, 'optic', 9, 0)).toContain('PCIe lanes');

    // A second die lifts every cap.
    world = advance(world, 60);
    expect(world.structures.every(s => s.state === 'online')).toBe(true);
    world = build(world, 'bus', -2, 0);
    world = advance(build(world, 'cpu', -4, 0), 30);
    const after = resources(world);
    expect([after.cores.total, after.lanes.total, after.dimms.total]).toEqual([8, 40, 8]);
  });

  test('refuses to demolish what is in use or what would cut hardware off', () => {
    let world = advance(build(busLine(3), 'ram', 3, 1), 12);
    const [first, , third] = world.structures.filter(s => s.kind === 'bus');
    const bank = world.structures.find(s => s.kind === 'ram')!;
    expect(refusal(world, { type: 'remove', id: ROOT_ID })).toContain('starting CPU');
    expect(refusal(world, { type: 'remove', id: first!.id })).toContain('cut other hardware');
    expect(refusal(world, { type: 'remove', id: third!.id })).toContain('cut other hardware');
    world = must(withJob(world, { kind: 'sequential', items: 5, ram: 1 }), { type: 'run', job: 'job', on: 'cpu', cores: 1 });
    expect(refusal(world, { type: 'remove', id: bank.id })).toContain('live allocations');
    world = advance(world, 10);
    world = must(world, { type: 'remove', id: bank.id });
    expect(resources(world).ram.total).toBe(0);
    // Cancelling an order that has not started also works.
    world = build(world, 'ram', 3, 1);
    world = must(world, { type: 'remove', id: world.nextId - 1 });
    expect(world.structures.some(s => s.kind === 'ram')).toBe(false);
  });
});

describe('jobs', () => {
  function equipped(gpuColumn = 3) {
    let world = advance(build(busLine(10), 'ram', 1, 1), 12);
    world = advance(build(world, 'gpu', gpuColumn, 1), 20);
    return world;
  }

  test('sequential work takes one core; parallel work splits', () => {
    const world = withJob(withJob(equipped(), { id: 'chain', kind: 'sequential', items: 8, ram: 1 }),
      { id: 'batch', kind: 'parallel-batch', items: 16, ram: 2 });
    expect(refusal(world, { type: 'run', job: 'chain', on: 'cpu', cores: 2 })).toContain('cannot be split');
    expect(refusal(world, { type: 'run', job: 'chain', on: 'gpu', cores: 1 })).toContain('independent items');
    const batch = world.waiting.find(job => job.id === 'batch')!;
    expect(planRun(world, batch, 'cpu', 1)).toMatchObject({ compute: 16 });
    expect(planRun(world, batch, 'cpu', 4)).toMatchObject({ compute: 4 });
  });

  test('a GPU run returns its core after the transfer and keeps the GPU busy', () => {
    let world = withJob(equipped(), { kind: 'parallel-batch', items: 24, ram: 2 });
    world = must(world, { type: 'run', job: 'job', on: 'gpu', cores: 1 });
    expect(resources(world).cores.used).toBe(1);
    world = advance(world, world.running[0]!.load);
    expect(resources(world).cores.used).toBe(0);
    expect(resources(world).gpus.used).toBe(1);
    world = advance(world, 6);
    expect(world.running).toHaveLength(0);
    expect(resources(world)).toMatchObject({ gpus: { used: 0 }, ram: { used: 2 } });
    expect(sla(world)).toBe(100);
  });

  test('distance from the die costs transfer ticks', () => {
    const job = { kind: 'parallel-batch', items: 16, ram: 0 } as const;
    const loadAt = (column: number) => {
      const world = withJob(equipped(column), job);
      const plan = planRun(world, world.waiting[0]!, 'gpu', 1);
      if (typeof plan === 'string') throw new Error(plan);
      return plan.load;
    };
    expect(loadAt(9)).toBeGreaterThan(loadAt(3));
  });

  test('late and dropped jobs count against the SLA', () => {
    let world = initialWorld(techOf(initialFoundry()));
    for (let i = 0; i < 80; i++) world = step(world).world;
    expect(world.missed).toBeGreaterThan(0);
    expect(sla(world)).toBe(0);
  });
});

test('step is deterministic and never mutates its input', () => {
  const start = initialWorld(everything, 42);
  const frozen = JSON.stringify(start);
  let a = start;
  let b = start;
  for (let i = 0; i < 100; i++) { a = step(a).world; b = step(b).world; }
  expect(a).toEqual(b);
  expect(JSON.stringify(start)).toBe(frozen);
});

test('a simple scripted opening keeps up with demand from one die', () => {
  let world = initialWorld(everything, 7);
  const plan: StructureKind[] = ['bus', 'bus', 'bus', 'ram', 'bus', 'bus', 'bus', 'gpu', 'storage'];
  for (let tick = 0; tick < 600; tick++) {
    const next = plan[0];
    const site = next && nearestSite(world, next);
    if (next && site) { world = build(world, next, site.column, site.row); plan.shift(); }
    for (const job of world.waiting) {
      const gpu = isParallel(job.kind) && applyOrder(world, { type: 'run', job: job.id, on: 'gpu', cores: 1 });
      const receipt = gpu && gpu.ok ? gpu : applyOrder(world, { type: 'run', job: job.id, on: 'cpu', cores: 1 });
      if (receipt.ok) world = receipt.world;
    }
    world = step(world).world;
    expect(validWorld(world)).toBe(true);
    const { cores, ram, lanes } = resources(world);
    expect(cores.used).toBeLessThanOrEqual(cores.total);
    expect(ram.used).toBeLessThanOrEqual(ram.total);
    expect(lanes.used).toBeLessThanOrEqual(lanes.total);
  }
  expect(plan).toEqual([]);
  expect(world.completed).toBeGreaterThan(40);
  expect(sla(world)!).toBeGreaterThanOrEqual(80);
});

test('rejects malformed orders and saves', () => {
  expect(parseOrder({ type: 'build', kind: 'toString', column: 1, row: 0 })).toBeUndefined();
  expect(parseOrder({ type: 'build', kind: 'bus', column: 1.5, row: 0 })).toBeUndefined();
  expect(parseOrder({ type: 'run', job: 'a', on: 'cpu', cores: 0 })).toBeUndefined();
  expect(parseOrder({ type: 'remove', id: 3, extra: 1 })).toEqual({ type: 'remove', id: 3 });
  const world = initialWorld(everything);
  expect(validWorld(JSON.parse(JSON.stringify(busLine(4))))).toBe(true);
  expect(validWorld({ ...world, structures: [] })).toBe(false);
  expect(validWorld({ ...world, tech: { ...world.tech, cores: 9 } })).toBe(false);
  expect(validWorld(null)).toBe(false);
});
