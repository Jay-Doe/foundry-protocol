# Computer Vision Module — Design, Manim Presentation & Implementation Plan

Status: **implemented (voiceover synthesis pending `ELEVENLABS_API_KEY`)** · Scope: TypeScript track (Vision I unlocked after Mission 10, V1–V7 directly playable & testable in dev mode); Python track (Stage 7) remains planned.

> There was no prior CV plan in the repo or git history; the only anchors are Stage 6 in [curriculum.md](curriculum.md) ("local ML anomaly classifier on live streams"), Stage 4 "sensor bursts", and the Python track blurb ("sensor-classification workloads"). This document locks the architecture, dev-mode workflow, Manim visual/narration design, and delivery phases against the actual codebase.

## 1. Goals, decisions & non-goals

**Locked decisions**

1. **Unlock gate:** Vision I (**V1–V4**) unlocks directly after Mission 10 (`scheduler`, i.e., `state.gpu && state.realtime`). Vision II (**V5–V6**) stays behind Stage 4 (Message Queue) and Vision III (**V7**) behind Stage 6 in production mode.
2. **Dev mode access:** When running in dev mode (`FOUNDRY_DEV=1` or unpackaged Electron), **all Vision missions (V1–V7) are directly playable, jumpable, and testable** via both UI controls and terminal commands, using genuine `FoundryState` presets so the real runner, contracts, and telemetry execute unchanged.
3. **Presentation:** All teaching animations use the existing **ManimGL + ElevenLabs pipeline** under [lessons/](../lessons/) (`lessons/colors.json`, `lessons/render.sh`, `lessons/voiceovers.py`, `lessons/scripts.json`) and render inside the existing [LessonDeck](../src/lesson-deck.tsx) and briefing-player chrome.
4. **CPU cost model:** Keep `cpu.compute` at 1 cycle/call (zero impact on Missions 01–10) and introduce `cpu.scan` at **`CPU_PIXELS_PER_CYCLE = 8`** so an `8×8` CPU pass uses 8/12 cycles and a second pass overflows intentionally.
5. **Synthetic-first v1:** Deterministic seeded frames generated inside the child process; no webcam, no network fetches, no native OpenCV/ONNX. Optional host-side PNG import (`vision.load(...)`, downsampled to `16×16` grayscale) is deferred post-v1.

**Non-goals (v1)**

- No real deep learning; the classifier is nearest-centroid → perceptron sized to be transparent.
- No second execution engine or second UI paradigm; vision is a Node 0 peripheral plus one docked 2D panel.

## 2. Curriculum placement & mission specs

All frames are grayscale grids (`8×8` = 64 px in V1–V5, `16×16` = 256 px in V6–V7) so they align with `MAX_GPU_ITEMS = 64` for `gpu.map` and make cycle pressure legible.

| Track | Missions | Prod unlock | Dev unlock |
| --- | --- | --- | --- |
| **Vision I — Pixels & Kernels** | V1–V4 | `state.gpu && state.realtime` (after M10) | Always unlocked |
| **Vision II — Blobs & Streams** | V5–V6 | Stage 4 (Message Queue) | Always unlocked |
| **Vision III — Classifier** | V7 | Stage 6 | Always unlocked |

Add an optional `track: 'core' | 'vision'` and `stageGate?: 'stage1' | 'stage4' | 'stage6'` on `Mission` in [src/missions.ts](../src/missions.ts) so Stage 1 completion copy at Mission 10 continues to fire cleanly and announces the Optic Array (`mission next` / watch Vision briefing) rather than treating V7 as the end of Stage 1.

