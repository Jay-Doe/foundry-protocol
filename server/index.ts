import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import workspace from '../index.html';
import { migrateFoundry, type FoundryState } from '../src/foundry-core';
import { validProject, type MissionId, type ProjectFiles } from '../src/missions';
import { validWorld } from '../src/rts-core';
import { createCommanderHandler, createRunHandler } from './api';

const requestedPort = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(requestedPort) || requestedPort < 0 || requestedPort > 65_535) {
  throw new Error('PORT must be a valid TCP port (or 0 for ephemeral).');
}

const dataDir = process.env.FOUNDRY_DATA_DIR;
const isDev = process.env.FOUNDRY_DEV === '1';

interface PersistedWorkspace {
  files: ProjectFiles;
  completed: MissionId[];
  index: number;
  foundry: FoundryState;
}

async function readDiskWorkspace(): Promise<PersistedWorkspace | null> {
  if (!dataDir) return null;
  try {
    const raw = await readFile(path.join(dataDir, 'project.json'), 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedWorkspace>;
    const foundry = migrateFoundry(parsed?.foundry);
    if (!parsed || !validProject(parsed.files) || !foundry || !Array.isArray(parsed.completed)) {
      return null;
    }
    return { ...(parsed as PersistedWorkspace), foundry };
  } catch {
    return null;
  }
}

async function writeDiskWorkspace(payload: PersistedWorkspace) {
  if (!dataDir) return;
  const filesDir = path.join(dataDir, 'files');
  await mkdir(path.join(filesDir, 'src'), { recursive: true });
  await writeFile(path.join(dataDir, 'project.json'), JSON.stringify(payload, null, 2), 'utf8');
  for (const [relPath, contents] of Object.entries(payload.files)) {
    const target = path.resolve(filesDir, relPath);
    if (!target.startsWith(filesDir + path.sep)) continue;
    await writeFile(target, contents, 'utf8');
  }
}

/** Saved apart from the project because it changes every few seconds. */
async function readDiskWorld() {
  if (!dataDir) return null;
  try {
    const world: unknown = JSON.parse(await readFile(path.join(dataDir, 'world.json'), 'utf8'));
    return validWorld(world) ? world : null;
  } catch {
    return null;
  }
}

let actualPort = requestedPort;
const runHandler = createRunHandler(() => actualPort);
const commanderHandler = createCommanderHandler(() => actualPort);

function isLocalOrigin(request: Request, port: number) {
  const origins = new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`]);
  const reqOrigin = new URL(request.url).origin;
  const headerOrigin = request.headers.get('origin') ?? reqOrigin;
  return origins.has(reqOrigin) &&
    origins.has(headerOrigin) &&
    request.headers.get('sec-fetch-site') !== 'cross-site';
}

const server = Bun.serve({
  hostname: '127.0.0.1',
  port: requestedPort,
  development: false,
  idleTimeout: 25,
  maxRequestBodySize: 160 * 1024,
  routes: {
    '/': workspace,
    '/api/health': {
      GET: () => Response.json({
        ok: true,
        desktop: process.env.FOUNDRY_DESKTOP === '1',
        persistedOnDisk: Boolean(dataDir),
        dev: isDev,
      }),
    },
    '/api/run': { POST: runHandler },
    '/api/commander': { POST: commanderHandler },
    '/api/world': {
      GET: async request => {
        if (!isLocalOrigin(request, actualPort)) {
          return Response.json({ error: 'Forbidden origin.' }, { status: 403 });
        }
        return Response.json({ world: await readDiskWorld() });
      },
      POST: async request => {
        if (!isLocalOrigin(request, actualPort)) {
          return Response.json({ error: 'Forbidden origin.' }, { status: 403 });
        }
        if (!dataDir) return Response.json({ ok: true });
        try {
          const world: unknown = await request.json();
          if (!validWorld(world)) return Response.json({ error: 'Invalid world snapshot.' }, { status: 400 });
          await mkdir(dataDir, { recursive: true });
          await writeFile(path.join(dataDir, 'world.json'), JSON.stringify(world), 'utf8');
          return Response.json({ ok: true });
        } catch {
          return Response.json({ error: 'Could not persist the world.' }, { status: 500 });
        }
      },
    },
    '/api/project': {
      GET: async request => {
        if (!isLocalOrigin(request, actualPort)) {
          return Response.json({ error: 'Forbidden origin.' }, { status: 403 });
        }
        return Response.json({ project: await readDiskWorkspace(), persistedOnDisk: Boolean(dataDir) });
      },
      POST: async request => {
        if (!isLocalOrigin(request, actualPort)) {
          return Response.json({ error: 'Forbidden origin.' }, { status: 403 });
        }
        if (!dataDir) return Response.json({ ok: true, persistedOnDisk: false });
        try {
          const body = await request.json() as Partial<PersistedWorkspace>;
          const foundry = migrateFoundry(body?.foundry);
          if (!body || !validProject(body.files) || !foundry || !Array.isArray(body.completed)) {
            return Response.json({ error: 'Invalid workspace snapshot.' }, { status: 400 });
          }
          await writeDiskWorkspace({
            files: body.files,
            completed: body.completed,
            index: Number.isInteger(body.index) ? body.index! : 0,
            foundry,
          });
          return Response.json({ ok: true, persistedOnDisk: true });
        } catch {
          return Response.json({ error: 'Could not persist workspace.' }, { status: 500 });
        }
      },
    },
  },
  fetch: () => new Response('Not found', { status: 404 }),
});

actualPort = server.port ?? requestedPort;
console.log(`FOUNDRY_READY http://127.0.0.1:${actualPort}`);
console.log(`foundry_protocol is listening at http://127.0.0.1:${actualPort}`);
