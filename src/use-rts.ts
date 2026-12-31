import { useCallback, useEffect, useRef, useState } from 'react';
import { initialFoundry, type FoundryState } from './foundry-core';
import type { CommanderResult, ProjectFiles } from './missions';
import {
  applyOrder,
  blueprints,
  buildOrder,
  initialWorld,
  step,
  techOf,
  TICKS_PER_SECOND,
  validWorld,
  type Order,
  type World,
  type WorldEvent,
} from './rts-core';

const STORAGE_KEY = 'foundry_protocol.world.v1';
const SAVE_INTERVAL_MS = 4_000;
/** The commander runs once per second of game time. */
const COMMANDER_TICKS = TICKS_PER_SECOND;

export interface Alert extends WorldEvent { id: number; tick: number }

function savedLocally(): unknown {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
  } catch {
    return null;
  }
}

/**
 * Owns the live world: the clock, saving, alerts and the deployed commander.
 * `foundry` stays undefined until the saved project has loaded.
 */
export function useRts({ foundry, files, suspended }: {
  foundry: FoundryState | undefined;
  files: ProjectFiles;
  suspended: boolean;
}) {
  const [world, setWorld] = useState<World>(() => initialWorld(techOf(initialFoundry())));
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [commander, setCommander] = useState<string>();
  const [commanderNote, setCommanderNote] = useState('');

  // Orders and ticks can land between renders, so they always start from this copy.
  const live = useRef(world);
  const project = useRef({ foundry, files, commander });
  project.current = { foundry, files, commander };
  const commanderBusy = useRef(false);
  const savedAt = useRef(0);
  const nextAlert = useRef(1);

  const commit = useCallback((next: World) => {
    live.current = next;
    setWorld(next);
  }, []);

  const notify = useCallback((tone: Alert['tone'], text: string) => {
    const alert = { id: nextAlert.current++, tick: live.current.tick, tone, text };
    setAlerts(previous => [...previous.filter(item => item.text !== text).slice(-4), alert]);
  }, []);

  /** Apply an order and return the reason when it is refused. */
  const issue = useCallback((order: Order): string | undefined => {
    const receipt = applyOrder(live.current, order);
    if (!receipt.ok) return receipt.reason;
    commit(receipt.world);
  }, [commit]);

  const issueAll = useCallback((orders: readonly Order[]) =>
    orders.map(issue).filter(reason => reason !== undefined), [issue]);

  const advance = useCallback(() => {
    const { world: next, events } = step(live.current);
    commit(next);
    for (const { tone, text } of events) notify(tone, text);
  }, [commit, notify]);

  const reset = useCallback((state: FoundryState) => {
    commit(initialWorld(techOf(state), Date.now()));
    setAlerts([]);
    setCommander(undefined);
  }, [commit]);

  const deploy = useCallback((file: string | undefined) => {
    setCommander(file);
    setCommanderNote('');
  }, []);

  useEffect(() => {
    let active = true;
    void fetch('/api/world')
      .then(response => response.ok ? response.json() as Promise<{ world?: unknown }> : null)
      .then(data => data?.world, () => undefined)
      .then(disk => {
        if (!active) return;
        commit([disk, savedLocally()].find(validWorld) ?? initialWorld(techOf(initialFoundry()), Date.now()));
        setReady(true);
      });
    return () => { active = false; };
  }, [commit]);

  // Passing a gate unlocks its blueprint here.
  useEffect(() => {
    if (!ready || !foundry) return;
    const tech = techOf(foundry);
    const before = live.current.tech;
    if (tech.cores === before.cores && buildOrder.every(kind => tech[kind] === before[kind])) return;
    commit({ ...live.current, tech });
    if (tech.cores > before.cores) notify('success', `${tech.cores} CPU cores awake`);
    for (const kind of buildOrder) {
      if (!tech[kind] || before[kind]) continue;
      const { name, key } = blueprints[kind];
      notify('success', `Blueprint unlocked: ${name} · B then ${key.toUpperCase()}`);
    }
  }, [ready, foundry, commit, notify]);

  const running = ready && foundry !== undefined && !suspended && !paused;
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(advance, 1000 / TICKS_PER_SECOND / speed);
    return () => window.clearInterval(id);
  }, [running, speed, advance]);

  useEffect(() => {
    const { foundry: state, files: source } = project.current;
    if (!commander || !state || world.tick % COMMANDER_TICKS || commanderBusy.current) return;
    commanderBusy.current = true;
    void (async () => {
      let failure: string | undefined;
      try {
        const response = await fetch('/api/commander', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ files: source, file: commander, foundry: state, world: live.current }),
        });
        const result = await response.json() as CommanderResult | { error: string };
        // Recalled or replaced while this run was in flight.
        if (project.current.commander !== commander) return;
        if ('error' in result) failure = result.error;
        else if (!result.ok) failure = result.stderr.trim().split('\n').find(line => /error|limit/i.test(line)) ?? 'it exited early';
        else {
          const refused = issueAll(result.orders);
          setCommanderNote(refused[0] ?? result.stdout.trim().split('\n').at(-1) ?? '');
        }
      } catch {
        failure = 'the local Bun runner could not be reached';
      } finally {
        commanderBusy.current = false;
      }
      if (failure && project.current.commander === commander) {
        setCommander(undefined);
        notify('error', `Commander recalled: ${failure}`);
      }
    })();
  }, [commander, world.tick, issueAll, notify]);

  const save = useCallback(() => {
    savedAt.current = Date.now();
    const snapshot = JSON.stringify(live.current);
    try {
      localStorage.setItem(STORAGE_KEY, snapshot);
    } catch { /* The disk copy below still covers the desktop app. */ }
    void fetch('/api/world', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: snapshot, keepalive: true,
    }).catch(() => {});
  }, []);
  useEffect(() => {
    if (ready && Date.now() - savedAt.current > SAVE_INTERVAL_MS) save();
  }, [world, ready, save]);
  useEffect(() => {
    if (!ready) return;
    window.addEventListener('pagehide', save);
    return () => window.removeEventListener('pagehide', save);
  }, [ready, save]);

  return {
    world, alerts, paused, speed, commander, commanderNote,
    issue, issueAll, notify, advance, reset, deploy, setPaused, setSpeed,
  };
}

export type RtsSession = ReturnType<typeof useRts>;