| # | Name | File | Concept | Gate (hidden seeds) |
| --- | --- | --- | --- | --- |
| V1 | **Open the Optic Array** | `src/optic.ts` | Image = `width × height × u8`, row-major `y * w + x`, port handshake (`protocol: 6`, `voltage: 12`) | Open Vision Bus, provision `"vision"`, capture frame, return mean brightness within 4 cycles. |
| V2 | **Threshold & Histogram (CPU)** | `src/histogram.ts` | Per-pixel CPU loops, `8 px/cycle` cost, why CPU saturates | Return 8×8 histogram + threshold count; a second pass on 12 cycles **must overflow**. |
| V3 | **Per-pixel kernel on GPU** | `src/pixel-kernel.ts` | `gpu.map` point ops (invert, threshold, gamma) | Same result as V2 in `≤ 2` CPU cycles + 16 SIMD waves, `0` unsuitable dispatches. |
| V4 | **Edges with a stencil** | `src/edges.ts` | `3×3` neighborhoods, Sobel `Gx`/`Gy`, edge-replicated halo, why `number → number` isn't enough | `gpu.stencil` Sobel matches reference across 5 hidden frames, border policy respected. |
| V5 | **Find the blobs** | `src/blobs.ts` | Connected components / flood-fill, bounding boxes, why labelling is *sequential* | Detect N targets on noisy frames; calling `gpu.*` for labelling trips suitability check. |
| V6 | **Frame stream** | `src/stream.ts` | 10 fps arrivals, bounded FIFO queue, drop-oldest vs drop-newest, latency budget | In live RTS loop: `≥ 95 %` processed, queue never exceeds capacity, p95 latency `≤` budget. |
| V7 | **Classify the contacts** | `src/classify.ts` | Features (area, aspect, edge density), train/test split, determinism, confusion matrix | Held-out accuracy `≥ 90 %` on unseen seeds; identical fixed-point weights across two seeded runs. |

## 3. Architecture & codebase integration

Mirror the existing pipeline: **player code runs in a Bun child → emits `FOUNDRY` / `VERIFY` frames → server replays via `applyFoundryCall` → UI renders telemetry + Manim lessons.**

```mermaid
flowchart LR
  subgraph Child["Bun child (isolated temp dir)"]
    P["src/optic.ts … src/classify.ts"] --> SDK["foundry-sdk.ts: vision.*, gpu.stencil, cpu.scan"]
    SDK --> Scenes["vision-scenes.ts (seeded frame generator)"]
    SDK -->|"FOUNDRY frames (metadata only)"| Out[stdout]
    Harness["VERIFY harness (hidden seeds)"] --> P
  end
  Out --> Replay["server/runner.ts replayProtocol"]
  Replay --> Core["foundry-core.ts applyFoundryCall"]
  Core --> Tel["RunTelemetry + VisionTrace"]
  Tel --> UI["vision-panel.tsx + Optic Array beacon"]
  Manim["lessons/vision.py & why_vision.py"] -->|"mp4 + png"| Deck["LessonDeck & Vision Briefing"]
```

### 3.1 Core engine ([src/foundry-core.ts](../src/foundry-core.ts))

- New constants:
  - `CPU_PIXELS_PER_CYCLE = 8`
  - `MAX_GPU_STENCIL_ITEMS = 256` (keeps `MAX_GPU_ITEMS = 64` untouched for `gpu.map`)
  - `VISION_PROTOCOL = 6` (`HardwareTarget = 'database' | 'gpu' | 'vision'`)
- New `applyFoundryCall` cases (pure, no I/O):
  - `requestPort({ target: "vision", protocol: 6, voltage: 12 })` — gated by `state.gpu && state.realtime` (in dev mode, the dev preset satisfies these legitimately). Sets `state.visionBus = true`, charges 1 cycle.
  - `provision("vision")` — gated by `state.visionBus`, sets `state.vision = true`, charges 1 cycle.
  - `visionCapture` — gated by `state.vision`, charges 1 cycle, records frame seed/dimensions only (never raw pixel arrays over the `FOUNDRY` frame channel).
  - `cpuScan` — charges `Math.ceil(pixels / CPU_PIXELS_PER_CYCLE)` cycles (`8×8` = 8 cycles; two passes = 16 cycles → intentional overflow on 12-cycle budget).
  - `gpuStencil` — takes `(width, height, radius)`: flat `GPU_DISPATCH_CYCLES` (2 cycles) + 1 halo-transfer cycle, `waves = ceil((w * h) / GPU_LANES)`, enforces `w * h <= MAX_GPU_STENCIL_ITEMS`.
- State shape & migration:
  - `FoundryState` gains `visionBus: boolean`, `vision: boolean`, `framesProcessed: number`.
  - `validFoundry` currently hard-codes **`Object.keys(state).length === 14`** — update to `17` and validate the new fields.
  - Bump `storageKey` in [src/main.tsx](../src/main.tsx) from `foundry_protocol.project.v4` to `v5`, and add a `migrateV4ToV5()` path inside `normalizeProject` (and [server/index.ts](../server/index.ts) `readDiskWorkspace`) that defaults `{ visionBus: false, vision: false, framesProcessed: 0 }`. Without this, every existing save is wiped.

