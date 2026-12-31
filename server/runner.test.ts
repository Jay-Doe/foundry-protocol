import { expect, test } from 'bun:test';
import { initialFoundry, type FoundryState } from '../src/foundry-core';
import { isVisionMission, missions, starterFiles } from '../src/missions';
import { COMMANDER_PATH } from '../src/missions';
import { applyOrder, initialWorld, step, techOf, type Job, type World } from '../src/rts-core';
import { allowedCommand, runCommander, runLocally } from './runner';

const solutions: Partial<Record<(typeof missions)[number]['id'], string>> = {
  'cpu-boot': 'export default (14 * 3) + 6;\n',
  'cpu-cores': [
    'import { wakeCore } from "./system.ts";',
    'wakeCore(1);',
    'wakeCore(2);',
    'export default wakeCore(3);',
    '',
  ].join('\n'),
  'bus-unlock': [
    'import { busTransfer, configureBus } from "./system.ts";',
    'configureBus({ addressBits: 16, dataBits: 64, control: "rw" });',
    'busTransfer({ address: 0, op: "WRITE", data: 48 });',
    'export default busTransfer({ address: 0, op: "READ" });',
    '',
  ].join('\n'),
  'ram-unlock': [
    'export const baseSignal: number = 12 * 4;',
    'export const doubledSignal: number = baseSignal * 2;',
    'export const offsetSignal: number = baseSignal + 10;',
    '',
  ].join('\n'),
  functions: [
    'export function calibrate(raw: number): number {',
    '  return raw * 2 + 4;',
    '}',
    'export function amplify(raw: number): number {',
    '  return calibrate(raw) * 3;',
    '}',
    '',
  ].join('\n'),
  contracts: [
    'import { requestPort, type PortRequest } from "./system.ts";',
    'export function validateRequest(req: PortRequest): boolean {',
    '  return req.target === "database" && req.protocol === 2 && req.voltage >= 1 && req.voltage <= 12;',
    '}',
    'const request: PortRequest = { target: "database", protocol: 2, voltage: 6 };',
    'export const ack = validateRequest(request) ? requestPort(request) : null;',
    '',
  ].join('\n'),
  database: [
    'import { db } from "./system.ts";',
    'export function recordBoot(): number {',
    '  const current = db.get("boot-count") ?? 0;',
    '  return db.set("boot-count", current + 1);',
    '}',
    'recordBoot();',
    '',
  ].join('\n'),
  'cpu-saturation': [
    'import { cpu, db } from "./system.ts";',
    'export function applyLedger(initial: number, deltas: number[]): number {',
    '  let balance = initial;',
    '  for (const delta of deltas) {',
    '    balance = cpu.compute(() => balance + delta);',
    '  }',
    '  return balance;',
    '}',
    'const finalBalance = applyLedger(100, [15, -4, 22, 9, -7]);',
    'db.set("ledger-balance", finalBalance);',
    '',
  ].join('\n'),
  'gpu-parallel': [
    'import { db, gpu, provision, requestPort } from "./system.ts";',
    'const readings = [2, 5, 1, 8, 4, 3, 7, 6, 9, 2, 5, 4, 8, 1, 3, 6];',
    'export function kernel(sample: number): number {',
    '  return sample * 2 + 1;',
    '}',
    'requestPort({ target: "gpu", protocol: 4, voltage: 12 });',
    'provision("gpu");',
    'const calibrated = gpu.map(readings, kernel);',
    'const total = calibrated.reduce((sum, value) => sum + value, 0);',
    'db.set("gpu-batch-sum", total);',
    '',
  ].join('\n'),
  scheduler: [
    'import { cpu, db, gpu, type Workload } from "./system.ts";',
    'export function executeWorkload(job: Workload): number {',
    '  switch (job.kind) {',
    '    case "small":',
    '      return job.values.reduce((sum, v) => sum + cpu.compute(() => v * 2), 0);',
    '    case "sequential":',
    '      return job.deltas.reduce((acc, d) => cpu.compute(() => acc + d), job.seed);',
    '    case "io": {',
    '      const next = (db.get(job.key) ?? 0) + job.delta;',
    '      return db.set(job.key, next);',
    '    }',
    '    case "parallel-batch": {',
    '      const out = job.values.length >= 4',
    '        ? gpu.map(job.values, x => x * 2)',
    '        : job.values.map(v => cpu.compute(() => v * 2));',
    '      return out.reduce((sum, v) => sum + v, 0);',
    '    }',
    '  }',
    '}',
    '',
  ].join('\n'),
};

