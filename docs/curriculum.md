# foundry_protocol — Concentric Node & Network RTS Curriculum

`foundry_protocol` teaches computer science, hardware reality, TypeScript, and distributed systems from a single CPU core outward—mirroring how real computers and networks are physically built.

## Concentric Compute Node Topology

Every compute node on the RTS sector map shares the **exact same concentric hardware architecture**:

```
              [ Database ]  (Storage Bus — external API boundary)
                    ▲
        [ RAM ] ────┴──── [ RAM ]        Ring 2: Volatile RAM banks encircling CPU & Bus
           │  ┌───────────┐  │
           ├──┤ System Bus├──┤           Ring 1: Address / Data / Control bus ring
           │  │ ┌───┬───┐ │  │
           │  │ │C0 │C1 │ │  │           Center: 4-Core CPU Die (boots with only Core 0!)
           │  │ ├───┼───┤ │  │
           │  │ │C2 │C3 │ │  │
           │  │ └───┴───┘ │  │
           │  └─────┬─────┘  │
        [ RAM ] ────┼──── [ RAM ]
                    ▼
              [ GPU Bus ]   (PCIe x4 bridge — flat 2-cycle transfer/dispatch cost)
                    ▼
           [ GPU · 4 Lanes ] (SIMD parallel VRAM accelerator)
```

## Core Design Principles

1. **Zero leaky metaphors & concentric transferability:**
   - **Center Die (`CPU`, 4 cores total):** Starts with only **Core 0 online (`3 CPU cycles`)**. Waking Cores 1–3 unlocks the full **12-cycle** quad-core budget so the node has headroom to drive buses and peripherals.
   - **Ring 1 (`System Bus`):** Encircles the 4-core CPU with **Address (16-bit)**, **Data (64-bit)**, and **Control (`READ`/`WRITE`)** lines. Must unlock *before* RAM so learners see how moving bits off-die costs cycles and how TypeScript's static types serve as the wire protocol for data moving across the bus.
   - **Ring 2 (`RAM Ring`):** 4 volatile memory banks encircling the CPU and System Bus, reached across the bus when you declare TypeScript `const`/`let` variables. Fast, local, reusable—and wipes clean on process exit.
   - **Outer Peripherals (`Storage Bus → Database`, `GPU PCIe Bus → GPU`):** External hardware beyond process RAM, unlocked *only after* functions and mathematical API boundary contracts are understood.
2. **Pure engineering gates (no fake currencies):** Hardware and network nodes unlock solely by passing real architectural, mathematical, and SLA gates.
3. **CPU vs. GPU Suitability at the Core:**
   - **Small jobs (`< 4` items):** Keep on CPU (avoids `2-cycle` PCIe GPU Bus transfer/dispatch overhead).
   - **Sequential dependency chains ($s_i = f(s_{i-1}, x_i)$):** CPU only.
   - **Branch-heavy / Stateful / Database I/O:** CPU + Storage Bus only (VRAM kernels must be pure math).
   - **Large uniform independent arrays (`≥ 4` items):** Offload over the GPU PCIe Bus (`2 CPU cycles` flat + `4` SIMD lanes in parallel waves).
4. **Step Mode $\to$ Continuous Real-Time RTS Loop:** Stage 1 missions 01–10 run on-demand (`bun run`) so learners master bare metal, Vim, and TypeScript cleanly. Passing Mission 10 activates Node 0's **continuous real-time tick loop** and energizes outbound network trunk beacons toward the scattered peer nodes and shared distributed systems across the sector map.

---

## Stage 1: Boot Node 0 (Single Core $\to$ Concentric Autonomous Node)

