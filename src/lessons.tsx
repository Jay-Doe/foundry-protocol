import type { ReactNode } from 'react';
import type { MissionId } from './missions';
import { Term, Token } from './lesson-terms';
import functionClip from './media/function-mapping.mp4' with { type: 'file' };
import functionPoster from './media/function-mapping.png' with { type: 'file' };
import functionPartsClip from './media/function-parts.mp4' with { type: 'file' };
import functionPartsPoster from './media/function-parts.png' with { type: 'file' };
import parallelClip from './media/parallel-lanes.mp4' with { type: 'file' };
import parallelPoster from './media/parallel-lanes.png' with { type: 'file' };
import rowMajorClip from './media/vision-row-major.mp4' with { type: 'file' };
import rowMajorPoster from './media/vision-row-major.png' with { type: 'file' };
import scanVsGpuClip from './media/vision-scan-vs-gpu.mp4' with { type: 'file' };
import scanVsGpuPoster from './media/vision-scan-vs-gpu.png' with { type: 'file' };
import stencilSobelClip from './media/vision-stencil-sobel.mp4' with { type: 'file' };
import stencilSobelPoster from './media/vision-stencil-sobel.png' with { type: 'file' };
import blobFloodClip from './media/vision-blob-flood.mp4' with { type: 'file' };
import blobFloodPoster from './media/vision-blob-flood.png' with { type: 'file' };
import streamQueueClip from './media/vision-stream-queue.mp4' with { type: 'file' };
import streamQueuePoster from './media/vision-stream-queue.png' with { type: 'file' };
import featurePlaneClip from './media/vision-feature-plane.mp4' with { type: 'file' };
import featurePlanePoster from './media/vision-feature-plane.png' with { type: 'file' };

export type LessonSlide = {
  title: string;
  copy: ReactNode;
  narration?: string;
} & ({ example: ReactNode; animation?: never } | {
  example?: ReactNode;
  animation: { clip: string; poster: string; description: string };
});

export type Lesson = {
  title: string;
  slides: readonly [LessonSlide, ...LessonSlide[]];
};