test('completes all 10 concentric Stage 1 engineering gates', async () => {
  const files = starterFiles();
  let state: FoundryState = initialFoundry();
  expect(state.cpuCores).toBe(1);
  expect(state.cyclesLeft).toBe(3);

  for (const mission of missions.filter(m => !isVisionMission(m))) {
    files[mission.file] = solutions[mission.id]!;
    const result = await runLocally(mission, files, allowedCommand(`bun run ${mission.file}`)!, state);
    expect(result.exitCode).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.matched).toBe(true);
    expect(result.foundry).toBeDefined();
    state = result.foundry!;
  }

  expect(state.cpuCores).toBe(4);
  expect(state.bus).toBe(true);
  expect(state.ram).toBe(true);
  expect(state.functions).toBe(true);
  expect(state.dbBus).toBe(true);
  expect(state.database).toBe(true);
  expect(state.cpuVerified).toBe(true);
  expect(state.gpuBus).toBe(true);
  expect(state.gpu).toBe(true);
  expect(state.realtime).toBe(true);
  expect(state.records['boot-count']).toBe(2);
  expect(state.records['ledger-balance']).toBe(135);
  expect(state.records['gpu-batch-sum']).toBe(164);
  expect(state.records['audit-total']).toBe(1);
  expect(state.wavesSettled).toBe(1);
}, 30_000);