### 3.2 SDK ([src/foundry-sdk.ts](../src/foundry-sdk.ts)) & `system.ts` stub

```ts
export interface Frame {
  readonly width: number;
  readonly height: number;
  readonly pixels: readonly number[]; // 0..255, row-major: index = y * width + x
}

export type Window3x3 = readonly [
  nw: number, n: number, ne: number,
  w:  number, c: number, e:  number,
  sw: number, s: number, se: number,
];

export const vision = {
  capture(seed?: number): Frame,
};

export const gpu = {
  map(values: readonly number[], kernel: (sample: number) => number): number[], // existing
  stencil(frame: Frame, kernel: (window: Window3x3) => number): Frame,          // new
};

export const cpu = {
  compute<T>(fn: () => T): T,                                                   // existing
  scan(frame: Frame, fn: (px: number, x: number, y: number) => void): void,     // new
};
```

- `gpu.stencil` applies edge replication inside the SDK and reuses the `inGpuKernel` guard + repeatability probe so purity violations fail identically to Mission 09.
- Extend `systemModuleStub()` in [server/runner.ts](../server/runner.ts) to export `vision`, `type Frame`, and `type Window3x3` (otherwise `import { vision } from "./system.ts"` fails).

### 3.3 Deterministic scenes (`src/vision-scenes.ts`, new)

- Seeded `mulberry32` PRNG + pure builders: `gradient`, `noise(seed, sigma)`, `edges(seed)`, `blobs(seed, n)`, `contacts(seed, label)`.
- Returns both `frame` and **ground truth** (expected edge map, blob boxes, class label) so hidden-seed verification checks truth instead of hard-coded golden outputs.
- Frames are generated inside the child from the seed — never serialized through `FOUNDRY` frames (avoids hitting `MAX_FOUNDRY_CALLS = 128` and `OUTPUT_LIMIT = 24 KiB`).
- Visible seeds (shown in UI/panel/terminal) are disjoint from hidden verification seeds.

### 3.4 Runner & Docker parity ([server/runner.ts](../server/runner.ts))

- Add `visionScenes: Bun.file(new URL('../src/vision-scenes.ts', import.meta.url))` to `foundrySources`.
- Write `.foundry/vision-scenes.ts` in **both** `stageLocalWorkspace()` and `DOCKER_STAGE_AND_RUN` (plus the Docker payload JSON).
- Add `buildVerifyScript` modes `vision-<missionId>` executing player modules against hidden seeds and emitting `VERIFY` frames.
- Extend `replayProtocol` to handle `visionCapture`, `cpuScan`, `gpuStencil` and populate `RunTelemetry.vision?: VisionTrace`:

```ts
export interface VisionTrace {
  frames: { seed: number; width: number; height: number; ok: boolean }[];
  cpuPixelCycles: number;
  gpuStencilWaves: number;
  histogram?: number[];
  detections?: { x: number; y: number; w: number; h: number; label?: string }[];
  confusion?: number[][];
  queue?: { capacity: number; dropped: number; p95LatencyMs: number };
}
```

- `allowedCommand` and `isProjectPath` (`^src/[a-z][a-z0-9-]{0,30}\.ts$`) already allow all `src/*.ts` mission files; no sandbox loosening required.

### 3.5 Live stream (V6) & classifier (V7)

- **V6:** Add `{ id: string; kind: 'frame'; seed: number }` to `Workload` / `generateLiveWave` and evaluate bounded FIFO capacity, drop policy (`drop-oldest` vs `drop-newest`), and p95 latency server-side during `/api/tick` — never trusting player-reported counters.
- **V7:** Three contact classes (`debris`, `drone`, `intruder`) with deliberate overlap. Required exports: `extractFeatures(blob): number[]`, `train(samples): Model`, `predict(model, features): ContactLabel`. Verification runs `train` twice under a fixed seed to catch `Math.random()` / `Date.now()` and checks held-out accuracy `≥ 90 %`. Persisted weights use quantized fixed-point integers in `db.set` (within the 32-record `±1_000_000` limit).

## 4. Dev-mode direct playability & testability

Right now [desktop/main.cjs](../desktop/main.cjs) computes `isDev = process.env.FOUNDRY_DEV === '1' || !app.isPackaged`, but does **not** forward `FOUNDRY_DEV=1` to the Bun child when unpackaged, [desktop/preload.cjs](../desktop/preload.cjs) does **not** expose `isDev`, and [server/index.ts](../server/index.ts) `/api/health` does **not** report `dev`. Wire this cleanly with zero production bypass:

