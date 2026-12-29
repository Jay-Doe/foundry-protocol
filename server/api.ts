import { missions, validProject, type ProjectFiles } from '../src/missions';
import { validFoundry, type FoundryState } from '../src/foundry-core';
import { allowedCommand, runLiveWaveTick, runWorkspaceCommand, RunnerUnavailable } from './runner';

const MAX_BODY_BYTES = 160 * 1024;
const error = (message: string, status: number) => Response.json({ error: message }, { status });

async function readBody(request: Request) {
  if (!request.body) return;
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let length = 0;
  let body = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(body + decoder.decode()) as unknown;
      length += value.byteLength;
      if (length > MAX_BODY_BYTES) return;
      body += decoder.decode(value, { stream: true });
    }
  } catch {
    return;
  } finally {
    void reader.cancel().catch(() => {}).finally(() => reader.releaseLock());
  }
}

function checkOrigin(request: Request, getPort: () => number) {
  const port = getPort();
  const origins = new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`]);
  const reqOrigin = new URL(request.url).origin;
  const headerOrigin = request.headers.get('origin') ?? reqOrigin;
  return origins.has(reqOrigin) &&
    origins.has(headerOrigin) &&
    request.headers.get('sec-fetch-site') !== 'cross-site';
}

export function createRunHandler(portOrGetter: number | (() => number), run = runWorkspaceCommand) {
  const getPort = typeof portOrGetter === 'function' ? portOrGetter : () => portOrGetter;
  let running = false;

  return async function handleRun(request: Request) {
    if (!checkOrigin(request, getPort)) {
      return error('Open the local workspace to run commands.', 403);
    }
    if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json') {
      return error('Expected a JSON command.', 415);
    }

    const body = await readBody(request);
    if (!body || typeof body !== 'object' || !('missionId' in body) || !('files' in body) ||
        !('foundry' in body) || !validFoundry(body.foundry) ||
        !('command' in body) || !validProject(body.files) || typeof body.command !== 'string' ||
        body.command.length > 120) {
      return error('Invalid command or project exceeds the workspace limits.', 400);
    }
    const mission = missions.find(item => item.id === body.missionId);
    if (!mission) return error('Unknown mission.', 400);
    const command = allowedCommand(body.command);
    if (!command) return error('Command unavailable. Type help to see what you can run here.', 400);
    if (running) return error('The runner is busy. Wait for the current command to finish.', 429);

    running = true;
    try {
      return Response.json(await run(mission, body.files, command, body.foundry));
    } catch (issue) {
      if (issue instanceof RunnerUnavailable) return error(issue.message, 503);
      console.error('Local runner request failed', issue);
      return error('The Bun runner could not finish this request.', 500);
    } finally {
      running = false;
    }
  };
}

export function createTickHandler(
  portOrGetter: number | (() => number),
  tick = runLiveWaveTick,
) {
  const getPort = typeof portOrGetter === 'function' ? portOrGetter : () => portOrGetter;
  let ticking = false;

  return async function handleTick(request: Request) {
    if (!checkOrigin(request, getPort)) {
      return error('Open the local workspace to run live ticks.', 403);
    }
    if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json') {
      return error('Expected a JSON tick payload.', 415);
    }

    const body = await readBody(request);
    if (!body || typeof body !== 'object' || !('files' in body) || !('foundry' in body) ||
        !('waveNumber' in body) || !validProject(body.files as ProjectFiles) ||
        !validFoundry(body.foundry as FoundryState) ||
        typeof body.waveNumber !== 'number' || !Number.isInteger(body.waveNumber) || body.waveNumber < 1) {
      return error('Invalid live tick request.', 400);
    }
    if (!(body.foundry as FoundryState).realtime) {
      return error('Real-time RTS loop unlocks after Mission 10.', 400);
    }
    if (ticking) return error('Previous tick is still running.', 429);

    ticking = true;
    try {
      return Response.json(await tick(body.files as ProjectFiles, body.foundry as FoundryState, body.waveNumber));
    } catch (issue) {
      if (issue instanceof RunnerUnavailable) return error(issue.message, 503);
      console.error('Live RTS tick failed', issue);
      return error('The live RTS tick could not finish.', 500);
    } finally {
      ticking = false;
    }
  };
}
