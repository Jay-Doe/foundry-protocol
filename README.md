# foundry_protocol

A local desktop-first, terminal-driven, isometric systems-engineering RTS for learning programming from a single CPU core outward to distributed networks.

You start at the center of **Node 0** with **only Core 0 (1 of 4 CPU cores, 3 cycles)** online. Passing 10 real TypeScript engineering gates unlocks the node concentrically from the silicon outward:

1. **Core 0 ALU** (`src/cpu.ts`) $\to$ **All 4 Center CPU Cores** (`src/cores.ts`, expanding `3 → 12` cycles)
2. **Encircling System Bus Ring** (`src/bus.ts` — Address/Data/Control channels & TypeScript wire contracts)
3. **Encircling RAM Ring** (`src/ram.ts` — volatile typed variables) $\to$ **Functions & Call Stack** (`src/functions.ts`)
4. **External API Boundaries & Contracts** (`src/boundary.ts`) $\to$ **Persistent Database** (`src/database.ts`, two-process proof)
5. **Sequential CPU Workloads** (`src/cpu-worker.ts`) $\to$ **GPU PCIe Bus & 4-Lane SIMD GPU** (`src/gpu-kernel.ts`)
6. **Workload Suitability Scheduler** (`src/scheduler.ts`) $\to$ flips Node 0 into a **continuous real-time RTS tick loop** and lights up outbound trunks toward scattered identical-layout peer compute nodes (`Node 1`, `Node 2`, `Node 3`) and shared distributed systems (`API Gateway`, `Message Queue`, `DB Cluster`).

## Run as a Desktop App (Recommended — Native Vim)

Running in Electron gives Vim full native keyboard control (`Esc`, `Ctrl+[`, `Ctrl+R` redo, `Ctrl+W`, `Ctrl+D`/`Ctrl+U`, `Ctrl+F`/`Ctrl+B` without browser shortcuts intercepting them), runs your TypeScript directly on your local Bun runtime with no Docker required, and persists your workspace files to local disk.

```sh
bun install --frozen-lockfile
bun run desktop
```

For desktop development with DevTools (`Cmd+Alt+I` / `F12`) and `Cmd+Shift+R` reload:

```sh
bun run desktop:dev
```

You can also run the local server standalone on `http://127.0.0.1:3000`:

```sh
bun start
```

## Gameplay & Workflow

1. Select **TypeScript** in the Start Menu and watch the narrated **"Why TypeScript?"** Manim briefing, then enter **Node 0**.
2. Open the first file with `vim src/cpu.ts` (or press **Shift+E**). Press `i` to insert, `Esc` or `Ctrl+[` for Normal mode, `Ctrl+r` to redo, and `:wq` (or `:x`) to save and return to the terminal.
3. Press **Shift+T** from Vim Normal mode to focus the terminal while keeping your draft open.
4. Run `bun run src/cpu.ts` to execute your code on the local Bun runtime and inspect live hardware telemetry.
5. Use `lesson`, `hint`, `docs [term]`, `missions`, and `mission next` from the terminal at any time.
6. After Mission 10 (`src/scheduler.ts`), Node 0 activates the **continuous real-time RTS loop**—use the HUD buttons or `rts status`, `rts pause`, `rts resume`, `rts step` to control incoming waves, and zoom out (`−` or the overview button) to inspect the scattered peer nodes and distributed systems across the sector.

## Verify

```sh
bun run check
bun run build
bun test
```

Optional Docker runner check (when `FOUNDRY_RUNNER=docker`):

```sh
TEST_DOCKER=1 bun test
```

See [docs/curriculum.md](docs/curriculum.md) for the full Stage 1–6 curriculum and [docs/technical-plan.md](docs/technical-plan.md) for architecture details.