1. **Single authoritative dev flag (never from URL query params):**
   - [desktop/main.cjs](../desktop/main.cjs): pass `FOUNDRY_DEV: isDev ? '1' : '0'` into `startLocalServer()` env.
   - [desktop/preload.cjs](../desktop/preload.cjs): expose `isDev` on `window.foundryDesktop` (read from an explicit arg or IPC/env passed cleanly without enabling `nodeIntegration`).
   - [server/index.ts](../server/index.ts): read `const isDev = process.env.FOUNDRY_DEV === '1';` and return `{ ok: true, desktop, persistedOnDisk, dev: isDev }` from `GET /api/health`.
   - [package.json](../package.json): update `"dev"` to `"FOUNDRY_DEV=1 bun --watch server/index.ts"` so browser dev matches `bun run desktop:dev`. Packaged builds and plain `bun start` stay strictly locked (`dev: false`).
2. **Renderer gating ([src/main.tsx](../src/main.tsx)):**
   - Initialize `devMode` from `Boolean(window.foundryDesktop?.isDev)` and confirm with `GET /api/health` on mount.
   - When `devMode` is `true`, `normalizeProject` skips sequential clamping of `project.index` to `completed.length` (still enforces `validProject` and `validFoundry`).
   - Mission list rows become clickable jump targets in dev mode; `mission <n>` and `mission v1..v7` ignore lock gating in dev mode.
3. **Dev-only presets & commands (never bypass server verification):**
   - Terminal commands (hidden/rejected with standard error when `!devMode`):
     - `dev vision [v1..v7]` — jumps to the target Vision mission and loads a real, `validFoundry`-compliant preset:
       - `v1`: all Stage 1 flags `true` (`cpuCores: 4`, `gpu: true`, `realtime: true`), `visionBus: false`, `vision: false` (so you can actually test the handshake).
       - `v2–v7`: same plus `visionBus: true`, `vision: true` (so you can jump straight to pixels, stencils, blobs, stream, or classifier).
     - `dev state reset` — clears workspace back to Mission 01 boot state for clean regression checks.
     - `dev intro` — replays the `1280×720` Vision Manim briefing overlay on demand.
   - *Superseded: the dev controls now sit in the mission panel (`I`), and its mission log jumps to any mission.* Compact header **`DEV` strip** (rendered only when `devMode` is `true`): quick pills `V1 · V2 · V3 · V4 · V5 · V6 · V7`, `Briefing`, `Panel`, and `Reset` — plus a dev toggle to test the `Vision` panel against sample visible-seed traces immediately.
   - Because presets only set valid `FoundryState` fields, [server/api.ts](../server/api.ts) (`createRunHandler` / `createTickHandler`) needs **zero** security relaxation.

## 5. Manim design & in-game presentation

Follow the exact visual language, tooling, and audio pipeline already established by [lessons/foundations.py](../lessons/foundations.py), [lessons/why_typescript.py](../lessons/why_typescript.py), [lessons/colors.json](../lessons/colors.json), [lessons/scripts.json](../lessons/scripts.json), [lessons/voiceovers.py](../lessons/voiceovers.py), and [lessons/render.sh](../lessons/render.sh).

### 5.1 Shared visual tokens

Canvas & UI chrome match existing scenes verbatim: background `#141522`, panel `#242234`, dark panel `#1a1929`, border `#66597D`, primary text `#EEEAF6`, muted `#ACA7BE`, `sans-serif` titles + `monospace` code/equations.

Add one optional token (`"anomaly": "#ff8b94"`, matching `CORAL` already used in `why_typescript.py`) to [lessons/colors.json](../lessons/colors.json) so both Python Manim scenes and TS (`src/vocabulary.ts`, `vision-panel.tsx`) stay synchronized:

| Token | Hex | Vision semantic role |
| --- | --- | --- |
| `input` | `#f7ac76` | Raw pixel intensities, incoming frame, source `3×3` patch |
| `function` | `#e1adf6` | Convolution kernel weights, Optic Array pipeline, decision rule |
| `argument` | `#f5d274` | Border halo policy, threshold cutoff, seed & scanning cursor |
| `output` / `parallel` | `#94e8c2` | Output feature map, GPU SIMD wave, bounding box, held-out pass |
| `type` | `#9acbff` | `Frame` / `Window3x3` contracts, `y * width + x`, feature vectors |
| `serial` | `#edac77` | CPU `8 px/cycle` scan loop, sequential flood-fill, queued frames |
| `anomaly` | `#ff8b94` | Cycle overflow bar, Sobel strong edge spike, dropped frame, `intruder` |

