# foundry_protocol — Curriculum

`foundry_protocol` teaches computer science, hardware reality, TypeScript, and distributed systems from a single CPU core outward—mirroring how real computers and networks are physically built.

> Passing a gate unlocks a blueprint. Players choose where it goes on the grid. See [rts.md](rts.md) for structures, costs and jobs.

## Core Design Principles

1. **Zero leaky metaphors:**
   - **Center Die (`CPU`, 4 cores total):** Starts with only **Core 0 online (`3 CPU cycles`)**. Waking Cores 1–3 unlocks the full **12-cycle** quad-core budget so the node has headroom to drive buses and peripherals.
   - **`System Bus`:** Links the CPU to everything else with **Address (16-bit)**, **Data (64-bit)**, and **Control (`READ`/`WRITE`)** lines. Must unlock *before* RAM so learners see how moving bits off-die costs cycles and how TypeScript's static types serve as the wire protocol for data moving across the bus.
   - **`RAM`:** Volatile memory banks attached to the System Bus, reached across the bus when you declare TypeScript `const`/`let` variables. Fast, local, reusable—and wipes clean on process exit.
   - **Outer Peripherals (`Storage Bus → Database`, `GPU PCIe Bus → GPU`):** External hardware beyond process RAM, unlocked *only after* functions and mathematical API boundary contracts are understood.
2. **Pure engineering gates (no fake currencies):** Hardware and network nodes unlock solely by passing real architectural, mathematical, and SLA gates.
3. **CPU vs. GPU Suitability at the Core:**
   - **Small jobs (`< 4` items):** Keep on CPU (avoids `2-cycle` PCIe GPU Bus transfer/dispatch overhead).
   - **Sequential dependency chains ($s_i = f(s_{i-1}, x_i)$):** CPU only.
   - **Branch-heavy / Stateful / Database I/O:** CPU + Storage Bus only (VRAM kernels must be pure math).
   - **Large uniform independent arrays (`≥ 4` items):** Offload over the GPU PCIe Bus (`2 CPU cycles` flat + `4` SIMD lanes in parallel waves).
4. **Gates and the board run side by side:** Missions run on demand with `bun run` while the board keeps ticking. Dialogs and lessons pause it, and there is no fail state, so learners can take their time.

---

## Stage 1: Boot Node 0 (Single Core $\to$ Autonomous Node)

| Mission | File | Hardware Unlocked | Concept | Pure Engineering Gate |
| --- | --- | --- | --- | --- |
| **01. Boot Core 0** | `src/cpu.ts` | **Core 0 verified** (1/4 cores, 3 cycles) | Single-core ALU arithmetic, clock cycles, statelessness | Export arithmetic expression `(14 * 3) + 6 = 48` within Core 0's 3-cycle budget. |
| **02. Unlock all 4 CPU cores** | `src/cores.ts` | **Cores 1–3 online** (4/4 cores, **12 cycles**) | Multi-core die activation, cycle budget expansion | Call `wakeCore(1)`, `wakeCore(2)`, `wakeCore(3)` (3/3 Core 0 cycles) to expand Node 0 from 3 $\to$ 12 cycles. |
| **03. Unlock the System Bus** | `src/bus.ts` | **System Bus** blueprint | Address/Data/Control channels, transfer cost, TS types as wire contracts | Configure `16`-bit addr / `64`-bit data / `"rw"` control + `WRITE 48` $\to$ `READ 48` loopback over the bus. |
| **04. Unlock RAM** | `src/ram.ts` | **RAM Bank** blueprint | Variables (`const`/`let`), static types, bus read/write reuse, volatility | Declare 3 typed `: number` bindings where `doubledSignal` and `offsetSignal` reuse `baseSignal` (`48, 96, 58`). RAM flushes on exit. |
| **05. Define compute functions** | `src/functions.ts` | **CPU–RAM Call Stack** | Mathematical functions $f: A \to B$, parameters, returns, composition | Export typed `calibrate(raw)` and composed `amplify(raw)` passing 8 multi-input test vectors. |
| **06. Cross an external boundary** | `src/boundary.ts` | **Database Storage Bus** | Memory boundaries, APIs, mathematical contracts (domain/preconditions/codomain) | `validateRequest` accepts 3 valid `PortRequest`s and rejects 3 out-of-domain inputs + opens `"database"` port. |
| **07. Persist state in the database** | `src/database.ts` | **Storage** blueprint | Volatile RAM vs. durable storage across process restarts | **Two-run proof:** Runner executes `src/database.ts` in 2 fresh OS processes with wiped RAM; `db["boot-count"]` increments twice. |
| **08. Run sequential workloads** | `src/cpu-worker.ts` | **Sequential Pipeline** (triggers 16-item CPU overload) | Loops, dependent chains, 12-cycle CPU saturation ceiling | `applyLedger` folds deltas with `cpu.compute` (1 cycle each), passes probe vector, persists `ledger-balance = 135`. |
| **09. Wire the GPU Bus & GPU** | `src/gpu-kernel.ts` | **GPU** blueprint (4 SIMD lanes) | Dedicated PCIe GPU Bus, SIMD parallelism, pure VRAM kernels, 2-cycle transfer cost | Open GPU Bus (`requestPort({ target: "gpu", protocol: 4, voltage: 12 })`), `provision("gpu")`, pure `kernel(x) = x * 2 + 1`, dispatch 16 items (`4` waves), persist `gpu-batch-sum = 164`. |
| **10. Route mixed workloads** | `src/scheduler.ts` | **CPU Die** blueprint | Discriminated unions, GPU Bus & SIMD suitability, cost-model routing | Route 5 mixed jobs (`small`, `sequential`, `io`, 16-item `parallel-batch`, 2-item `parallel-batch`) in `≤ 12` CPU cycles with `0` unsuitable GPU dispatches. |