| Mission | File | Hardware Unlocked | Concept | Pure Engineering Gate |
| --- | --- | --- | --- | --- |
| **01. Boot Core 0** | `src/cpu.ts` | **Core 0 verified** (1/4 cores, 3 cycles) | Single-core ALU arithmetic, clock cycles, statelessness | Export arithmetic expression `(14 * 3) + 6 = 48` within Core 0's 3-cycle budget. |
| **02. Unlock all 4 CPU cores** | `src/cores.ts` | **Cores 1–3 online** (4/4 cores, **12 cycles**) | Multi-core die activation, cycle budget expansion | Call `wakeCore(1)`, `wakeCore(2)`, `wakeCore(3)` (3/3 Core 0 cycles) to expand Node 0 from 3 $\to$ 12 cycles. |
| **03. Unlock the System Bus** | `src/bus.ts` | **System Bus Ring** (encircles 4-core CPU) | Address/Data/Control channels, transfer cost, TS types as wire contracts | Configure `16`-bit addr / `64`-bit data / `"rw"` control + `WRITE 48` $\to$ `READ 48` loopback over the bus. |
| **04. Unlock encircling RAM** | `src/ram.ts` | **RAM Ring** (4 banks encircling CPU & Bus) | Variables (`const`/`let`), static types, bus read/write reuse, volatility | Declare 3 typed `: number` bindings where `doubledSignal` and `offsetSignal` reuse `baseSignal` (`48, 96, 58`). RAM flushes on exit. |
| **05. Define compute functions** | `src/functions.ts` | **CPU–RAM Call Stack** | Mathematical functions $f: A \to B$, parameters, returns, composition | Export typed `calibrate(raw)` and composed `amplify(raw)` passing 8 multi-input test vectors. |
| **06. Cross an external boundary** | `src/boundary.ts` | **Database Storage Bus** (north conduit) | Memory boundaries, APIs, mathematical contracts (domain/preconditions/codomain) | `validateRequest` accepts 3 valid `PortRequest`s and rejects 3 out-of-domain inputs + opens `"database"` port. |
| **07. Persist state in the database** | `src/database.ts` | **Database** (north vault) | Volatile RAM ring vs. durable storage across process restarts | **Two-run proof:** Runner executes `src/database.ts` in 2 fresh OS processes with wiped RAM; `db["boot-count"]` increments twice. |
| **08. Run sequential workloads** | `src/cpu-worker.ts` | **Sequential Pipeline** (triggers 16-item CPU overload) | Loops, dependent chains, 12-cycle CPU saturation ceiling | `applyLedger` folds deltas with `cpu.compute` (1 cycle each), passes probe vector, persists `ledger-balance = 135`. |
| **09. Wire the GPU Bus & GPU** | `src/gpu-kernel.ts` | **GPU PCIe Bus + GPU** (south bridge + 4 SIMD lanes) | Dedicated PCIe GPU Bus, SIMD parallelism, pure VRAM kernels, 2-cycle transfer cost | Open GPU Bus (`requestPort({ target: "gpu", protocol: 4, voltage: 12 })`), `provision("gpu")`, pure `kernel(x) = x * 2 + 1`, dispatch 16 items (`4` waves), persist `gpu-batch-sum = 164`. |
| **10. Route mixed workloads** | `src/scheduler.ts` | **Live RTS Tick Loop** + Outbound Network Trunk Beacons | Discriminated unions, GPU Bus & SIMD suitability, cost-model routing | Route 5 mixed jobs (`small`, `sequential`, `io`, 16-item `parallel-batch`, 2-item `parallel-batch`) in `≤ 12` CPU cycles with `0` unsuitable GPU dispatches. |

---

## Stages 2–6: Scattered Peer Nodes & Distributed Systems RTS

Zooming out from Node 0 reveals the broader sector map: **scattered Peer Compute Nodes (`Node 1`, `Node 2`, `Node 3`) built with the exact same concentric layout**, plus **shared distributed-systems facilities** (`API Gateway / Load Balancer`, `Message Queue / Event Broker`, `Replicated DB Cluster`). Every new node and shared service unlocks strictly through real networking and distributed-systems engineering gates:

| Stage | Sector Map Targets Unlocked | Real Tools & Engineering Concepts | RTS Gameplay Loop |
| --- | --- | --- | --- |
| **Stage 2: Hardening & Version Control** | **Node 0** under live fault injection | Modules, structured errors, `bun test`, stack traces, real local **Git** (`status`, `diff`, `commit`, `branch`, `merge`, `revert`) | Bad scheduler change causes a live Node 0 brownout $\to$ inspect telemetry and `git revert` to restore SLA; unit tests gate live releases. |
| **Stage 3: Networking & First Peer Nodes** | **API Gateway / Load Balancer** + **Peer Node 1** & **Peer Node 2** (same concentric CPU/Bus/RAM/GPU layout!) | Network boundaries vs. local System Bus, `Bun.serve`, HTTP/JSON contracts, `curl`, DNS/service discovery, token auth, timeouts/retries, idempotency | When Node 0's 12 CPU cycles and 4 GPU lanes saturate under sector load, wire HTTP over network trunks to bring identical Peer Nodes 1 & 2 online behind the API Gateway. |
| **Stage 4: Queues, Backpressure & Orchestration** | **Message Queue / Event Broker** + **Peer Node 3** (burst worker pool) | Async pub/sub, backpressure queues, dead-letter queues, health probes, Dockerfiles, Pods, rolling rollbacks | Buffer sudden sensor bursts in the Message Queue so peer nodes never brown out; clone specialized CPU routers and GPU workers across Nodes 1–3. |
| **Stage 5: Distributed State & Concurrency** | **Replicated DB Cluster** + Full Sector Mesh | Primary/replica replication, consensus & quorum reads/writes, DB transactions, race conditions, shortest-path routing (Dijkstra), real multi-core workers & Amdahl's Law | Migrate local per-node state to the Replicated DB Cluster, survive single-node/link partitions without corruption, and route around congested trunks. |
| **Stage 6: GPU Pipelines & Polyglot Fleet** | Full **Autonomous Compute Grid** | Vector/matrix GPU transforms, local ML anomaly classifier on live streams, **Python / Rust / C#** tracks sharing identical network API contracts | Run Python ML nodes, Rust hot-path routers, and C# services on identical compute nodes across the same live distributed topology. |
