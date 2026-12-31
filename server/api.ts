import { isProjectPath, missions, validProject } from '../src/missions';
import { validFoundry } from '../src/foundry-core';
import { validWorld } from '../src/rts-core';
import { allowedCommand, runCommander, runWorkspaceCommand, RunnerUnavailable } from './runner';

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
    const world: unknown = 'world' in body ? body.world : undefined;
    if (world !== undefined && !validWorld(world)) return error('Invalid world snapshot.', 400);
    const mission = missions.find(item => item.id === body.missionId);
    if (!mission) return error('Unknown mission.', 400);
    const command = allowedCommand(body.command);
    if (!command) return error('Command unavailable. Type help to see what you can run here.', 400);
    if (running) return error('The runner is busy. Wait for the current command to finish.', 429);

    running = true;
    try {
      return Response.json(await run(mission, body.files, command, body.foundry, world));
    } catch (issue) {
      if (issue instanceof RunnerUnavailable) return error(issue.message, 503);
      console.error('Local runner request failed', issue);
      return error('The Bun runner could not finish this request.', 500);
    } finally {
      running = false;
    }
  };
}

/** Runs the deployed commander. It has its own slot so autopilot never blocks the terminal. */
export function createCommanderHandler(
  portOrGetter: number | (() => number),
  run = runCommander,
) {
  const getPort = typeof portOrGetter === 'function' ? portOrGetter : () => portOrGetter;
  let running = false;

  return async function handleCommander(request: Request) {
    if (!checkOrigin(request, getPort)) {
      return error('Open the local workspace to deploy a commander.', 403);
    }
    if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json') {
      return error('Expected a JSON payload.', 415);
    }

    const body = await readBody(request);
    if (!body || typeof body !== 'object' || !('files' in body) || !('file' in body) ||
        !('foundry' in body) || !('world' in body) || !validProject(body.files) ||
        typeof body.file !== 'string' || !body.file.endsWith('.ts') || !isProjectPath(body.file) ||
        !Object.hasOwn(body.files, body.file) || !validFoundry(body.foundry) || !validWorld(body.world)) {
      return error('Invalid commander request.', 400);
    }
    if (running) return error('The previous commander run is still going.', 429);

    running = true;
    try {
      return Response.json(await run(body.files, body.file, body.foundry, body.world));
    } catch (issue) {
      if (issue instanceof RunnerUnavailable) return error(issue.message, 503);
      console.error('Commander run failed', issue);
      return error('The commander could not finish.', 500);
    } finally {
      running = false;
    }
  };
}
