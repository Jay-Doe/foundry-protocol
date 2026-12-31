import { expect, test } from 'bun:test';
import { COMMANDER_PATH, missions, starterFiles, type CommanderResult, type RunResult } from '../src/missions';
import { initialFoundry } from '../src/foundry-core';
import { initialWorld, techOf } from '../src/rts-core';
import { createCommanderHandler, createRunHandler } from './api';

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
  expect((await run(request({ ...payload, world: { version: 1 } }))).status).toBe(400);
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

void test('runs a deployed commander only with a saved script and a valid world', async () => {
  const result: CommanderResult = { ok: true, stdout: '', stderr: '', orders: [{ type: 'remove', id: 2 }] };
  const world = initialWorld(techOf(initialFoundry()));
  const deploy = createCommanderHandler(3000, async (files, file, foundry, received) => {
    expect(file).toBe(COMMANDER_PATH);
    expect(received).toEqual(world);
    return result;
  });
  const body = { files: starterFiles(), file: COMMANDER_PATH, foundry: initialFoundry(), world };
  const send = (change: object, site = origin) => deploy(request({ ...body, ...change }, '/api/commander', site));
  expect((await send({}, 'https://other.invalid')).status).toBe(403);
  expect((await send({ file: 'src/missing.ts' })).status).toBe(400);
  expect((await send({ file: 'README.md' })).status).toBe(400);
  expect((await send({ world: { ...world, structures: [] } })).status).toBe(400);
  const ok = await send({});
  expect(ok.status).toBe(200);
  expect(await ok.json()).toEqual(result);
});
