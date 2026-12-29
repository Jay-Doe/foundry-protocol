import { expect, test } from 'bun:test';
import { missions, starterFiles, type RunResult, type TickResult } from '../src/missions';
import { initialFoundry } from '../src/foundry-core';
import { createRunHandler, createTickHandler } from './api';

const mission = missions[0];
const origin = 'http://localhost:3000';
const request = (body: object, endpoint = '/api/run', site = origin) => new Request(`${origin}${endpoint}`, {
  method: 'POST', headers: { origin: site, 'content-type': 'application/json' }, body: JSON.stringify(body),
});
const payload = { missionId: mission.id, files: starterFiles(), command: `bun run ${mission.file}`, foundry: initialFoundry() };
const result = { stdout: 'CPU ALU executed 2 instructions\n', stderr: '', exitCode: 0, matched: true } satisfies RunResult;

void test('passes only validated project files and fixed command arguments', async () => {
  const run = createRunHandler(3000, async (lesson, files, command, foundry) => {
    expect(lesson).toEqual(mission);
    expect(files).toEqual(payload.files);
    expect(command).toEqual(['bun', 'run', './src/cpu.ts']);
    expect(foundry).toEqual(payload.foundry);
    return result;
  });
  const response = await run(request(payload));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual(result);
});

void test('rejects foreign origins, unsupported commands, and invalid project files before the runner', async () => {
  const run = createRunHandler(3000, async () => { throw new Error('Runner should not be called'); });
  expect((await run(request(payload, '/api/run', 'https://other.invalid'))).status).toBe(403);
  expect((await run(request({ ...payload, command: 'bun run src/cpu.ts && pwd' }))).status).toBe(400);
  expect((await run(request({ ...payload, files: { '../cpu.ts': '' } }))).status).toBe(400);
  expect((await run(request({ ...payload, files: { 'src/cpu.ts': 'a'.repeat(16_385) } }))).status).toBe(400);
  expect((await run(request({ ...payload, files: { 'src/system.ts': '' } }))).status).toBe(400);
  expect((await run(request({ ...payload, foundry: { ...payload.foundry, cyclesLeft: -1 } }))).status).toBe(400);
});

void test('allows one active command and releases the slot', async () => {
  let start!: () => void;
  let finish!: (value: RunResult) => void;
  const started = new Promise<void>(resolve => { start = resolve; });
  const complete = new Promise<RunResult>(resolve => { finish = resolve; });
  const run = createRunHandler(3000, () => { start(); return complete; });
  const pending = run(request(payload));
  await started;
  expect((await run(request(payload))).status).toBe(429);
  finish(result);
  expect((await pending).status).toBe(200);
  expect((await run(request(payload))).status).toBe(200);
});

void test('gates /api/tick behind the realtime engineering unlock', async () => {
  const tickResult: TickResult = {
    waveNumber: 2,
    ok: true,
    stderr: '',
    foundry: { ...initialFoundry(), cpuCores: 4, cyclesLeft: 12, realtime: true, wavesSettled: 2 },
    telemetry: {
      cpuCyclesUsed: 10,
      cpuCyclesBudget: 12,
      cpuCoresActive: 4,
      busTransfers: [],
      gpuDispatchCycles: 2,
      gpuItems: 16,
      gpuWaves: 4,
      gpuUnsuitableCalls: 0,
      ramSlots: [],
      ramFlushed: true,
      dbReads: 1,
      dbWrites: 1,
      stackCalls: 0,
      workloads: [],
      overload: false,
    },
  };
  const tick = createTickHandler(3000, async () => tickResult);
  expect((await tick(request({ files: starterFiles(), foundry: initialFoundry(), waveNumber: 2 }, '/api/tick'))).status).toBe(400);
  const active = { ...initialFoundry(), cpuCores: 4, cyclesLeft: 12, realtime: true };
  const ok = await tick(request({ files: starterFiles(), foundry: active, waveNumber: 2 }, '/api/tick'));
  expect(ok.status).toBe(200);
  expect(await ok.json()).toEqual(tickResult);
});
