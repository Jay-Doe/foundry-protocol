# RTS rules

The board starts empty apart from one CPU die with Core 0 awake. Engineering gates unlock blueprints. You place them, keep up with incoming jobs, and automate the work from TypeScript.

The rules live in [src/rts-core.ts](../src/rts-core.ts). The keyboard, `bun run` scripts and the deployed commander all send orders through the same `applyOrder()`, so a script can never do something a player cannot.

## Resources

There is no currency. Hardware is either free or busy.

| Resource | Comes from | Used by |
| --- | --- | --- |
| CPU cores | 1 at start, 4 after gate 02, 4 more per CPU die | Jobs, construction and GPU transfers |
| RAM | 8 GB per bank | Jobs while they run, some structures for as long as they stand |
| GPUs | 1 job at a time, 4 items per tick | Parallel jobs |
| PCIe lanes | 20 per die | GPU x8, Storage x4, Optic Array x4 |
| DIMM slots | 4 per die (two channels, two banks each) | RAM banks |

## Structures

| Key | Structure | Tiles | Build cost | Unlocked by |
| --- | --- | --- | --- | --- |
| B B | System Bus | 1×1 | 1 core, 1 tick | Gate 03 |
| B R | RAM Bank | 2×1 | 1 core, 8 ticks, 1 DIMM slot | Gate 04 |
| B D | Storage | 2×2 | 1 core, 10 ticks, 1 GB, 4 lanes | Gate 07 |
| B G | GPU | 3×2 | 2 cores, 16 ticks, 2 GB, 8 lanes | Gate 09 |
| B C | CPU Die | 2×2 | 4 cores, 24 ticks, 4 GB | Gate 10 |
| B O | Optic Array | 1×1 | 1 core, 8 ticks, 1 GB, 4 lanes | Gate V1 |

- The bus extends from a CPU die or another bus tile. Everything else must touch a bus tile.
- Placed structures claim cores as they free up, before any new job can.
- Demolishing is refused while something is in use, or when it would cut other hardware off the bus.

## Jobs

The clock runs at 2 ticks per second. One core processes one item per tick.

| Kind | Needs | Notes |
| --- | --- | --- |
| `small` | Nothing | Fits in cache |
| `sequential` | 1 GB | One core only: each step depends on the last |
| `io` | 1 GB and Storage | One core only |
| `parallel-batch` | 2 GB | Splits across cores or runs on a GPU |
| `frame` | 2 GB | From the Optic Array. One extra transfer tick on a GPU for the stencil halo |

Distance matters. RAM, Storage and GPU transfers each take 1 tick per 3 bus tiles to the nearest die. A GPU job holds one core for the transfer (2 ticks plus distance), then the core is free while the GPU works.

The run queue holds 8 jobs. Late and dropped jobs lower the SLA, which covers the last 20 jobs. Load rises while deadlines are met and backs off when they are not, so it settles at what your board can sustain. There is no fail state.

## Commander

`deploy` runs `src/commander.ts` once per second of game time. Each run is a fresh process that receives a snapshot, and its orders are checked again against the live board. A crash recalls the commander and discards that run's orders.

```ts
import { game } from "./system.ts";

for (const job of [...game.jobs].sort((a, b) => a.ticksLeft - b.ticksLeft)) {
  const parallel = job.kind === "parallel-batch" || job.kind === "frame";
  if (parallel && game.run(job, { on: "gpu" }).ok) continue;
  game.run(job);
}
```

`cat README.md` in the game terminal lists the full `game` API.