test('enforces concentric gating: 4 cores -> Bus -> RAM -> DB -> GPU Bus -> GPU & workload suitability', async () => {
  const files = starterFiles();

  // M01 rejects hardcoded 48 without ALU arithmetic.
  files['src/cpu.ts'] = 'export default 48;\n';
  const m1Hardcoded = await runLocally(missions[0], files, allowedCommand('bun run src/cpu.ts')!, initialFoundry());
  expect(m1Hardcoded.matched).toBe(false);
  expect(m1Hardcoded.stdout).toContain('hardcoding 48');

  // M02 rejects hardcoding 4 without actually waking Cores 1-3.
  files['src/cores.ts'] = 'export default 4;\n';
  const m2Fake = await runLocally(missions[1], files, allowedCommand('bun run src/cores.ts')!, initialFoundry());
  expect(m2Fake.matched).toBe(false);
  expect(m2Fake.stdout).toContain('1/4 cores');

  // M03 rejects configuring the System Bus before all 4 CPU cores are unlocked.
  files['src/bus.ts'] = solutions['bus-unlock']!;
  const m3TooEarly = await runLocally(missions[2], files, allowedCommand('bun run src/bus.ts')!, initialFoundry());
  expect(m3TooEarly.matched).toBe(false);
  expect(m3TooEarly.stderr).toContain('Unlock all 4 CPU cores');

  // M04 rejects unlocking RAM before the System Bus is online!
  const fourCoresOnly: FoundryState = { ...initialFoundry(), cpuCores: 4, cyclesLeft: 12 };
  files['src/ram.ts'] = solutions['ram-unlock']!;
  const m4NoBus = await runLocally(missions[3], files, allowedCommand('bun run src/ram.ts')!, fourCoresOnly);
  expect(m4NoBus.matched).toBe(false);
  expect(m4NoBus.stdout).toContain('Unlock the System Bus');

  // M04 rejects hardcoded numbers that do not read baseSignal from RAM.
  const busOnline: FoundryState = { ...fourCoresOnly, bus: true };
  files['src/ram.ts'] = [
    'export const baseSignal: number = 12 * 4;',
    'export const doubledSignal: number = 96;',
    'export const offsetSignal: number = 58;',
  ].join('\n');
  const m4NoReuse = await runLocally(missions[3], files, allowedCommand('bun run src/ram.ts')!, busOnline);
  expect(m4NoReuse.matched).toBe(false);
  expect(m4NoReuse.stdout).toContain('Reference baseSignal');

  // M07 fails volatile RAM counter across 2 fresh processes!
  const dbBusOpen: FoundryState = { ...busOnline, ram: true, functions: true, dbBus: true };
  const m7Volatile = await runLocally(missions[6], starterFiles(), allowedCommand('bun run src/database.ts')!, dbBusOpen);
  expect(m7Volatile.matched).toBe(false);
  expect(m7Volatile.stdout).toContain('RAM resets to 0');

  // M09 blocks provision("gpu") until the dedicated GPU PCIe Bus is opened first!
  const preGpu: FoundryState = { ...dbBusOpen, database: true, cpuVerified: true };
  files['src/gpu-kernel.ts'] = [
    'import { gpu, provision } from "./system.ts";',
    'provision("gpu");',
    'export function kernel(sample: number): number { return sample * 2 + 1; }',
    'gpu.map([1, 2, 3, 4], kernel);',
  ].join('\n');
  const noGpuBus = await runLocally(missions[8], files, allowedCommand('bun run src/gpu-kernel.ts')!, preGpu);
  expect(noGpuBus.matched).toBe(false);
  expect(noGpuBus.stderr).toContain('GPU PCIe Bus is offline');

  // M09 blocks impure DB I/O inside a GPU VRAM kernel!
  files['src/gpu-kernel.ts'] = [
    'import { db, gpu, provision, requestPort } from "./system.ts";',
    'requestPort({ target: "gpu", protocol: 4, voltage: 12 });',
    'provision("gpu");',
    'export function kernel(sample: number): number { db.set("bad", sample); return sample * 2 + 1; }',
    'gpu.map([1, 2, 3, 4], kernel);',
  ].join('\n');
  const impureDb = await runLocally(missions[8], files, allowedCommand('bun run src/gpu-kernel.ts')!, preGpu);
  expect(impureDb.matched).toBe(false);
  expect(impureDb.stderr).toContain('GPU Kernel Contract Violation');

  // M09 blocks stateful sequential accumulators sneaking into a GPU kernel!
  files['src/gpu-kernel.ts'] = [
    'import { gpu, provision, requestPort } from "./system.ts";',
    'requestPort({ target: "gpu", protocol: 4, voltage: 12 });',
    'provision("gpu");',
    'let acc = 0;',
    'export function kernel(sample: number): number { acc += sample; return acc; }',
    'gpu.map([1, 2, 3, 4], kernel);',
  ].join('\n');
  const impureState = await runLocally(missions[8], files, allowedCommand('bun run src/gpu-kernel.ts')!, preGpu);
  expect(impureState.matched).toBe(false);
  expect(impureState.stderr).toContain('external mutable state');

  // M10 flags GPU overuse on tiny batches & CPU saturation on 16-item batches!
  const gpuOnline: FoundryState = { ...preGpu, gpuBus: true, gpu: true };
  files['src/scheduler.ts'] = [
    'import { cpu, db, gpu, type Workload } from "./system.ts";',
    'export function executeWorkload(job: Workload): number {',
    '  if (job.kind === "small") return gpu.map(job.values, x => x * 2).reduce((a, b) => a + b, 0);',
    '  if (job.kind === "sequential") return job.deltas.reduce((a, d) => cpu.compute(() => a + d), job.seed);',
    '  if (job.kind === "io") return db.set(job.key, (db.get(job.key) ?? 0) + job.delta);',
    '  return gpu.map(job.values, x => x * 2).reduce((a, b) => a + b, 0);',
    '}',
  ].join('\n');
  const wastedGpu = await runLocally(missions[9], files, allowedCommand('bun run src/scheduler.ts')!, gpuOnline);
  expect(wastedGpu.matched).toBe(false);
  expect(wastedGpu.stdout).toContain('Wasted GPU Bus dispatch overhead');

  // Running 16 items on CPU saturates the 12-cycle budget!
  files['src/scheduler.ts'] = [
    'import { cpu, db, type Workload } from "./system.ts";',
    'export function executeWorkload(job: Workload): number {',
    '  if (job.kind === "small" || job.kind === "parallel-batch") return job.values.reduce((s, v) => s + cpu.compute(() => v * 2), 0);',
    '  if (job.kind === "sequential") return job.deltas.reduce((a, d) => cpu.compute(() => a + d), job.seed);',
    '  return db.set(job.key, (db.get(job.key) ?? 0) + job.delta);',
    '}',
  ].join('\n');
  const cpuOverload = await runLocally(missions[9], files, allowedCommand('bun run src/scheduler.ts')!, gpuOnline);
  expect(cpuOverload.matched).toBe(false);
  expect(cpuOverload.stderr).toContain('CPU cycle budget exhausted');
  expect(cpuOverload.telemetry?.overload).toBe(true);
}, 30_000);