export const lessons: Record<MissionId, Lesson> = {
  'cpu-boot': {
    title: 'Bare Silicon: Core 0 at the Center',
    slides: [
      {
        title: 'One active core out of four',
        copy: <>At the center of Node 0 sits a 4-core <Term id="cpu">CPU</Term> die—but at boot, only <Term id="core">Core 0</Term> is powered on, giving you just <strong>3 clock cycles</strong>. The encircling <Term id="bus">System Bus</Term>, <Term id="ram">RAM ring</Term>, <Term id="database">Database</Term>, and <Term id="gpu">GPU</Term> are all dark.</>,
        example: <dl className="lesson-devices">
          <div><dt>CPU Center Die</dt><dd>1/4 cores online (Core 0 · 3 cycles)</dd></div>
          <div><dt>Ring 1 · System Bus</dt><dd>Offline · Encircles the 4-core CPU</dd></div>
          <div><dt>Ring 2 · RAM Banks</dt><dd>Offline · Encircles CPU & Bus (reached via Bus)</dd></div>
        </dl>,
      },
      {
        title: 'Raw ALU instructions burn cycles—and vanish',
        copy: <>Inside Core 0, the <Term id="alu">ALU</Term> evaluates arithmetic one <Term id="cycle">CPU cycle</Term> per operation. With no Bus or RAM yet, intermediate results disappear immediately. We <Term id="export">export</Term> the computed value directly for hardware verification.</>,
        example: <pre><code>{'// Core 0 ALU expression (2 ops = 2/3 cycles)\nexport default (14 * 3) + 6; // evaluates to 48'}</code></pre>,
      },
    ],
  },

  'cpu-cores': {
    title: 'Waking All 4 Center CPU Cores',
    slides: [
      {
        title: 'Why one core is not enough',
        copy: <>Core 0 alone gives you only <code>3</code> <Term id="cycle">CPU cycles</Term>—not even enough to configure a bus, write to RAM, and run real programs. Three sibling <Term id="core">cores</Term> sit right beside Core 0 on the same silicon die, ready to wake.</>,
        example: <dl className="lesson-values">
          <div><dt>1 core online</dt><dd>3 cycles</dd></div>
          <div><dt>Wake Cores 1–3</dt><dd>3 calls</dd></div>
          <div><dt>4 cores online</dt><dd>12 cycles</dd></div>
        </dl>,
      },
      {
        title: 'Expand your compute capacity to 12 cycles',
        copy: <>Calling <code>wakeCore(1)</code>, <code>wakeCore(2)</code>, and <code>wakeCore(3)</code> spends Core 0’s exact 3 cycles to power up the entire quad-core center die—expanding Node 0’s budget to <strong>12 CPU cycles</strong> so you have real headroom to drive the System Bus and memory.</>,
        example: <pre><code>{'import { wakeCore } from "./system.ts";\n\nwakeCore(1);\nwakeCore(2);\nexport default wakeCore(3); // returns 4 active cores'}</code></pre>,
      },
    ],
  },

  'bus-unlock': {
    title: 'The System Bus Ring & TypeScript Contracts',
    slides: [
      {
        title: 'Encircling the CPU: Address, Data & Control',
        copy: <>Even with 4 cores online, your CPU is trapped on-die until you unlock the <Term id="bus">System Bus</Term> encircling it. Every real bus carries three channels: <strong>Address</strong> (where), <strong>Data</strong> (bits), and <strong>Control</strong> (<code>READ</code> / <code>WRITE</code>)—and every hop across the bus costs cycles.</>,
        example: <dl className="lesson-devices">
          <div><dt>Address Bus (16-bit)</dt><dd>Selects which slot in the encircling RAM ring to touch</dd></div>
          <div><dt>Data Bus (64-bit)</dt><dd>Carries 64-bit payloads—matching TypeScript numbers</dd></div>
          <div><dt>Control Bus (rw)</dt><dd>Signals READ or WRITE and enforces transfer timing</dd></div>
        </dl>,
      },
      {
        title: 'How the Bus shapes your TypeScript progress',
        copy: <>Wires only carry raw voltage bits. In <Term id="typescript">TypeScript</Term>, static <Term id="type">types</Term> and <Term id="bus-frame">bus frames</Term> define the exact bit-contract so neither side misreads a payload. Unlocking this ring is what lets TypeScript variables reach <Term id="ram">RAM</Term>, stack frames grow, and external APIs reach Databases, GPUs, and peer network nodes.</>,
        example: <pre><code>{'configureBus({ addressBits: 16, dataBits: 64, control: "rw" });\nbusTransfer({ address: 0, op: "WRITE", data: 48 }); // 1 cycle\nexport default busTransfer({ address: 0, op: "READ" }); // returns 48'}</code></pre>,
      },
    ],
  },

  'ram-unlock': {
    title: 'Encircling RAM & Variables',
    slides: [
      {
        title: 'Variables write typed slots across the Bus into RAM',
        copy: <>Now that the <Term id="bus">System Bus</Term> ring is live, your CPU can reach the 4 <Term id="ram">RAM</Term> banks encircling it. Declaring a <Term id="variable">variable</Term> with <Term id="const">const</Term> or <Term id="let">let</Term> reserves a typed 64-bit slot in RAM so the CPU can read values back instead of recomputing them.</>,
        example: <pre><code>{'// Compute 12 * 4 once, write over the Bus to RAM, read back twice:\nexport const baseSignal: '}<Token id="number">number</Token>{' = 12 * 4;\nexport const doubledSignal: '}<Token id="number">number</Token>{' = baseSignal * 2;\nexport const offsetSignal: '}<Token id="number">number</Token>{' = baseSignal + 10;'}</code></pre>,
      },
      {
        title: 'Fast, local—and volatile on exit',
        copy: <>Every variable lives in your node’s encircling RAM ring while the process runs. The catch is <Term id="volatile">volatility</Term>: the instant Bun exits, the entire RAM ring flushes back to zero.</>,
        example: <dl className="lesson-values">
          <div><dt>0x00 baseSignal</dt><dd>48</dd></div>
          <div><dt>0x01 doubledSignal</dt><dd>96</dd></div>
          <div><dt>On process exit</dt><dd>FLUSHED</dd></div>
        </dl>,
      },
    ],
  },

  functions: {
    title: 'Functions & the Call Stack',
    slides: [
      {
        title: 'One output for each input',
        copy: <>A mathematical <Term id="function">function</Term> assigns exactly one <Term id="output">output</Term> to each allowed <Term id="input">input</Term>. In <code><Token id="function">f</Token>(<Token id="input">x</Token>) = <Token id="function">2</Token><Token id="input">x</Token></code>, the rule is deterministic and reusable.</>,
        animation: {
          clip: functionClip, poster: functionPoster,
          description: 'The same rule doubles both inputs. Four becomes eight and seven becomes fourteen.',
        },
      },
      {
        title: 'Parameters, types, and return',
        copy: <>The <Term id="parameter">parameter</Term> names the input, <Term id="type">types</Term> describe the <Term id="domain">domain and codomain</Term>, and <Term id="return">return</Term> sends the output back across the <Term id="bus">System Bus</Term> to the caller.</>,
        animation: {
          clip: functionPartsClip, poster: functionPartsPoster,
          description: 'The function triple takes a number and returns input times three.',
        },
        example: <pre><code><Token id="function">export function calibrate</Token>{'('}<Token id="parameter">raw</Token>{': '}<Token id="number">number</Token>{'): '}<Token id="number">number</Token>{' {\n  '}<Token id="return">return</Token>{' '}<Token id="parameter">raw</Token>{' * 2 + 4;\n}'}</code></pre>,
      },
      {
        title: 'The call stack & composition',
        copy: <>Under the hood, every <Term id="call">function call</Term> pushes a frame over the Bus onto the <Term id="call-stack">call stack</Term> in RAM and pops it on <Term id="return">return</Term>. Compose rules cleanly by calling <code>calibrate(raw)</code> inside <code>amplify(raw)</code>.</>,
        example: <pre><code>{'export function amplify(raw: '}<Token id="number">number</Token>{'): '}<Token id="number">number</Token>{' {\n  return '}<Token id="call">calibrate</Token>{'(raw) * 3;\n}'}</code></pre>,
      },
    ],
  },

  contracts: {
    title: 'Boundaries, APIs & Math Contracts',
    slides: [
      {
        title: 'Leaving RAM: external device boundaries',
        copy: <>Your process owns its local <Term id="ram">RAM ring</Term>. Everything outside it—a <Term id="database">Database</Term>, a <Term id="gpu">GPU</Term>, or a scattered peer node—sits behind a <Term id="boundary">boundary</Term>. Crossing outward from the System Bus requires an <Term id="api">API</Term> contract.</>,
        example: <dl className="lesson-devices">
          <div><dt>Inside Node 0 RAM</dt><dd>Direct typed bindings & call stack frames</dd></div>
          <div><dt>Across Storage Bus</dt><dd>Typed API requests validated by a contract</dd></div>
          <div><dt>On violation</dt><dd>Compile-time type error or runtime rejection</dd></div>
        </dl>,
      },
      {
        title: 'Domain + preconditions + codomain',
        copy: <>In mathematics, a <Term id="contract">contract</Term> defines valid inputs (types + invariants) and guaranteed outputs. Validate preconditions with a <Term id="boolean">boolean</Term> guard before opening the Database Storage Bus.</>,
        example: <pre><code>{'export function validateRequest(req: PortRequest): '}<Token id="boolean">boolean</Token>{' {\n  return req.target === "database"\n    && req.protocol === 2\n    && req.voltage >= 1\n    && req.voltage <= 12;\n}'}</code></pre>,
      },
    ],
  },

  database: {
    title: 'State & Persistent Database',
    slides: [
      {
        title: 'Why RAM cannot hold durable state',
        copy: <>Suppose you count node boots in RAM with <code>let ramCount = 0</code>. Because RAM is <Term id="volatile">volatile</Term>, every fresh process restarts at <code>0</code>. Durable <Term id="state">state</Term> must cross the Storage Bus into <Term id="persistence">persistent</Term> storage.</>,
        example: <pre><code>{'// Process 1: ramCount -> 1  (process exits, RAM ring wiped!)\n// Process 2: ramCount -> 1  (state lost!)'}</code></pre>,
      },
      {
        title: 'Crossing the Database API boundary',
        copy: <>The <Term id="database">Database</Term> stores durable values under a <Term id="string">string</Term> <Term id="key">key</Term>. Each read or write crosses the Storage Bus and spends 1 <Term id="cycle">CPU cycle</Term>—the real engineering cost of durability across restarts.</>,
        example: <pre><code>{'import { db } from "./system.ts";\n\nconst prev = db.get("boot-count") ?? 0;\nconst next = prev + 1;\ndb.set("boot-count", next); // survives into Process 2!'}</code></pre>,
      },
    ],
  },

  'cpu-saturation': {
    title: 'Sequential Work & the 12-Cycle Ceiling',
    slides: [
      {
        title: 'Dependent chains belong on the CPU',
        copy: <>In a running ledger, step <code>i</code> needs the balance from step <code>i - 1</code>. Because each step depends on the prior output, <Term id="serial">sequential work</Term> runs step-by-step on your 4-core <Term id="cpu">CPU</Term>.</>,
        example: <pre><code>{'let balance = initial;\nfor (const delta of deltas) {\n  balance = cpu.compute(() => balance + delta); // 1 CPU cycle each\n}'}</code></pre>,
      },
      {
        title: 'Hitting the 4-core cycle ceiling',
        copy: <>Even with all 4 cores unlocked, Node 0 has a hard <Term id="cycle">12-cycle</Term> CPU budget per wave. A 5-delta ledger fits comfortably (<code>6/12</code> cycles), but a 16-sensor burst would take <code>16/12</code> cycles on CPU—<strong>saturating the node</strong>.</>,
        example: <dl className="lesson-values">
          <div><dt>5-step ledger</dt><dd>6 / 12</dd></div>
          <div><dt>16-item CPU loop</dt><dd>OVERLOAD</dd></div>
          <div><dt>Next gate</dt><dd>GPU Bus</dd></div>
        </dl>,
      },
    ],
  },

  'gpu-parallel': {
    title: 'The GPU PCIe Bus & Parallel SIMD Lanes',
    slides: [
      {
        title: 'Wire the GPU Bus first, then 4 SIMD lanes',
        copy: <>A <Term id="gpu">GPU</Term> does not share your CPU’s RAM directly—it sits across a dedicated <Term id="gpu-bus">GPU PCIe Bus</Term> with its own VRAM. Open the GPU Bus contract (<code>protocol: 4</code>), provision the GPU, and execute uniform work across 4 <Term id="lane">SIMD lanes</Term> in lockstep.</>,
        animation: {
          clip: parallelClip, poster: parallelPoster,
          description: 'Four items finish one by one in the serial row and together in the parallel row.',
        },
      },
      {
        title: 'Pure kernels & GPU Bus transfer overhead',
        copy: <>Shipping a <Term id="batch">batch</Term> across the GPU Bus costs a flat <Term id="dispatch-overhead">2 CPU cycles</Term> regardless of batch size (up to 64 items). Because VRAM sits outside the host, a <Term id="kernel">GPU kernel</Term> must be a <Term id="pure-function">pure function</Term>—no Database I/O and no shared mutable state.</>,
        example: <pre><code>{'requestPort({ target: "gpu", protocol: 4, voltage: 12 }); // GPU Bus\nprovision("gpu");\nexport function kernel(sample: number): number {\n  return sample * 2 + 1; // pure VRAM math\n}\nconst out = gpu.map(readings, kernel); // 2 CPU cycles flat!'}</code></pre>,
      },
    ],
  },

  scheduler: {
    title: 'Workload Suitability & Growing the Network RTS',
    slides: [
      {
        title: 'Not everything belongs across the GPU Bus',
        copy: <>Matching each job’s shape to the right hardware is <Term id="suitability">workload suitability</Term>. Sending tiny jobs across the <Term id="gpu-bus">GPU Bus</Term> wastes <Term id="dispatch-overhead">2 dispatch cycles</Term>, and sequential chains or Database I/O violate VRAM purity.</>,
        example: <dl className="lesson-devices">
          <div><dt>small (&lt; 4 items)</dt><dd>CPU · Avoids 2-cycle GPU Bus transfer overhead</dd></div>
          <div><dt>sequential chain</dt><dd>CPU · Step i depends on step i - 1</dd></div>
          <div><dt>io (Database)</dt><dd>CPU + Storage Bus · VRAM cannot touch DB</dd></div>
          <div><dt>parallel-batch (≥ 4)</dt><dd>GPU Bus → GPU · 4 SIMD lanes prevent overload</dd></div>
        </dl>,
      },
      {
        title: 'Live RTS waves & scattered peer nodes ahead',
        copy: <>Once your <Term id="scheduler">workload scheduler</Term> clears the mixed wave within <code>12 CPU cycles</code> and zero wasted GPU dispatches, Node 0 flips into a <strong>continuous real-time RTS loop</strong> and unlocks the <strong>Optic Array (Vision I)</strong> on the east rim. Zoom out on the map to see the scattered identical peer nodes and <Term id="distributed">distributed systems</Term> waiting ahead.</>,
        example: <pre><code>{'case "parallel-batch": {\n  const out = job.values.length >= 4\n    ? gpu.map(job.values, x => x * 2)\n    : job.values.map(v => cpu.compute(() => v * 2));\n  return out.reduce((a, b) => a + b, 0);\n}'}</code></pre>,
      },
    ],
  },

  'vision-optic': {
    title: 'Frames, Pixels & Row-Major Memory',
    slides: [
      {
        title: 'An image is numbers plus a layout contract',
        copy: <>To a computer, a grayscale <Term id="frame">frame</Term> is a flat list of <Term id="pixel">pixel</Term> integers (<code>0..255</code>) paired with <code>width</code> and <code>height</code>. Using <Term id="row-major">row-major indexing</Term>, pixel <code>(x, y)</code> sits at <code>y * width + x</code>.</>,
        animation: {
          clip: rowMajorClip,
          poster: rowMajorPoster,
          description: 'An 8 by 8 grayscale grid unrolls row by row into a 1D array of 64 values, highlighting coordinate (5, 3) at index 29.',
        },
        example: <pre><code>{'requestPort({ target: "vision", protocol: 6, voltage: 12 });\nprovision("vision");\nexport const frame = vision.capture(101);\nconst px = frame.pixels[y * frame.width + x];'}</code></pre>,
      },
      {
        title: 'Handshaking the Optic Array port',
        copy: <>Just like Database and GPU, the Optic Array sits outside RAM across a typed boundary contract (<code>protocol: 6</code>, <code>voltage: 12</code>). Opening it and capturing a frame takes 3 cycles.</>,
        example: <dl className="lesson-values">
          <div><dt>Protocol</dt><dd>6 (12V)</dd></div>
          <div><dt>Grid</dt><dd>8 × 8 u8</dd></div>
          <div><dt>Index</dt><dd>y * w + x</dd></div>
        </dl>,
      },
    ],
  },

  'vision-histogram': {
    title: 'CPU Pixel Scans & Cycle Saturation',
    slides: [
      {
        title: 'Why pixel loops overload the CPU',
        copy: <>Scanning pixels sequentially on the CPU costs <code>1 cycle per 8 pixels</code>. An <code>8×8</code> <Term id="histogram">histogram</Term> and <Term id="threshold">threshold</Term> fit in one fused pass (<code>8/12</code> cycles)—a second pass hits <strong>16/12 OVERFLOW</strong>.</>,
        animation: {
          clip: scanVsGpuClip,
          poster: scanVsGpuPoster,
          description: 'Serial CPU scan fills 8 of 12 cycles on pass one and overflows on pass two, while GPU SIMD pays a flat 2-cycle transfer and runs 4 lanes together.',
        },
      },
      {
        title: 'Fuse histogram + threshold in one pass',
        copy: <>Instead of walking the image twice, compute both the 16 brightness bins and the bright-pixel count inside a single <code>cpu.scan</code> callback.</>,
        example: <pre><code>{'cpu.scan(frame, px => {\n  histogram[Math.min(15, Math.floor(px / 16))]! += 1;\n  if (px >= 128) brightCount += 1;\n});'}</code></pre>,
      },
    ],
  },

  'vision-pixel-kernel': {
    title: 'Point Operations on GPU SIMD Lanes',
    slides: [
      {
        title: 'Every pixel transforms independently',
        copy: <>A <Term id="threshold">threshold</Term> or gamma curve reads one pixel and writes one pixel—no neighbor dependencies, no side effects. That makes it a textbook <Term id="kernel">GPU kernel</Term> across 4 <Term id="lane">SIMD lanes</Term>.</>,
        animation: {
          clip: scanVsGpuClip,
          poster: scanVsGpuPoster,
          description: 'Serial CPU scan overflows on two passes while GPU SIMD dispatches 64 pixels in 16 waves for 2 flat CPU cycles.',
        },
        example: <pre><code>{'export function thresholdKernel(px: number): number {\n  return px >= 128 ? 255 : 0;\n}\nconst binary = gpu.map(frame.pixels, thresholdKernel);'}</code></pre>,
      },
    ],
  },

  'vision-edges': {
    title: '3×3 Stencils, Sobel Edges & Halos',
    slides: [
      {
        title: 'Neighborhoods need a stencil, not map',
        copy: <>Finding edges compares each pixel with its 8 neighbors—a <code>3×3</code> <Term id="convolution">convolution</Term> <Term id="stencil">stencil</Term>. Borders need an edge-replicated <Term id="halo">halo</Term> (<code>+1</code> transfer cycle on the GPU Bus).</>,
        animation: {
          clip: stencilSobelClip,
          poster: stencilSobelPoster,
          description: 'A 3 by 3 Window3x3 lens slides over a vertical edge frame with a dashed amber halo border, multiplying by Sobel Gx weights to light up the edge gradient.',
        },
        example: <pre><code>{'const [nw, n, ne, w, _c, e, sw, s, se] = win;\nconst gx = -nw + ne - 2 * w + 2 * e - sw + se;\nconst gy = -nw - 2 * n - ne + sw + 2 * s + se;\nreturn Math.min(255, Math.round(Math.hypot(gx, gy)));'}</code></pre>,
      },
    ],
  },

  'vision-blobs': {
    title: 'Connected Components on the CPU',
    slides: [
      {
        title: 'Flood-fill is inherently sequential',
        copy: <>Grouping touching bright pixels into <Term id="connected-component">connected components</Term> needs BFS/flood-fill where each cell depends on visited neighbors—so GPU SIMD is <strong>unsuitable</strong>. Compute bounding boxes on the CPU.</>,
        animation: {
          clip: blobFloodClip,
          poster: blobFloodPoster,
          description: 'BFS flood-fill expands step by step inside two noisy shapes and draws mint bounding boxes while marking GPU map as unsuitable for sequential work.',
        },
        example: <pre><code>{'// 4-connected BFS on CPU (no gpu.* calls!)\nfor (const [nx, ny] of [[cx+1,cy],[cx-1,cy],[cx,cy+1],[cx,cy-1]]) {\n  if (!visited[idx] && pixels[idx] >= threshold) queue.push([nx, ny]);\n}'}</code></pre>,
      },
    ],
  },

  'vision-stream': {
    title: 'Frame Streams & Backpressure Queues',
    slides: [
      {
        title: 'Drop-oldest vs drop-newest at 10 fps',
        copy: <>Live cameras push frames faster than workers finish during bursts. A bounded FIFO queue enforces <Term id="backpressure">backpressure</Term>: <code>drop-oldest</code> stays fresh with lower latency, while <code>drop-newest</code> keeps earlier events.</>,
        animation: {
          clip: streamQueueClip,
          poster: streamQueuePoster,
          description: 'Two 4-slot FIFO buffers receive a burst of 10 fps frame tokens, contrasting drop-oldest shedding stale frames against drop-newest bouncing new arrivals.',
        },
        example: <pre><code>{'if (queue.length < capacity) return { queue: [...queue, item], dropped: null };\nreturn policy === "drop-oldest"\n  ? { queue: [...queue.slice(1), item], dropped: queue[0]! }\n  : { queue: [...queue], dropped: item };'}</code></pre>,
      },
    ],
  },

  'vision-classify': {
    title: 'Features, Centroids & Held-Out Accuracy',
    slides: [
      {
        title: 'Measure shapes, generalize beyond training',
        copy: <>Extract numeric <Term id="feature">features</Term> (area, aspect ratio, fill/edge density), average each class into a deterministic <Term id="centroid">centroid</Term>, and test on 30 unseen frames to catch <Term id="overfitting">overfitting</Term> via the <Term id="confusion-matrix">confusion matrix</Term>.</>,
        animation: {
          clip: featurePlaneClip,
          poster: featurePlanePoster,
          description: 'Debris, drone, and intruder contacts plotted in 2D feature space with centroid markers, decision boundaries, and held-out test dots scoring over 90 percent.',
        },
        example: <pre><code>{'// Squared Euclidean distance to each deterministic centroid\nfor (const label of LABELS) {\n  const dist = features.reduce((s, v, i) => s + (v - model.centroids[label][i]!) ** 2, 0);\n}'}</code></pre>,
      },
    ],
  },
};