### 5.2 Film & clip slate

Match existing resolutions exactly: **`1280×720 @ 30fps`** for the briefing film (like `why-typescript.mp4` in [src/start-menu.tsx](../src/start-menu.tsx)) and **`960×384 @ 30fps`** for inline `LessonDeck` clips (matches `<video width={960} height={384}>` in [src/lesson-deck.tsx](../src/lesson-deck.tsx)).

| Asset (`src/media/`) | File & Scene class | Resolution · Target len | Used in | Storyboard & motion choreography |
| --- | --- | --- | --- | --- |
| `vision-intro.mp4/.png` | `lessons/why_vision.py` · `VisionIntro` | `1280×720` · ~38 s | Unlock briefing modal (after M10) & `dev intro` / `vision intro` | 4-beat briefing matching `WhyTypeScript` header chrome (`FOUNDRY_PROTOCOL · OPTIC ARRAY`): **(1) `pixels`** camera grid zooms into integers `0..255` with `Frame` contract tags; **(2) `bottleneck`** CPU `8 px/cyc` stalls while GPU SIMD sweeps in lockstep; **(3) `neighborhoods`** sliding `3×3` Sobel kernel lights up an edge silhouette; **(4) `pipeline`** full loop: Optic Array → GPU kernel → Blobs → Stream Queue → Classifier feeding the RTS sector map. |
| `vision-row-major.mp4/.png` | `lessons/vision.py` · `VisionRowMajor` | `960×384` · ~11 s | **V1** `LessonDeck` | `8×8` grayscale tile grid slides right and unrolls row-by-row into a flat 1D `pixels[0..63]` strip; highlights `(x=5, y=3)` → `3 * 8 + 5 = 29` in `type` blue + `input` orange. |
| `vision-scan-vs-gpu.mp4/.png` | `lessons/vision.py` · `VisionScanVsGpu` | `960×384` · ~12 s | **V2–V3** `LessonDeck` | Echoes `ParallelLanes` grammar. Top row **`SERIAL CPU SCAN`** sweeps `8 px/cycle` blocks toward a `12 cyc` wall (pass 1 fills `8/12`; pass 2 slams red **`OVERFLOW`**). Bottom row **`GPU SIMD`** ticks a flat `2 cyc` PCIe transfer marker, then lights 4-lane waves across in `parallel` mint. |
| `vision-stencil-sobel.mp4/.png` | `lessons/vision.py` · `VisionStencilSobel` | `960×384` · ~14 s | **V4** `LessonDeck` | Synthetic vertical edge frame with a dashed amber **edge-replicated halo** border; a `3×3` `Window3x3` lens slides across showing elementwise multiply-sum with `Gx` weights (`-1,0,1 / -2,0,2 / -1,0,1`), lighting up the output gradient column in mint/coral while flat regions output `0`. |
| `vision-blob-flood.mp4/.png` | `lessons/vision.py` · `VisionBlobFlood` | `960×384` · ~12 s | **V5** `LessonDeck` (Phase 4) | Step-by-step BFS flood-fill expands inside two noisy shapes (`step k` waits on `k-1`), pops a crisp bounding box `(x, y, w, h)` in mint, while a crossed-out right card flags `gpu.map` as `UNSUITABLE · sequential`. |
| `vision-stream-queue.mp4/.png` | `lessons/vision.py` · `VisionStreamQueue` | `960×384` · ~11 s | **V6** `LessonDeck` (Phase 4) | `10 fps` frame tokens enter a 4-slot FIFO buffer; top lane `drop-oldest` sheds stale frames to keep latency low (mint), bottom lane `drop-newest` preserves old frames while incoming events bounce red. |
| `vision-feature-plane.mp4/.png` | `lessons/vision.py` · `VisionFeaturePlane` | `960×384` · ~13 s | **V7** `LessonDeck` (Phase 5) | Plots `debris`, `drone`, and `intruder` contacts on `(area, edgeDensity)` axes, draws centroid markers + decision boundaries, fades in **hidden test dots** turning mint on match (1 coral edge case) to visually ground `≥ 90 %` held-out accuracy. |