---

## Stages 2–6: Scattered Peer Nodes & Distributed Systems RTS

> **Not built.** This roadmap predates the move to a build grid. The map no longer shows fixed peer nodes or shared services, so these stages need a new design on top of the grid.

Zooming out from Node 0 reveals the broader sector map: **scattered Peer Compute Nodes (`Node 1`, `Node 2`, `Node 3`) built with the exact same concentric layout**, plus **shared distributed-systems facilities** (`API Gateway / Load Balancer`, `Message Queue / Event Broker`, `Replicated DB Cluster`). Every new node and shared service unlocks strictly through real networking and distributed-systems engineering gates:

| Stage | Sector Map Targets Unlocked | Real Tools & Engineering Concepts | RTS Gameplay Loop |
| --- | --- | --- | --- |
| **Stage 2: Hardening & Version Control** | **Node 0** under live fault injection | Modules, structured errors, `bun test`, stack traces, real local **Git** (`status`, `diff`, `commit`, `branch`, `merge`, `revert`) | Bad scheduler change causes a live Node 0 brownout $\to$ inspect telemetry and `git revert` to restore SLA; unit tests gate live releases. |
| **Stage 3: Networking & First Peer Nodes** | **API Gateway / Load Balancer** + **Peer Node 1** & **Peer Node 2** (same concentric CPU/Bus/RAM/GPU layout!) | Network boundaries vs. local System Bus, `Bun.serve`, HTTP/JSON contracts, `curl`, DNS/service discovery, token auth, timeouts/retries, idempotency | When Node 0's 12 CPU cycles and 4 GPU lanes saturate under sector load, wire HTTP over network trunks to bring identical Peer Nodes 1 & 2 online behind the API Gateway. |
| **Stage 4: Queues, Backpressure & Orchestration** | **Message Queue / Event Broker** + **Peer Node 3** (burst worker pool) | Async pub/sub, backpressure queues, dead-letter queues, health probes, Dockerfiles, Pods, rolling rollbacks | Buffer sudden sensor bursts in the Message Queue so peer nodes never brown out; clone specialized CPU routers and GPU workers across Nodes 1–3. |
| **Stage 5: Distributed State & Concurrency** | **Replicated DB Cluster** + Full Sector Mesh | Primary/replica replication, consensus & quorum reads/writes, DB transactions, race conditions, shortest-path routing (Dijkstra), real multi-core workers & Amdahl's Law | Migrate local per-node state to the Replicated DB Cluster, survive single-node/link partitions without corruption, and route around congested trunks. |
| **Stage 6: GPU Pipelines & Polyglot Fleet** | Full **Autonomous Compute Grid** | Vector/matrix GPU transforms, local ML anomaly classifier on live streams, **Python / Rust / C#** tracks sharing identical network API contracts | Run Python ML nodes, Rust hot-path routers, and C# services on identical compute nodes across the same live distributed topology. |