test('caps output and execution time locally', async () => {
  const files = starterFiles();
  files['src/cpu.ts'] = 'console.log("x".repeat(30000)); export default 48;\n';
  const truncated = await runLocally(missions[0], files, allowedCommand('bun run src/cpu.ts')!, initialFoundry());
  expect(truncated.stopped).toBe('output');
  expect(truncated.matched).toBe(false);
  expect(truncated.stdout.length + truncated.stderr.length).toBeLessThanOrEqual(24 * 1024);

  const listing = await runLocally(missions[0], starterFiles(), allowedCommand('ls src')!, initialFoundry());
  expect(listing.stdout).toContain('cpu.ts');
  expect(listing.stdout).toContain('cores.ts');
  expect(listing.stdout).toContain('bus.ts');
  expect(listing.stdout).toContain('scheduler.ts');
  expect(listing.stdout).toContain('system.ts');
}, 15_000);

function boardWithJobs(foundry: FoundryState): World {
  let world = initialWorld(techOf(foundry));
  const receipt = applyOrder(world, { type: 'build', kind: 'bus', column: 1, row: 0 });
  if (!receipt.ok) throw new Error(receipt.reason);
  world = step({ ...receipt.world, nextArrival: 1e9 }).world;
  world = step(world).world;
  const job = (id: string): Job => ({ id, kind: 'small', items: 3, ram: 0, dueAt: 100 });
  return { ...world, waiting: ['small-1', 'small-2', 'small-3'].map(job) };
}
const online: FoundryState = { ...initialFoundry(), cpuCores: 2, cyclesLeft: 6, bus: true, ram: true };

test('the starter commander fills free cores and stops there', async () => {
  const result = await runCommander(starterFiles(), COMMANDER_PATH, online, boardWithJobs(online));
  expect(result).toEqual({
    ok: true, stdout: '', stderr: '',
    orders: ['small-1', 'small-2'].map(job => ({ type: 'run', job, on: 'cpu', cores: 1 })),
  });
}, 15_000);

test('scripts see refusals immediately, build on the grid, and lose their orders when they crash', async () => {
  const files = starterFiles();
  files['src/opening.ts'] = [
    'import { game, type StructureKind } from "./system.ts";',
    'const wanted: StructureKind[] = ["ram", "gpu"];',
    'for (const kind of wanted) {',
    '  const site = game.findSite(kind);',
    '  console.log(kind, site ? game.build(kind, site.column, site.row).ok : game.canBuild(kind, 1, 1));',
    '}',
    'console.log(game.run("small-1", { cores: 2 }));',
    'console.log(game.dimms.free, game.cores.free);',
    '',
  ].join('\n');
  const world = boardWithJobs(online);
  const [mission] = missions;
  const once = await runLocally(mission, files, allowedCommand('bun run src/opening.ts')!, online, world);
  expect(once.stderr).toBe('');
  expect(once.orders).toHaveLength(1);
  expect(once.orders![0]).toMatchObject({ type: 'build', kind: 'ram' });
  expect(once.stdout).toContain('ram true');
  expect(once.stdout).toContain('GPU is locked');
  expect(once.stdout).toContain('cannot be split');
  expect(once.stdout).toContain('3 2');
  expect(applyOrder(world, once.orders![0]!).ok).toBe(true);

  files['src/opening.ts'] += 'throw new Error("boom");\n';
  const crashed = await runCommander(files, 'src/opening.ts', online, world);
  expect(crashed.ok).toBe(false);
  expect(crashed.stderr).toContain('boom');
  expect(crashed.orders).toEqual([]);
}, 15_000);