**Render gating:** Phase 2 renders only the 4 Vision I assets (`vision-intro`, `vision-row-major`, `vision-scan-vs-gpu`, `vision-stencil-sobel`); Phases 4–5 add the remaining 3.

### 5.3 Rendering & voiceover pipeline

- Extend [lessons/render.sh](../lessons/render.sh) to accept an optional target arg (`all | stage1 | vision | vision-1 | vision-2`) so iterating on vision Manim scenes never re-renders Stage 1 clips.
- Keep using local `../manim` via `uvx --python 3.12 --with av --from "$manim_checkout" manimgl ... -w -a -r <res> --fps 30 -c '#141522'`. (`../manim`, `uvx`, `ffmpeg`, and `python3` are already installed in this workspace.)
- Append narration scripts to [lessons/scripts.json](../lessons/scripts.json) using the existing voice config (`onwK4e9ZLuTAKqWW03F9`, *Daniel — Steady Broadcaster*, `eleven_multilingual_v2`):
  - `videos`: beat-by-beat text matching `beat_slot()` / `scene_edge()` keys in `vision.py` and `why_vision.py`.
  - `slides`: short slide voiceovers for every non-video slide across V1–V7.
- **Silent-first compatibility:** `ELEVENLABS_API_KEY` is currently unset in this environment. `render.sh` already skips audio cleanly (`-an`) when `.m4a` files are absent, and `beat_slot()` / `scene_edge()` fall back to tuned default durations, so all Manim MP4s + posters can be rendered and verified immediately, and narration tracks muxed in later with `REGENERATE_VOICEOVERS=1 ./lessons/render.sh vision`.

### 5.4 In-game presentation & Optic Array 3D site

> **Superseded for placement:** the Optic Array is now a blueprint players place on the grid (see [rts.md](rts.md)). The fixed map site and `/api/tick` described in this document no longer exist.

- **3D map site (mathematically verified):** place `camera` at **`site(4, 0, 0.9)`** in [src/factory-map.ts](../src/factory-map.ts) (replaces the earlier `site(6, 7, 0.9)` draft, which fell outside the `startView` frustum at `y=[87.9, 137.2]`).
  - Verified inside `startView` across all 7 [factory-world.test.ts](../src/factory-world.test.ts) viewports: `x ∈ [66.3, 77.9]`, `y ∈ [55.9, 75.6]`.
  - Mirrors `database` vertically at `1150×560` (`database (71.1, 31.4)` vs `camera (71.1, 73.0)`), stays >10% clear of the `bus` marker `(60.5, 62.0)`, and has zero overlap with the CPU die, Bus ring (`2.59` world units clear), RAM corner banks, GPU Bus, GPU, or any trunk route.
  - Add `'camera'` to `localSites` and to the raised deck pad loop (`['database', 'gpu', 'camera']`) in `tileKind()`.
- **3D mesh ([src/factory-world.ts](../src/factory-world.ts)):** an **Optic Array** bay (`1.9 × 1.9` pad) with lens housing, cyan/mint (`#9acbff` / `#94e8c2`) status ring, rotating sweeping scan-beam cone, and conduit from the east System Bus transceiver; dimmed until `state.vision`. Add `cameraUnit` to `facilities` + ignition flash on unlock / `framesProcessed` increment.
- **Vision Briefing modal:** reuse the `.briefing-player-shell` layout from [src/start-menu.tsx](../src/start-menu.tsx) to play `vision-intro.mp4` (`1280×720`) with transcript + poster fallback when Mission 10 finishes or via `vision intro` / `dev intro`.
- **Vision Panel (`src/vision-panel.tsx`, new):** docked toggleable panel opened from the HUD (next to the RTS bar in [src/factory.tsx](../src/factory.tsx)) or `vision panel`. Tabs: `Raw · Processed · Overlay` rendered on `<canvas>` with `image-rendering: pixelated` and integer scaling, plus histogram, Sobel edge view, bounding boxes (V5), queue depth meter (V6), confusion matrix (V7), and a **"Watch Manim explainer"** button jumping straight to the active mission's `LessonDeck` clip. Consumes only `RunTelemetry.vision` (or visible-seed preview in dev mode).
- **Terminal & vocabulary:** add `vision status`, `vision frame [seed]` (ASCII grayscale preview), `vision panel`, `vision intro`; add terms in [src/vocabulary.ts](../src/vocabulary.ts): `pixel`, `frame`, `row-major`, `kernel`, `convolution`, `stencil`, `halo`, `threshold`, `histogram`, `connected-component`, `feature`, `centroid`, `overfitting`, `confusion-matrix`.

