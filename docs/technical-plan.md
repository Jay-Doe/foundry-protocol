# foundry_protocol technical plan

`foundry_protocol` is a **local desktop application** built with Electron, React, TypeScript, Three.js, CodeMirror 6 (Vim), and Bun. Players start at the center of **Node 0** with only **Core 0 (1 of 4 CPU cores, 3 cycles)** online and expand concentrically outward—unlocking all 4 center CPU cores (`12 cycles`), the encircling **System Bus ring**, encircling **RAM ring**, **Functions & Call Stack**, external **API Boundary Contracts**, **Database**, **GPU PCIe Bus & 4-lane GPU**, and a continuous real-time RTS wave loop across a map of scattered identical-layout peer nodes and shared distributed systems.

See [docs/curriculum.md](curriculum.md) for the complete Stage 1–6 curriculum and concentric node architecture.

## Product architecture: native Electron desktop app, local Bun runner

`foundry_protocol` runs natively as a **desktop app** (`bun run desktop` / `bun run desktop:dev`) on the player's own machine:

1. **Native Vim without browser shortcut hijacking:** Browser tabs swallow core Vim chords (`Ctrl+R` reload, `Ctrl+W` close tab, `Ctrl+F`/`Ctrl+B`/`Ctrl+D`/`Ctrl+U`/`Ctrl+N`/`Ctrl+P`, `Ctrl+[`). Electron replaces the browser menu with a Vim-safe native menu and routes all `Ctrl+*` and `Escape` keys directly to CodeMirror 6 Vim.
2. **Direct local Bun execution:** Learner TypeScript runs directly on the local Bun runtime inside an isolated temporary execution folder with wall-clock timeouts (`6s`), stdout/stderr caps (`24 KiB`), and deterministic hardware-call replay—requiring **zero Docker setup** for Foundations (optional `FOUNDRY_RUNNER=docker` remains supported for containerized testing).
3. **Real disk workspace persistence:** In desktop mode, Electron passes `FOUNDRY_DATA_DIR` (`userData/workspace`) to the local Bun server, persisting both `project.json` and real editable project files under `files/src/*.ts`.

## Runtime topology

```mermaid
flowchart LR
  subgraph Desktop["Electron Desktop App (Native Vim + Local Disk Workspace)"]
    UI["Renderer: Start Menu, Concentric 3D Sector Map, Native Vim, Terminal, Live RTS Controls"]
    UI -->|"/api/run, /api/tick, /api/project"| LocalServer["Local Bun Server (127.0.0.1 ephemeral port)"]
    LocalServer <-->|Read / write project files & state| Disk[(userData/workspace)]
    LocalServer -->|Bounded local process + AST & harness checks| BunChild["Local Bun Runtime (src/system.ts contract)"]
    BunChild -->|stdout, VERIFY & FOUNDRY telemetry frames| LocalServer
    LocalServer -->|Replayed hardware state & suitability metrics| UI
  end
```

## Verification & safety boundaries

1. **Dynamic core-scaled cycle budget:** `src/foundry-core.ts` scales `activeCycleBudget(state) = cpuCores * 3` (`3` cycles with only Core 0 online $\to$ `12` cycles once all 4 center cores wake in Mission 02).
2. **Bus-first memory & peripheral gating:** RAM (Mission 04) is gated by the encircling System Bus ring (Mission 03); Database (Mission 07) is gated by the Storage Bus boundary contract (Mission 06); GPU (Mission 09) is gated by the PCIe GPU Bus handshake (`requestPort({ target: "gpu", protocol: 4, voltage: 12 })`).
3. **Static AST & runtime contract verification:** `src/ast-inspect.ts` inspects TypeScript syntax trees (`@codemirror/lang-javascript` parser) to verify arithmetic instructions, typed RAM bindings, variable reuse, and function composition alongside multi-input execution harnesses.
4. **Two-process persistence proof:** Mission 07 (`src/database.ts`) runs across two separate OS processes with completely fresh RAM between runs to prove state survived in the Database.
5. **Strict GPU kernel purity enforcement:** `gpu.map(values, kernel)` blocks host/DB calls inside VRAM kernels and runs a repeatability probe to reject hidden mutable sequential state.
6. **Continuous RTS tick loop (`/api/tick`):** After Mission 10 passes, Node 0 executes incoming mixed waves against the player's actual saved `src/scheduler.ts` on a configurable live interval (`1x`, `2x`, pause, step) and activates outbound network trunk beacons toward scattered peer nodes (`Node 1–3`) and shared distributed-systems hubs (`API Gateway`, `Message Queue`, `DB Cluster`).

## Next milestones

1. Add native desktop packaging (`electron-builder` / code signing) for macOS, Windows, and Linux installers.
2. Implement Stage 2 (local Git workflows, `bun test` CI gates, and live brownout rollback scenarios on Node 0).
3. Implement Stage 3 (`Bun.serve` HTTP networking, API Gateway load balancing, and unlocking scattered identical-layout Peer Nodes 1 & 2 on the 3D RTS map).