## 6. Delivery phases

| Phase | Deliverable | Exit criteria |
| --- | --- | --- |
| **0 — Contracts & dev flag** | `Frame`, `Window3x3`, `VisionTrace`, `vision-scenes.ts`, `v4 → v5` migration, `FOUNDRY_DEV` propagation (`/api/health`, `main.cjs`, `preload.cjs`, `package.json`) | `bun test` green; v4 saves migrate; dev flag off in plain `bun start` and on in `desktop:dev` / `dev`; scene determinism test passes. |
| **1 — Engine & staging** | `visionBus`/`vision`/`framesProcessed`, `visionCapture`/`cpuScan`/`gpuStencil`, `system.ts` stub, `replayProtocol`, Docker + local staging parity | Unit tests for `8 px/cyc` overflow, gating errors, purity violation, and `DOCKER_STAGE_AND_RUN` parity. |
| **2 — Vision I (V1–V4) + Manim** | Missions V1–V4, starters, hints, verify modes, `lessons/vision.py` (3 clips), `lessons/why_vision.py` (intro), `scripts.json`, `render.sh` target, `camera` site `site(4,0,0.9)` & Optic Array mesh, dev jump bar + `dev vision` | Reference solutions pass; hard-coded/impure/double-pass fail; 4 MP4+PNG assets render & play in `LessonDeck`/briefing; `factory-world.test.ts` & `bun run check` pass. |
| **3 — Vision Panel** | `vision-panel.tsx`, HUD toggle, terminal ASCII commands, vocabulary entries, "Watch Manim explainer" link | Manual pass in `bun run desktop:dev` jumping straight to V1–V4 via `DEV` bar; canvas mapping unit test. |
| **4 — Vision II (V5–V6) + Manim** | Blob detection, `frame` live tick workload, FIFO queue/latency accounting, `VisionBlobFlood` + `VisionStreamQueue` clips | Deterministic stream gate across 3 runs; prod-locked until Stage 4, directly playable in dev mode. |
| **5 — Vision III (V7) + Manim** | Classifier mission, fixed-point `db.set` weights, confusion matrix UI, `VisionFeaturePlane` clip | Identical weights across runs; `≥ 90 %` held-out accuracy; `Math.random()` rejected. |
| **6 — Voiceovers & Polyglot** | ElevenLabs synthesis (`REGENERATE_VOICEOVERS=1 ./lessons/render.sh vision`) when API key is available; Stage 7 Python track over JSON frames | Narration synced to `timings.json`; identical gate outcomes across TS & Python. |

Phases **0–3** form the first complete shippable slice.

## 7. Testing strategy

- **Core unit tests:** happy path, gating error, `cpu.scan` double-pass overflow, `gpu.stencil` halo cost + `MAX_GPU_STENCIL_ITEMS` bound, `gpu.stencil` purity violation.
- **Runner tests ([server/runner.test.ts](../server/runner.test.ts)):** reference solutions pass V1–V7; hard-coded outputs fail hidden seeds; `Math.random()`/`Date.now()` fail classifier determinism; `gpu.*` in V5 trips suitability; Docker parity test (`TEST_DOCKER=1`).
- **Property tests:** Sobel on constant frame is zero; threshold is idempotent; histogram sums to `w * h`; blob areas sum to foreground pixel count.
- **Persistence & dev-mode tests:** v4 save migrates to v5 cleanly; malformed v5 rejected by `validFoundry`; `normalizeProject` clamps when `devMode=false` and allows direct Vision jumps when `devMode=true`; `/api/health` returns `dev: false` unless `FOUNDRY_DEV=1`.
- **Map & camera test ([src/factory-world.test.ts](../src/factory-world.test.ts)):** `camera` (`site(4,0,0.9)`) stays inside `startView` across all 7 viewport sizes and inside sector overview.
- **Manim smoke verification:** run `./lessons/render.sh vision-1` and inspect rendered `.png` posters with `read_file` to verify layout, contrast, no text clipping, and `960×384` / `1280×720` dimensions before wiring into `src/media/`.
