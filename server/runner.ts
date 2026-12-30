import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { inspectTypeScript } from '../src/ast-inspect';
import {
  activeCycleBudget,
  applyFoundryCall,
  CPU_CYCLES,
  generateLiveWave,
  GPU_LANES,
  GPU_MIN_SUITABLE_BATCH,
  MAX_CPU_CORES,
  startProgram,
  type BlobBox,
  type ContactLabel,
  type FoundryState,
  type RamSlot,
  type RunTelemetry,
  type VisionTrace,
  type Workload,
  type WorkloadTrace,
} from '../src/foundry-core';
import {
  blobsScene,
  captureScene,
  contactScene,
  edgesScene,
  HIDDEN_SEEDS,
  VISIBLE_SEEDS,
} from '../src/vision-scenes';
import {
  boxesMatch,
  buildConfusionMatrix,
  detectBlobsRef,
  histogram16,
  meanBrightness,
  simulateStream,
  sobelFrame,
  thresholdFrame,
} from './vision-verify';
import {
  isProjectPath,
  SYSTEM_API_PATH,
  type Mission,
  type ProjectFiles,
  type RunResult,
  type TickResult,
} from '../src/missions';

export const IMAGE = 'oven/bun:1.4.5@sha256:3aa040e5445efa09d75bb428a64ba50db13e2b3ac9b6b0c7f145615f62b2ee18';
const OUTPUT_LIMIT = 24 * 1024;
const MAX_FOUNDRY_CALLS = 128;
const TIMEOUT_MS = 6_000;
const docker = Bun.which('docker');

const foundrySources = {
  core: Bun.file(new URL('../src/foundry-core.ts', import.meta.url)),
  sdk: Bun.file(new URL('../src/foundry-sdk.ts', import.meta.url)),
  visionScenes: Bun.file(new URL('../src/vision-scenes.ts', import.meta.url)),
};

export const SCHEDULER_MISSION_WAVE: Workload[] = [
  { id: 'ping-2', kind: 'small', values: [3, 5] },
  { id: 'ledger-3', kind: 'sequential', seed: 10, deltas: [4, -2, 7] },
  { id: 'audit-db', kind: 'io', key: 'audit-total', delta: 1 },
  { id: 'telemetry-16', kind: 'parallel-batch', values: [1, 2, 3, 4, 2, 3, 4, 5, 3, 4, 5, 6, 1, 2, 3, 4] },
  { id: 'mini-batch-2', kind: 'parallel-batch', values: [4, 6] },
];

export function allowedCommand(input: string): string[] | undefined {
  const [tool, subcommand, argument, ...extra] = input.trim().split(/[ \t]+/);
  if (extra.length) return;
  const target = argument?.replace(/^\.\//, '');
  const operand = subcommand?.replace(/^\.\//, '');
  if (tool === 'pwd' && subcommand === undefined) return ['pwd'];
  if (tool === 'ls' && argument === undefined && (operand === undefined || operand === 'src')) {
    return operand ? ['ls', 'src'] : ['ls'];
  }
  if (tool === 'cat' && argument === undefined && operand && isProjectPath(operand)) {
    return ['cat', operand];
  }
  if (tool === 'bun' && subcommand === '--version' && argument === undefined) return ['bun', '--version'];
  if (tool === 'bun' && subcommand === 'run' && target && target.endsWith('.ts') && isProjectPath(target)) {
    return ['bun', 'run', `./${target}`];
  }
}

export class RunnerUnavailable extends Error {}

const terminalText = (output: string) =>
  Bun.stripANSI(output).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/g, '');

function buildVerifyScript(targetFile: string, mode: string, wave?: Workload[]) {
  return `
const emit = (tag: string, payload: unknown) => {
  process.stdout.write("\\x1e" + tag + " " + JSON.stringify(payload) + "\\x1f");
};

const mod = await import(${JSON.stringify(`../${targetFile}`)});
const mode = ${JSON.stringify(mode)};

if (mode === "cpu-boot") {
  emit("VERIFY", { output: mod.default });
} else if (mode === "cpu-cores") {
  emit("VERIFY", { cores: mod.default });
} else if (mode === "bus-unlock") {
  emit("VERIFY", { ack: mod.default ?? null });
} else if (mode === "ram-unlock") {
  emit("VERIFY", {
    baseSignal: mod.baseSignal,
    doubledSignal: mod.doubledSignal,
    offsetSignal: mod.offsetSignal,
  });
} else if (mode === "functions") {
  const inputs = [0, 3, 7, 15];
  const calibrateOk = typeof mod.calibrate === "function";
  const amplifyOk = typeof mod.amplify === "function";
  emit("VERIFY", {
    calibrateOk,
    amplifyOk,
    calibrated: calibrateOk ? inputs.map((x: number) => mod.calibrate(x)) : [],
    amplified: amplifyOk ? inputs.map((x: number) => mod.amplify(x)) : [],
  });
} else if (mode === "contracts") {
  const hasValidator = typeof mod.validateRequest === "function";
  const cases = [
    { target: "database", protocol: 2, voltage: 1 },
    { target: "database", protocol: 2, voltage: 6 },
    { target: "database", protocol: 2, voltage: 12 },
    { target: "database", protocol: 2, voltage: 0 },
    { target: "database", protocol: 2, voltage: 13 },
    { target: "database", protocol: 1, voltage: 6 },
  ];
  emit("VERIFY", {
    hasValidator,
    results: hasValidator ? cases.map(req => Boolean(mod.validateRequest(req))) : [],
    ack: mod.ack ?? null,
  });
} else if (mode === "database") {
  emit("VERIFY", { hasFn: typeof mod.recordBoot === "function" });
} else if (mode === "cpu-saturation") {
  const hasFn = typeof mod.applyLedger === "function";
  const probe = hasFn ? mod.applyLedger(50, [10, -5, 12]) : null;
  emit("VERIFY", { hasFn, probe });
} else if (mode === "gpu-parallel") {
  const hasKernel = typeof mod.kernel === "function";
  const samples = [0, 5, 9];
  emit("VERIFY", {
    hasKernel,
    outputs: hasKernel ? samples.map((s: number) => mod.kernel(s)) : [],
  });
} else if (mode === "scheduler" || mode === "live-tick") {
  const hasFn = typeof mod.executeWorkload === "function";
  if (!hasFn) {
    emit("VERIFY", { hasFn: false });
  } else {
    const wave = ${JSON.stringify(wave ?? [])};
    const outputs: { id: string; output: unknown }[] = [];
    for (const job of wave) {
      emit("JOB_START", job.id);
      const out = mod.executeWorkload(job);
      emit("JOB_END", { id: job.id, output: out });
      outputs.push({ id: job.id, output: out });
    }
    emit("VERIFY", { hasFn: true, outputs });
  }
} else if (mode === "vision-optic") {
  const { captureScene, HIDDEN_SEEDS, VISIBLE_SEEDS } = await import("./vision-scenes.ts");
  const hasFn = typeof mod.meanBrightness === "function";
  const seeds = [VISIBLE_SEEDS.optic, ...HIDDEN_SEEDS.optic];
  emit("VERIFY", {
    hasFn,
    results: hasFn ? seeds.map(seed => ({ seed, output: mod.meanBrightness(captureScene(seed)) })) : [],
  });
} else if (mode === "vision-histogram") {
  const { captureScene, VISIBLE_SEEDS } = await import("./vision-scenes.ts");
  const hasFn = typeof mod.analyzeCpu === "function";
  emit("VERIFY", {
    hasFn,
    visibleSeed: VISIBLE_SEEDS.histogram,
    report: mod.report ?? (hasFn ? mod.analyzeCpu(captureScene(VISIBLE_SEEDS.histogram)) : null),
  });
} else if (mode.startsWith("vision-histogram-probe:")) {
  emit("VERIFY", {
    hasFn: typeof mod.analyzeCpu === "function",
    report: mod.report ?? null,
  });
} else if (mode === "vision-pixel-kernel") {
  const { captureScene, HIDDEN_SEEDS, VISIBLE_SEEDS } = await import("./vision-scenes.ts");
  const hasKernel = typeof mod.thresholdKernel === "function";
  const seeds = [VISIBLE_SEEDS.histogram, ...HIDDEN_SEEDS.histogram];
  emit("VERIFY", {
    hasKernel,
    results: hasKernel ? seeds.map(seed => {
      const f = captureScene(seed);
      return { seed, pixels: f.pixels.map((px: number) => mod.thresholdKernel(px)) };
    }) : [],
  });
} else if (mode === "vision-edges") {
  const { edgesScene, sampleWindow3x3, HIDDEN_SEEDS, VISIBLE_SEEDS } = await import("./vision-scenes.ts");
  const hasKernel = typeof mod.sobelKernel === "function";
  const seeds = [VISIBLE_SEEDS.edges[0], ...HIDDEN_SEEDS.edges];
  emit("VERIFY", {
    hasKernel,
    results: hasKernel ? seeds.map(seed => {
      const { frame } = edgesScene(seed);
      const pixels: number[] = [];
      for (let y = 0; y < frame.height; y++) {
        for (let x = 0; x < frame.width; x++) {
          pixels.push(mod.sobelKernel(sampleWindow3x3(frame, x, y)));
        }
      }
      return { seed, pixels };
    }) : [],
  });
} else if (mode === "vision-blobs") {
  const { blobsScene, HIDDEN_SEEDS, VISIBLE_SEEDS } = await import("./vision-scenes.ts");
  const hasFn = typeof mod.findBlobs === "function";
  const seeds = [VISIBLE_SEEDS.blobs[0], ...HIDDEN_SEEDS.blobs];
  emit("VERIFY", {
    hasFn,
    results: hasFn ? seeds.map(seed => {
      const { frame } = blobsScene(seed);
      return { seed, boxes: mod.findBlobs(frame, 128) };
    }) : [],
  });
} else if (mode === "vision-stream") {
  const { HIDDEN_SEEDS } = await import("./vision-scenes.ts");
  const hasFn = typeof mod.enqueueFrame === "function";
  if (!hasFn) {
    emit("VERIFY", { hasFn: false });
  } else {
    const runSim = (policy: "drop-oldest" | "drop-newest", bursty: boolean) => {
      const capacity = 4;
      let queue: { seed: number; arrivedAt: number }[] = [];
      const processed: number[] = [];
      const latencies: number[] = [];
      let dropped = 0;
      let queueMax = 0;
      let tick = 0;
      let cursor = 0;
      const seeds = HIDDEN_SEEDS.stream;
      while (cursor < seeds.length || queue.length > 0) {
        tick += 100;
        const arrivals = bursty && tick === 200 ? 6 : bursty && tick === 400 ? 5 : 1;
        for (let i = 0; i < arrivals && cursor < seeds.length; i++) {
          const incoming = seeds[cursor++]!;
          const res = mod.enqueueFrame(queue.map(q => q.seed), incoming, capacity, policy);
          if (!res || !Array.isArray(res.queue) || res.queue.length > capacity) {
            return { processed, dropped, queueMax: Math.max(queueMax, res?.queue?.length ?? capacity + 1), p95LatencyMs: 9999, valid: false };
          }
          queue = res.queue.map((s: number) => queue.find(q => q.seed === s) ?? { seed: s, arrivedAt: tick });
          if (res.dropped !== null) dropped += 1;
          queueMax = Math.max(queueMax, queue.length);
        }
        const next = queue.shift();
        if (next) {
          processed.push(next.seed);
          latencies.push(tick - next.arrivedAt);
        }
      }
      latencies.sort((a, b) => a - b);
      const p95 = latencies.length ? latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))]! : 0;
      return { processed, dropped, queueMax, p95LatencyMs: p95, valid: true };
    };
    const oldestDropCheck = mod.enqueueFrame([1, 2, 3, 4], 5, 4, "drop-oldest");
    const newestDropCheck = mod.enqueueFrame([1, 2, 3, 4], 5, 4, "drop-newest");
    emit("VERIFY", {
      hasFn: true,
      oldestDropCheck,
      newestDropCheck,
      nominal: runSim("drop-oldest", false),
      burstOldest: runSim("drop-oldest", true),
      burstNewest: runSim("drop-newest", true),
    });
  }
} else if (mode === "vision-classify") {
  const { contactScene } = await import("./vision-scenes.ts");
  const hasAll = typeof mod.extractFeatures === "function" &&
    typeof mod.train === "function" &&
    typeof mod.predict === "function";
  if (!hasAll) {
    emit("VERIFY", { hasAll: false });
  } else {
    const trainSet = Array.from({ length: 24 }, (_, i) => contactScene(201 + i, (["debris", "drone", "intruder"] as const)[i % 3]));
    const testSet = Array.from({ length: 30 }, (_, i) => contactScene(301 + i, (["debris", "drone", "intruder"] as const)[i % 3]));
    const modelA = mod.train(trainSet);
    const modelB = mod.train(trainSet);
    const deterministic = JSON.stringify(modelA) === JSON.stringify(modelB);
    const pairs = testSet.map(sample => ({
      expected: sample.label,
      predicted: mod.predict(modelA, mod.extractFeatures(sample.frame, sample.blob)),
    }));
    const preview = testSet[0]!;
    emit("VERIFY", {
      hasAll: true,
      deterministic,
      pairs,
      previewSeed: preview.frame.seed,
      previewBlob: { ...preview.blob, label: pairs[0]?.predicted },
    });
  }
}
`;
}

function systemModuleStub() {
  return [
    '// Node 0 Hardware & System Bus API · read-only contract.',
    'export {',
    '  busTransfer,',
    '  configureBus,',
    '  cpu,',
    '  db,',
    '  gpu,',
    '  provision,',
    '  requestPort,',
    '  vision,',
    '  wakeCore,',
    '  type BlobBox,',
    '  type BusAck,',
    '  type BusConfig,',
    '  type BusFrame,',
    '  type BusOp,',
    '  type BusStatus,',
    '  type ContactLabel,',
    '  type ContactSample,',
    '  type Frame,',
    '  type HardwareTarget,',
    '  type PortAck,',
    '  type PortRequest,',
    '  type Window3x3,',
    '  type Workload,',
    '} from "../.foundry/foundry-sdk.ts";',
    '',
  ].join('\n');
}

interface RawExecResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  stopped?: 'time' | 'output';
}

interface ParsedProtocol {
  stdout: string;
  stderr: string;
  frames: { tag: 'FOUNDRY' | 'VERIFY' | 'JOB_START' | 'JOB_END'; payload: string }[];
}

function parseProtocol(raw: RawExecResult): ParsedProtocol {
  const frames: ParsedProtocol['frames'] = [];
  const cleaned = raw.stdout.replace(/\x1e(FOUNDRY|VERIFY|JOB_START|JOB_END) ([^\r\n\x1e\x1f]*)\x1f/g, (_, tag: string, payload: string) => {
    frames.push({ tag: tag as ParsedProtocol['frames'][number]['tag'], payload });
    return '';
  });
  return {
    stdout: terminalText(cleaned),
    stderr: terminalText(raw.stderr),
    frames,
  };
}

async function spawnBounded(cmd: string[], cwd: string, env: Record<string, string>): Promise<RawExecResult> {
  const child = Bun.spawn(cmd, {
    cwd,
    env,
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
  });
  let remaining = OUTPUT_LIMIT;
  let stopped: RawExecResult['stopped'];
  const stop = (reason: RawExecResult['stopped']) => {
    if (stopped) return;
    stopped = reason;
    child.kill('SIGKILL');
  };
  const timer = setTimeout(() => stop('time'), TIMEOUT_MS);
  const read = async (stream: ReadableStream<Uint8Array>) => {
    const decoder = new TextDecoder();
    let output = '';
    for await (const chunk of stream) {
      const length = Math.min(remaining, chunk.byteLength);
      output += decoder.decode(chunk.subarray(0, length), { stream: true });
      remaining -= length;
      if (length < chunk.byteLength) stop('output');
    }
    return output + decoder.decode();
  };
  try {
    const [stdout, stderr, exitCode] = await Promise.all([read(child.stdout), read(child.stderr), child.exited]);
    return { stdout, stderr, exitCode: stopped ? null : exitCode, stopped };
  } finally {
    clearTimeout(timer);
  }
}

async function stageLocalWorkspace(
  files: ProjectFiles,
  foundry: FoundryState,
  verifyScript?: string,
) {
  const [core, sdk, visionScenes] = await Promise.all([
    foundrySources.core.text(),
    foundrySources.sdk.text(),
    foundrySources.visionScenes.text(),
  ]);
  const dir = await mkdtemp(path.join(os.tmpdir(), 'foundry-protocol-'));
  await mkdir(path.join(dir, 'src'), { recursive: true, mode: 0o700 });
  await mkdir(path.join(dir, '.foundry'), { recursive: true, mode: 0o700 });
  for (const [file, contents] of Object.entries(files)) {
    await Bun.write(path.join(dir, file), contents);
  }
  await Bun.write(path.join(dir, '.foundry/foundry-core.ts'), core);
  await Bun.write(path.join(dir, '.foundry/foundry-sdk.ts'), sdk);
  await Bun.write(path.join(dir, '.foundry/vision-scenes.ts'), visionScenes);
  await Bun.write(path.join(dir, '.foundry/state.json'), JSON.stringify(foundry));
  await Bun.write(path.join(dir, SYSTEM_API_PATH), systemModuleStub());
  if (verifyScript) {
    await Bun.write(path.join(dir, '.foundry/verify.ts'), verifyScript);
  }
  return dir;
}

async function execLocal(
  files: ProjectFiles,
  command: string[],
  foundry: FoundryState,
  verifyScript?: string,
  extraEnv?: Record<string, string>,
): Promise<RawExecResult> {
  const dir = await stageLocalWorkspace(files, foundry, verifyScript);
  const bunBin = process.execPath;
  const actualCmd = command[0] === 'bun'
    ? [bunBin, ...(verifyScript ? ['run', '.foundry/verify.ts'] : command.slice(1))]
    : command;
  const env: Record<string, string> = {
    HOME: dir,
    PATH: process.env.PATH ?? '/usr/local/bin:/usr/bin:/bin',
    NO_COLOR: '1',
    FOUNDRY_STATE_PATH: path.join(dir, '.foundry/state.json'),
    ...(extraEnv ?? {}),
  };
  try {
    return await spawnBounded(actualCmd, dir, env);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

const DOCKER_STAGE_AND_RUN = `
  import { mkdir } from "node:fs/promises";
  const { files, command, foundry, core, sdk, visionScenes, apiPath, systemStub, verifyScript } = await Bun.stdin.json();
  await mkdir("src", { mode: 0o700 });
  await mkdir(".foundry", { mode: 0o700 });
  for (const [file, contents] of Object.entries(files)) await Bun.write(file, contents);
  await Bun.write(".foundry/foundry-core.ts", core);
  await Bun.write(".foundry/foundry-sdk.ts", sdk);
  await Bun.write(".foundry/vision-scenes.ts", visionScenes);
  await Bun.write(".foundry/state.json", JSON.stringify(foundry));
  await Bun.write(apiPath, systemStub);
  if (verifyScript) await Bun.write(".foundry/verify.ts", verifyScript);
  const runCmd = verifyScript ? ["bun", "run", ".foundry/verify.ts"] : command;
  const child = Bun.spawn(runCmd, { stdin: "ignore", stdout: "inherit", stderr: "inherit" });
  process.exit(await child.exited);
`;

async function execDocker(
  files: ProjectFiles,
  command: string[],
  foundry: FoundryState,
  verifyScript?: string,
  extraEnv?: Record<string, string>,
): Promise<RawExecResult> {
  if (!docker) throw new RunnerUnavailable('Install Docker to run with FOUNDRY_RUNNER=docker.');
  const [core, sdk, visionScenes] = await Promise.all([
    foundrySources.core.text(),
    foundrySources.sdk.text(),
    foundrySources.visionScenes.text(),
  ]);
  const name = `foundry-protocol-${crypto.randomUUID()}`;
  const dockerExtraEnv = Object.entries(extraEnv ?? {}).map(([k, v]) => `--env=${k}=${v}`);
  const create = Bun.spawn([docker, 'create', '--name', name, '--label', 'app=foundry-protocol',
    '--pull=never', '-i', '--init', '--network=none', '--read-only', '--log-driver=none',
    '--user=65534:65534', '--cap-drop=ALL', '--security-opt=no-new-privileges',
    '--memory=256m', '--memory-swap=256m', '--cpus=0.5', '--pids-limit=64',
    '--ulimit=nofile=128:128', '--ulimit=core=0',
    '--tmpfs=/work:rw,noexec,nosuid,nodev,size=4m,mode=1777',
    '--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=4m,mode=1777',
    '--workdir=/work', '--env=HOME=/work', '--env=NO_COLOR=1', '--env=FOUNDRY_STATE_PATH=/work/.foundry/state.json',
    ...dockerExtraEnv,
    '--entrypoint=/usr/local/bin/bun', IMAGE, '--no-install', '-e', DOCKER_STAGE_AND_RUN,
  ], { stdin: 'ignore', stdout: 'ignore', stderr: 'ignore', signal: AbortSignal.timeout(4_000) });

  try {
    if (await create.exited !== 0) {
      throw new RunnerUnavailable(`Start Docker and pull ${IMAGE} to enable the Docker runner.`);
    }
    const child = Bun.spawn([docker, 'start', '--attach', '--interactive', name], {
      stdin: new Blob([JSON.stringify({
        files, command, foundry, core, sdk, visionScenes,
        apiPath: SYSTEM_API_PATH, systemStub: systemModuleStub(), verifyScript,
      })]),
      stdout: 'pipe', stderr: 'pipe',
    });
    let remaining = OUTPUT_LIMIT;
    let stopped: RawExecResult['stopped'];
    const stop = (reason: RawExecResult['stopped']) => {
      if (stopped) return;
      stopped = reason;
      child.kill('SIGKILL');
    };
    const timer = setTimeout(() => stop('time'), TIMEOUT_MS);
    const read = async (stream: ReadableStream<Uint8Array>) => {
      const decoder = new TextDecoder();
      let output = '';
      for await (const chunk of stream) {
        const length = Math.min(remaining, chunk.byteLength);
        output += decoder.decode(chunk.subarray(0, length), { stream: true });
        remaining -= length;
        if (length < chunk.byteLength) stop('output');
      }
      return output + decoder.decode();
    };
    try {
      const [stdout, stderr, exitCode] = await Promise.all([read(child.stdout), read(child.stderr), child.exited]);
      return { stdout, stderr, exitCode: stopped ? null : exitCode, stopped };
    } finally {
      clearTimeout(timer);
    }
  } finally {
    const cleanup = Bun.spawn([docker, 'rm', '--force', name], {
      stdout: 'ignore', stderr: 'ignore', signal: AbortSignal.timeout(4_000),
    });
    await cleanup.exited;
  }
}

function emptyTelemetry(state: Pick<FoundryState, 'cpuCores'>, cyclesUsed = 0): RunTelemetry {
  return {
    cpuCyclesUsed: cyclesUsed,
    cpuCyclesBudget: activeCycleBudget(state),
    cpuCoresActive: state.cpuCores,
    busTransfers: [],
    gpuDispatchCycles: 0,
    gpuItems: 0,
    gpuWaves: 0,
    gpuUnsuitableCalls: 0,
    ramSlots: [],
    ramFlushed: false,
    dbReads: 0,
    dbWrites: 0,
    stackCalls: 0,
    workloads: [],
    overload: false,
  };
}

function expectedWorkloadOutput(job: Workload, dbBefore: Record<string, number>): number {
  switch (job.kind) {
    case 'small':
    case 'parallel-batch':
      return job.values.reduce((sum, v) => sum + v * 2, 0);
    case 'sequential':
      return job.deltas.reduce((acc, d) => acc + d, job.seed);
    case 'io':
      return (dbBefore[job.key] ?? 0) + job.delta;
    case 'frame':
      return 64;
  }
}

interface ReplayResult {
  session: ReturnType<typeof startProgram>;
  verify: Record<string, unknown> | undefined;
  jobTraces: WorkloadTrace[];
  error?: string;
}

function replayProtocol(
  initial: FoundryState,
  frames: ParsedProtocol['frames'],
  wave?: Workload[],
): ReplayResult {
  const session = startProgram(initial);
  let verify: Record<string, unknown> | undefined;
  const jobTraces: WorkloadTrace[] = [];
  const waveById = new Map((wave ?? []).map(job => [job.id, job]));

  let activeJob: {
    job: Workload;
    dbSnapshot: Record<string, number>;
    startCyclesLeft: number;
    startCpuSteps: number;
    startDbReads: number;
    startDbWrites: number;
    startGpuCalls: number;
    startGpuItems: number;
    startGpuWaves: number;
  } | null = null;

  let foundryCallCount = 0;
  try {
    for (const frame of frames) {
      if (frame.tag === 'FOUNDRY') {
        foundryCallCount += 1;
        if (foundryCallCount > MAX_FOUNDRY_CALLS) {
          throw new Error(`Exceeded ${MAX_FOUNDRY_CALLS} system API calls in one run.`);
        }
        const call = JSON.parse(frame.payload) as unknown;
        applyFoundryCall(session, call);
      } else if (frame.tag === 'VERIFY') {
        verify = JSON.parse(frame.payload) as Record<string, unknown>;
      } else if (frame.tag === 'JOB_START') {
        const id = JSON.parse(frame.payload) as string;
        const job = waveById.get(id);
        if (job) {
          activeJob = {
            job,
            dbSnapshot: { ...session.foundry.records },
            startCyclesLeft: session.foundry.cyclesLeft,
            startCpuSteps: session.cpuSteps,
            startDbReads: session.dbReads,
            startDbWrites: session.dbWrites,
            startGpuCalls: session.gpuCalls,
            startGpuItems: session.gpuItems,
            startGpuWaves: session.gpuWaves,
          };
        }
      } else if (frame.tag === 'JOB_END' && activeJob) {
        const { output } = JSON.parse(frame.payload) as { id: string; output: unknown };
        const { job } = activeJob;
        const expected = expectedWorkloadOutput(job, activeJob.dbSnapshot);
        const cpuCycles = activeJob.startCyclesLeft - session.foundry.cyclesLeft;
        const cpuSteps = session.cpuSteps - activeJob.startCpuSteps;
        const dbReads = session.dbReads - activeJob.startDbReads;
        const dbWrites = session.dbWrites - activeJob.startDbWrites;
        const gpuCalls = session.gpuCalls - activeJob.startGpuCalls;
        const gpuItems = session.gpuItems - activeJob.startGpuItems;
        const gpuWaves = session.gpuWaves - activeJob.startGpuWaves;
        const items = job.kind === 'small' || job.kind === 'parallel-batch'
          ? job.values.length
          : job.kind === 'sequential'
            ? job.deltas.length
            : job.kind === 'frame'
              ? 64
              : 1;

        const target: WorkloadTrace['target'] = gpuCalls > 0
          ? 'gpu'
          : dbReads > 0 || dbWrites > 0
            ? 'cpu+db'
            : cpuSteps > 0
              ? 'cpu'
              : 'none';

        let suitable = true;
        let note: string | undefined;

        if (job.kind === 'small') {
          if (gpuCalls > 0) {
            suitable = false;
            note = `Wasted GPU Bus dispatch overhead on tiny ${items}-item job; keep small jobs on CPU.`;
          } else if (cpuSteps < items) {
            suitable = false;
            note = `Process each small item via cpu.compute (${cpuSteps}/${items} steps recorded).`;
          }
        } else if (job.kind === 'sequential') {
          if (gpuCalls > 0) {
            suitable = false;
            note = 'Sequential chains depend on prior steps and cannot run on GPU.';
          } else if (cpuSteps < items) {
            suitable = false;
            note = `Fold sequential deltas with cpu.compute (${cpuSteps}/${items} steps recorded).`;
          }
        } else if (job.kind === 'io') {
          if (gpuCalls > 0) {
            suitable = false;
            note = 'Database I/O cannot run on GPU.';
          } else if (dbReads < 1 || dbWrites < 1) {
            suitable = false;
            note = 'Read and persist state with db.get and db.set.';
          }
        } else if (job.kind === 'parallel-batch') {
          if (items >= GPU_MIN_SUITABLE_BATCH) {
            if (gpuCalls !== 1 || gpuItems !== items) {
              suitable = false;
              note = `Offload large ${items}-item parallel batch over the GPU Bus via gpu.map.`;
            }
          } else {
            if (gpuCalls > 0) {
              suitable = false;
              note = `Tiny ${items}-item batch (< ${GPU_MIN_SUITABLE_BATCH}) wastes GPU Bus dispatch overhead; run on CPU.`;
            } else if (cpuSteps < items) {
              suitable = false;
              note = `Run small ${items}-item batch on CPU via cpu.compute.`;
            }
          }
        } else if (job.kind === 'frame') {
          if (gpuCalls < 1 && session.visionCaptures < 1) {
            suitable = false;
            note = 'Capture via vision.capture or dispatch pixels across the GPU Bus.';
          }
        }

        const numericOutput = typeof output === 'number' ? output : Number.NaN;
        const ok = numericOutput === expected && suitable;
        if (numericOutput !== expected && !note) {
          note = `Returned ${String(output)}, expected ${expected}.`;
        }

        jobTraces.push({
          id: job.id,
          kind: job.kind,
          target,
          items,
          cpuCycles,
          gpuWaves,
          suitable,
          output: Number.isFinite(numericOutput) ? numericOutput : 0,
          expected,
          ok,
          note,
        });
        activeJob = null;
      }
    }
  } catch (issue) {
    return {
      session,
      verify,
      jobTraces,
      error: issue instanceof Error && !(issue instanceof SyntaxError) ? issue.message : 'Invalid system API call.',
    };
  }
  return { session, verify, jobTraces };
}

function formatWaveTable(traces: WorkloadTrace[], cyclesUsed: number, budget: number, gpuWaves: number): string {
  const header = `WAVE TELEMETRY · ${traces.length} jobs · CPU ${cyclesUsed}/${budget} cycles · GPU ${gpuWaves} SIMD waves (${GPU_LANES} lanes)`;
  const rows = traces.map(trace => {
    const icon = trace.ok ? '✓' : '✗';
    const dest = trace.target === 'gpu'
      ? `GPU Bus→GPU (${trace.cpuCycles} cyc dispatch · ${trace.gpuWaves}w)`
      : trace.target === 'cpu+db'
        ? `CPU+DB (${trace.cpuCycles} cyc)`
        : trace.target === 'cpu'
          ? `CPU (${trace.cpuCycles} cyc)`
          : 'NONE (0 cyc)';
    const extra = trace.note ? `  — ${trace.note}` : '';
    return `  ${icon} ${trace.id.padEnd(13)} [${trace.kind}, ${trace.items}] → ${dest}  out=${trace.output}${extra}`;
  });
  return [header, ...rows].join('\n');
}

type Executor = (
  files: ProjectFiles,
  command: string[],
  foundry: FoundryState,
  verifyScript?: string,
  extraEnv?: Record<string, string>,
) => Promise<RawExecResult>;

async function executeMissionCommand(
  executor: Executor,
  mission: Mission,
  files: ProjectFiles,
  command: string[],
  initial: FoundryState,
): Promise<RunResult> {
  if (!(command[0] === 'bun' && command[1] === 'run')) {
    const raw = await executor(files, command, initial);
    return {
      stdout: terminalText(raw.stdout),
      stderr: terminalText(raw.stderr),
      exitCode: raw.exitCode,
      stopped: raw.stopped,
    };
  }

  const targetFile = command[2]!.replace(/^\.\//, '');
  const isCurrentMission = targetFile === mission.file;
  const verifyScript = isCurrentMission
    ? buildVerifyScript(targetFile, mission.id, mission.id === 'scheduler' ? SCHEDULER_MISSION_WAVE : undefined)
    : undefined;

  const raw = await executor(files, command, initial, verifyScript);
  const parsed = parseProtocol(raw);
  const successful = !raw.stopped && raw.exitCode === 0;
  const initialBudget = activeCycleBudget(initial);

  if (!successful) {
    const overload = parsed.stderr.includes('CPU cycle budget exhausted');
    const telemetry = emptyTelemetry(initial, overload ? initialBudget : 0);
    telemetry.overload = overload;
    return {
      stdout: parsed.stdout,
      stderr: parsed.stderr,
      exitCode: raw.exitCode,
      stopped: raw.stopped,
      matched: isCurrentMission ? false : undefined,
      telemetry,
    };
  }

  const replay = replayProtocol(
    initial,
    parsed.frames,
    isCurrentMission && mission.id === 'scheduler' ? SCHEDULER_MISSION_WAVE : undefined,
  );

  if (replay.error) {
    const overload = replay.error.includes('CPU cycle budget exhausted');
    const telemetry = emptyTelemetry(replay.session.foundry, replay.session.cycleBudget - replay.session.foundry.cyclesLeft);
    telemetry.overload = overload;
    return {
      stdout: parsed.stdout,
      stderr: [parsed.stderr.trimEnd(), replay.error].filter(Boolean).join('\n'),
      exitCode: 1,
      matched: isCurrentMission ? false : undefined,
      telemetry,
    };
  }

  const { session, verify, jobTraces } = replay;
  const telemetry: RunTelemetry = {
    cpuCyclesUsed: session.cycleBudget - session.foundry.cyclesLeft,
    cpuCyclesBudget: session.cycleBudget,
    cpuCoresActive: session.foundry.cpuCores,
    busTransfers: [...session.busTransfers],
    gpuDispatchCycles: session.gpuDispatchCycles,
    gpuItems: session.gpuItems,
    gpuWaves: session.gpuWaves,
    gpuUnsuitableCalls: session.gpuUnsuitableCalls,
    ramSlots: [],
    ramFlushed: false,
    dbReads: session.dbReads,
    dbWrites: session.dbWrites,
    stackCalls: 0,
    workloads: jobTraces,
    overload: false,
  };

  if (!isCurrentMission) {
    return {
      stdout: parsed.stdout,
      stderr: parsed.stderr,
      exitCode: 0,
      foundry: session.foundry,
      telemetry,
    };
  }

  const source = files[mission.file] ?? '';
  const ast = inspectTypeScript(source);
  const notes: string[] = [];
  let matched = false;

  switch (mission.id) {
    case 'cpu-boot': {
      const output = verify?.output;
      const ops = ast.defaultExportOperators;
      const aluCycles = Math.min(session.cycleBudget, Math.max(1, ops.length));
      session.foundry.cyclesLeft = Math.max(0, session.cycleBudget - aluCycles);
      telemetry.cpuCyclesUsed = aluCycles;
      const hasMulAndAdd = ast.defaultExportHasBinary && ops.includes('*') && ops.includes('+');
      if (output === 48 && hasMulAndAdd) {
        matched = true;
        telemetry.summary = `Core 0 ALU executed ${aluCycles} instructions (${aluCycles}/${session.cycleBudget} cycles) → 48. Cores 1–3 still sleeping.`;
        notes.push(telemetry.summary);
      } else if (output === 48 && !hasMulAndAdd) {
        notes.push('Core 0 evaluated 48, but use arithmetic instructions (14 * 3 + 6) rather than hardcoding 48.');
      } else {
        notes.push(`Core 0 ALU evaluated ${String(output)} (${aluCycles}/${session.cycleBudget} cycles). Target calibration expression: (14 * 3) + 6 = 48.`);
      }
      break;
    }

    case 'cpu-cores': {
      const reportedCores = verify?.cores;
      const allAwake = session.foundry.cpuCores === MAX_CPU_CORES;
      if (allAwake && reportedCores === MAX_CPU_CORES) {
        matched = true;
        session.foundry.cyclesLeft = activeCycleBudget(session.foundry);
        telemetry.cpuCoresActive = MAX_CPU_CORES;
        telemetry.summary = `4/4 CPU cores online at center die · clock budget expanded 3 → ${CPU_CYCLES} cycles.`;
        notes.push(
          'QUAD-CORE DIE ONLINE:',
          '  Core 0: ACTIVE  |  Core 1: WOKEN ✓',
          '  Core 2: WOKEN ✓ |  Core 3: WOKEN ✓',
          `  CPU cycle budget expanded: 3 → ${CPU_CYCLES} cycles/wave.`,
        );
      } else if (!allAwake) {
        notes.push(`Only ${session.foundry.cpuCores}/${MAX_CPU_CORES} cores are online. Call wakeCore(1), wakeCore(2), and wakeCore(3) to wake all three sleeping sibling cores.`);
      } else {
        notes.push(`All 4 cores woke up, but export default returned ${String(reportedCores)} instead of 4 (export the result of the final wakeCore call).`);
      }
      break;
    }

    case 'bus-unlock': {
      if (initial.cpuCores < MAX_CPU_CORES) {
        notes.push('Unlock all 4 CPU cores in Mission 02 before energizing the System Bus ring.');
        break;
      }
      const ack = verify?.ack as { ok?: boolean; address?: number; op?: string; data?: number } | null | undefined;
      const wrote48 = session.busTransfers.some(t => t.op === 'WRITE' && t.address === 0 && t.data === 48);
      const read48 = session.busTransfers.some(t => t.op === 'READ' && t.address === 0 && t.data === 48);
      const ackOk = Boolean(ack && ack.ok === true && ack.op === 'READ' && ack.address === 0 && ack.data === 48);

      if (session.foundry.bus && wrote48 && read48 && ackOk) {
        matched = true;
        telemetry.summary = `System Bus ring online (16-bit addr / 64-bit data / rw) · WRITE→READ 48 verified (${telemetry.cpuCyclesUsed}/${session.cycleBudget} cycles).`;
        notes.push(
          'SYSTEM BUS RING TRACE (encircling 4-core CPU):',
          '  CONFIG  16-bit Address · 64-bit Data · R/W Control ✓',
          ...session.busTransfers.map(t =>
            `  ${t.op === 'WRITE' ? 'TX WRITE' : 'RX READ '}  addr=0x${t.address.toString(16).padStart(2, '0')}  data=${t.data}  (1 CPU cycle)`,
          ),
        );
      } else if (!session.foundry.bus) {
        notes.push('Configure the System Bus ring with configureBus({ addressBits: 16, dataBits: 64, control: "rw" }).');
      } else if (!wrote48) {
        notes.push('Send a WRITE frame first: busTransfer({ address: 0, op: "WRITE", data: 48 }).');
      } else {
        notes.push('Read address 0 back over the bus and export the returned frame: export default busTransfer({ address: 0, op: "READ" }).');
      }
      break;
    }

    case 'ram-unlock': {
      if (!initial.bus) {
        notes.push('Unlock the System Bus ring in Mission 03 before addressing the encircling RAM banks.');
        break;
      }
      const byName = new Map(ast.variables.map(v => [v.name, v]));
      const baseVar = byName.get('baseSignal');
      const doubledVar = byName.get('doubledSignal');
      const offsetVar = byName.get('offsetSignal');
      const ramSlots: RamSlot[] = [
        ['0x00', 'baseSignal', baseVar, verify?.baseSignal],
        ['0x01', 'doubledSignal', doubledVar, verify?.doubledSignal],
        ['0x02', 'offsetSignal', offsetVar, verify?.offsetSignal],
      ].map(([address, name, info, value]) => ({
        address: address as string,
        name: name as string,
        kind: (info as typeof baseVar)?.kind === 'let' ? 'let' : 'const',
        type: (info as typeof baseVar)?.typeAnnotation ?? typeof value,
        value: String(value),
      }));
      telemetry.ramSlots = ramSlots;
      telemetry.ramFlushed = true;
      session.foundry.cyclesLeft = Math.max(0, session.cycleBudget - 3);
      telemetry.cpuCyclesUsed = 3;

      const typedOk = Boolean(
        baseVar?.typeAnnotation === 'number' &&
        doubledVar?.typeAnnotation === 'number' &&
        offsetVar?.typeAnnotation === 'number',
      );
      const baseComputed = Boolean(baseVar && baseVar.operators.includes('*'));
      const reusesRam = Boolean(
        doubledVar?.references.includes('baseSignal') &&
        offsetVar?.references.includes('baseSignal'),
      );
      const valuesOk = verify?.baseSignal === 48 && verify?.doubledSignal === 96 && verify?.offsetSignal === 58;

      notes.push(
        'RAM RING ALLOCATION TRACE (across System Bus · volatile):',
        ...ramSlots.map(s => `  ${s.address}  ${s.kind} ${s.name}: ${s.type} = ${s.value}`),
        'Process exited (0) → RAM ring flushed.',
      );

      if (valuesOk && typedOk && baseComputed && reusesRam) {
        matched = true;
        session.foundry.ram = true;
        telemetry.summary = '3 typed RAM bindings transferred over the System Bus, reused by CPU, and flushed on exit.';
      } else if (!valuesOk) {
        notes.push('Expected baseSignal = 48, doubledSignal = 96, offsetSignal = 58.');
      } else if (!baseComputed) {
        notes.push('Compute baseSignal with 12 * 4 so the CPU writes the product over the System Bus into RAM.');
      } else if (!reusesRam) {
        notes.push('Reference baseSignal directly in both doubledSignal and offsetSignal so the CPU reads from RAM.');
      } else if (!typedOk) {
        notes.push('Keep the : number type annotations on all three bindings.');
      }
      break;
    }

    case 'functions': {
      if (!initial.ram) {
        notes.push('Unlock the encircling RAM ring in Mission 04 before pushing function call-stack frames.');
        break;
      }
      const fnByName = new Map(ast.functions.map(f => [f.name, f]));
      const calFn = fnByName.get('calibrate');
      const ampFn = fnByName.get('amplify');
      const calibrated = (verify?.calibrated as number[] | undefined) ?? [];
      const amplified = (verify?.amplified as number[] | undefined) ?? [];
      const expectedCal = [4, 10, 18, 34];
      const expectedAmp = [12, 30, 54, 102];
      const calOk = calibrated.length === 4 && calibrated.every((v, i) => v === expectedCal[i]);
      const ampOk = amplified.length === 4 && amplified.every((v, i) => v === expectedAmp[i]);
      const composed = Boolean(ampFn?.calls.includes('calibrate'));
      const typed = Boolean(calFn?.returnType === 'number' && ampFn?.returnType === 'number');

      telemetry.stackCalls = 8;
      session.foundry.cyclesLeft = Math.max(0, session.cycleBudget - 4);
      telemetry.cpuCyclesUsed = 4;

      if (calOk && ampOk && composed && typed) {
        matched = true;
        session.foundry.functions = true;
        telemetry.summary = '8 call-stack frames transferred over the System Bus into RAM across calibrate & amplify.';
        notes.push(
          'CALL STACK VERIFICATION (inputs: 0, 3, 7, 15):',
          `  calibrate → [${calibrated.join(', ')}] ✓`,
          `  amplify   → [${amplified.join(', ')}] ✓ (composed via calibrate)`,
        );
      } else if (!calOk) {
        notes.push(`calibrate([0, 3, 7, 15]) returned [${calibrated.join(', ')}], expected [4, 10, 18, 34].`);
      } else if (!composed) {
        notes.push('Compose functions by calling calibrate(raw) inside amplify(raw).');
      } else if (!ampOk) {
        notes.push(`amplify([0, 3, 7, 15]) returned [${amplified.join(', ')}], expected [12, 30, 54, 102].`);
      } else {
        notes.push('Keep explicit : number parameter and return types on calibrate and amplify.');
      }
      break;
    }

    case 'contracts': {
      const results = (verify?.results as boolean[] | undefined) ?? [];
      const expected = [true, true, true, false, false, false];
      const validatorOk = results.length === expected.length && results.every((v, i) => v === expected[i]);
      const ack = verify?.ack as { ok?: boolean; target?: string; protocol?: number } | null | undefined;
      const ackOk = Boolean(ack && ack.ok === true && ack.target === 'database' && ack.protocol === 2);

      if (validatorOk && ackOk && session.foundry.dbBus) {
        matched = true;
        telemetry.summary = 'Boundary contract verified (6/6 domain checks) + Database Storage Bus open.';
        notes.push(
          'EXTERNAL API BOUNDARY CHECK:',
          '  validateRequest: 3 valid inputs accepted, 3 out-of-domain inputs rejected ✓',
          '  requestPort({ target: "database", protocol: 2, voltage: 6 }) → ACK ✓',
        );
      } else if (!validatorOk) {
        notes.push('validateRequest must accept target="database", protocol=2, voltage 1..12 and reject voltage 0, voltage 13, or protocol 1.');
      } else {
        notes.push('Update request to protocol: 2, voltage: 6 so requestPort opens the Database Storage Bus.');
      }
      break;
    }

    case 'database': {
      if (!initial.dbBus) {
        notes.push('Open the Database Storage Bus boundary in Mission 06 before accessing the Database.');
        break;
      }
      const prev = initial.records['boot-count'] ?? 0;
      const afterRun1 = session.foundry.records['boot-count'];

      const rawRun2 = await executor(files, command, session.foundry, verifyScript);
      const parsedRun2 = parseProtocol(rawRun2);
      if (rawRun2.stopped || rawRun2.exitCode !== 0) {
        return {
          stdout: [parsed.stdout.trimEnd(), parsedRun2.stdout.trimEnd()].filter(Boolean).join('\n'),
          stderr: [parsed.stderr.trimEnd(), parsedRun2.stderr.trimEnd()].filter(Boolean).join('\n'),
          exitCode: rawRun2.exitCode,
          stopped: rawRun2.stopped,
          matched: false,
          telemetry,
        };
      }
      const replay2 = replayProtocol(session.foundry, parsedRun2.frames);
      if (replay2.error) {
        return {
          stdout: parsed.stdout,
          stderr: replay2.error,
          exitCode: 1,
          matched: false,
          telemetry,
        };
      }
      const afterRun2 = replay2.session.foundry.records['boot-count'];
      telemetry.dbReads += replay2.session.dbReads;
      telemetry.dbWrites += replay2.session.dbWrites;
      telemetry.ramFlushed = true;

      if (afterRun1 === prev + 1 && afterRun2 === prev + 2) {
        matched = true;
        replay2.session.foundry.database = true;
        session.foundry = replay2.session.foundry;
        telemetry.summary = `Database persisted boot-count across 2 fresh processes (${prev} → ${afterRun1} → ${afterRun2}).`;
        notes.push(
          'TWO-RUN PERSISTENCE CHECK (RAM ring wiped between processes):',
          `  Process 1 → db["boot-count"] = ${afterRun1}`,
          `  Process 2 (fresh RAM) → db["boot-count"] = ${afterRun2} ✓`,
        );
      } else {
        notes.push(
          'TWO-RUN PERSISTENCE CHECK FAILED:',
          `  Process 1 → db["boot-count"] = ${String(afterRun1)} (expected ${prev + 1})`,
          `  Process 2 (fresh RAM) → db["boot-count"] = ${String(afterRun2)} (expected ${prev + 2})`,
          '  RAM resets to 0 on exit. Read with db.get("boot-count") ?? 0 and persist with db.set("boot-count", next).',
        );
      }
      break;
    }

    case 'cpu-saturation': {
      if (!initial.database) {
        notes.push('Unlock the Database in Mission 07 first.');
        break;
      }
      const balance = session.foundry.records['ledger-balance'];
      const probe = verify?.probe;
      const usedCpuSteps = session.cpuSteps >= 8;
      if (balance === 135 && probe === 67 && usedCpuSteps) {
        matched = true;
        session.foundry.cpuVerified = true;
        telemetry.summary = `Sequential ledger verified (${telemetry.cpuCyclesUsed}/${session.cycleBudget} CPU cycles). 16-sensor burst incoming → exceeds ${CPU_CYCLES} cycles on CPU.`;
        notes.push(
          `CPU SEQUENTIAL CHECK: ledger-balance = ${balance}, probe(50, [10,-5,12]) = ${probe} ✓`,
          `CPU cycles used: ${telemetry.cpuCyclesUsed}/${session.cycleBudget} (${session.cpuSteps} sequential cpu.compute steps + ${session.dbWrites} DB write).`,
        );
      } else if (!usedCpuSteps) {
        notes.push(`Use cpu.compute(() => balance + delta) inside the loop so each sequential step runs on the CPU (${session.cpuSteps}/8 steps recorded).`);
      } else {
        notes.push(`Expected ledger-balance = 135 and probe = 67 (got ledger-balance = ${String(balance)}, probe = ${String(probe)}).`);
      }
      break;
    }

    case 'gpu-parallel': {
      const kernelOutputs = (verify?.outputs as number[] | undefined) ?? [];
      const expectedKernel = [1, 11, 19];
      const kernelOk = kernelOutputs.length === 3 && kernelOutputs.every((v, i) => v === expectedKernel[i]);
      const sum = session.foundry.records['gpu-batch-sum'];
      const usedGpu = session.foundry.gpuBus && session.foundry.gpu && session.gpuCalls >= 1 && session.gpuItems >= 16;

      if (kernelOk && usedGpu && sum === 164) {
        matched = true;
        telemetry.summary = `GPU PCIe Bus + 4 SIMD lanes executed 16 readings in ${session.gpuWaves} waves for ${session.gpuDispatchCycles} CPU dispatch cycles.`;
        notes.push(
          `GPU PCIe BUS + PARALLEL DISPATCH: ${session.gpuItems} items → ${session.gpuWaves} waves × ${GPU_LANES} lanes (${session.gpuDispatchCycles} CPU dispatch cycles)`,
          `Database persisted gpu-batch-sum = ${sum} ✓ (total CPU: ${telemetry.cpuCyclesUsed}/${session.cycleBudget} cycles — saved 14 cycles vs serial CPU!)`,
        );
      } else if (!session.foundry.gpuBus) {
        notes.push('Open the GPU PCIe Bus first with requestPort({ target: "gpu", protocol: 4, voltage: 12 }).');
      } else if (!kernelOk) {
        notes.push(`kernel([0, 5, 9]) returned [${kernelOutputs.join(', ')}], expected [1, 11, 19] (sample * 2 + 1).`);
      } else if (!usedGpu) {
        notes.push('Call provision("gpu") and dispatch all 16 readings over the GPU Bus with gpu.map(readings, kernel).');
      } else {
        notes.push(`Expected db["gpu-batch-sum"] = 164 (got ${String(sum)}).`);
      }
      break;
    }

    case 'scheduler': {
      if (!initial.gpu) {
        notes.push('Wire the GPU Bus & GPU in Mission 09 before activating the mixed workload router.');
        break;
      }
      const allOk = jobTraces.length === SCHEDULER_MISSION_WAVE.length && jobTraces.every(t => t.ok);
      notes.push(formatWaveTable(jobTraces, telemetry.cpuCyclesUsed, session.cycleBudget, telemetry.gpuWaves));
      if (allOk && telemetry.gpuUnsuitableCalls === 0) {
        matched = true;
        session.foundry.realtime = true;
        session.foundry.wavesSettled += 1;
        telemetry.summary = `Wave settled: CPU ${telemetry.cpuCyclesUsed}/${session.cycleBudget} cycles, GPU ${telemetry.gpuWaves} SIMD waves, 0 unsuitable dispatches.`;
      } else {
        notes.push('Fix every ✗ job above: offload parallel-batch >= 4 over GPU Bus to GPU; keep small, tiny batches, sequential chains, and DB I/O on CPU.');
      }
      break;
    }

    case 'vision-optic': {
      const results = (verify?.results as { seed: number; output: unknown }[] | undefined) ?? [];
      const checked = results.map(({ seed, output }) => {
        const frame = captureScene(seed);
        const expected = meanBrightness(frame);
        return { seed, frame, expected, output, ok: output === expected };
      });
      const visible = captureScene(VISIBLE_SEEDS.optic);
      telemetry.vision = {
        missionId: mission.id,
        frames: checked.map(c => ({ seed: c.seed, width: c.frame.width, height: c.frame.height, ok: c.ok })),
        rawFrame: visible,
        cpuPixelCycles: session.cpuPixelCycles,
        gpuStencilWaves: session.gpuStencilWaves,
      };
      const allOk = checked.length === 3 && checked.every(c => c.ok);
      if (session.foundry.visionBus && session.foundry.vision && session.visionCaptures >= 1 && allOk && telemetry.cpuCyclesUsed <= 4) {
        matched = true;
        telemetry.summary = `Optic Array online · mean brightness verified across ${checked.length} frames (${telemetry.cpuCyclesUsed}/${session.cycleBudget} cyc).`;
        notes.push(
          `OPTIC ARRAY ONLINE: Vision Bus (protocol 6, 12V) + ${session.visionCaptures} capture ✓`,
          ...checked.map(c => `  seed ${c.seed}: mean = ${String(c.output)} (expected ${c.expected}) ${c.ok ? '✓' : '✗'}`),
        );
      } else if (!session.foundry.visionBus || !session.foundry.vision) {
        notes.push('Open the Vision Optic Bus with requestPort({ target: "vision", protocol: 6, voltage: 12 }) and call provision("vision").');
      } else if (session.visionCaptures < 1) {
        notes.push('Capture a frame from the Optic Array using vision.capture(101).');
      } else if (telemetry.cpuCyclesUsed > 4) {
        notes.push(`Budget exceeded for V1: used ${telemetry.cpuCyclesUsed} cycles (limit 4).`);
      } else {
        notes.push('meanBrightness(frame) must sum frame.pixels row-major (y * width + x) and return Math.round(sum / pixels.length).');
        for (const c of checked) notes.push(`  seed ${c.seed}: got ${String(c.output)}, expected ${c.expected}`);
      }
      break;
    }

    case 'vision-histogram': {
      const visibleFrame = captureScene(VISIBLE_SEEDS.histogram);
      const visibleTruth = histogram16(visibleFrame, 128);
      const report = verify?.report as { histogram?: unknown; brightCount?: unknown } | null | undefined;
      const histOk = Array.isArray(report?.histogram) &&
        report.histogram.length === 16 &&
        report.histogram.every((v, i) => v === visibleTruth.histogram[i]);
      const countOk = report?.brightCount === visibleTruth.brightCount;

      const hiddenResults: { seed: number; ok: boolean; error?: string }[] = [];
      for (const seed of HIDDEN_SEEDS.histogram) {
        const probeRaw = await executor(
          files,
          command,
          { ...initial, visionBus: true, vision: true },
          buildVerifyScript(targetFile, `vision-histogram-probe:${seed}`),
          { FOUNDRY_PROBE_SEED: String(seed) },
        );
        const probeParsed = parseProtocol(probeRaw);
        const probeReplay = replayProtocol({ ...initial, visionBus: true, vision: true }, probeParsed.frames);
        if (probeRaw.exitCode !== 0 || probeReplay.error) {
          hiddenResults.push({ seed, ok: false, error: probeReplay.error ?? probeParsed.stderr.trim() });
          continue;
        }
        const pr = probeReplay.verify?.report as { histogram?: unknown; brightCount?: unknown } | null | undefined;
        const truth = histogram16(captureScene(seed), 128);
        const ok = Array.isArray(pr?.histogram) &&
          pr.histogram.length === 16 &&
          pr.histogram.every((v, i) => v === truth.histogram[i]) &&
          pr?.brightCount === truth.brightCount;
        hiddenResults.push({ seed, ok });
      }

      const trace: VisionTrace = {
        missionId: mission.id,
        frames: [
          { seed: VISIBLE_SEEDS.histogram, width: visibleFrame.width, height: visibleFrame.height, ok: histOk && countOk },
          ...hiddenResults.map(h => ({ seed: h.seed, width: 8, height: 8, ok: h.ok })),
        ],
        rawFrame: visibleFrame,
        processedFrame: thresholdFrame(visibleFrame, 128),
        histogram: Array.isArray(report?.histogram) ? (report.histogram as number[]) : visibleTruth.histogram,
        threshold: 128,
        cpuPixelCycles: session.cpuPixelCycles,
        gpuStencilWaves: session.gpuStencilWaves,
      };
      telemetry.vision = trace;

      const hiddenOk = hiddenResults.every(h => h.ok);
      if (session.cpuPixelCycles >= 8 && histOk && countOk && hiddenOk) {
        matched = true;
        telemetry.summary = `CPU pixel scan verified (${telemetry.cpuCyclesUsed}/${session.cycleBudget} cyc) — one 8×8 pass takes 8 cyc, so a 2nd pass overflows!`;
        notes.push(
          `CPU PIXEL SCAN: ${session.cpuPixelCycles} cycles spent on 8×8 pass @ 8 px/cyc (${telemetry.cpuCyclesUsed}/${session.cycleBudget} total) ✓`,
          `  brightCount (>= 128): ${visibleTruth.brightCount} · 16 histogram bins sum = 64 ✓`,
          '  Note: calling cpu.scan twice in one wave would cost 16/12 cycles (OVERFLOW) → offload to GPU next!',
        );
      } else if (session.cpuPixelCycles < 8) {
        notes.push(`Scan the 8×8 frame using cpu.scan(frame, (px, x, y) => { ... }) so pixel work is metered (${session.cpuPixelCycles}/8 px-cycles).`);
      } else if (!histOk || !countOk) {
        notes.push(`Expected 16-bin histogram summing to 64 and brightCount=${visibleTruth.brightCount} (got ${String(report?.brightCount)}).`);
      } else {
        notes.push(`Hidden frame verification failed: ${hiddenResults.filter(h => !h.ok).map(h => `seed ${h.seed}${h.error ? ` (${h.error})` : ''}`).join(', ')}`);
      }
      break;
    }

    case 'vision-pixel-kernel': {
      const results = (verify?.results as { seed: number; pixels: number[] }[] | undefined) ?? [];
      const checked = results.map(({ seed, pixels }) => {
        const frame = captureScene(seed);
        const truth = thresholdFrame(frame, 128);
        const ok = Array.isArray(pixels) && pixels.length === truth.pixels.length && pixels.every((v, i) => v === truth.pixels[i]);
        return { seed, frame, truth, ok };
      });
      const visible = captureScene(VISIBLE_SEEDS.histogram);
      const visibleThreshold = thresholdFrame(visible, 128);
      const usedGpuOnly = session.gpuCalls >= 1 && session.gpuItems >= 64 && session.cpuPixelCycles === 0 && session.gpuUnsuitableCalls === 0;
      telemetry.vision = {
        missionId: mission.id,
        frames: checked.map(c => ({ seed: c.seed, width: c.frame.width, height: c.frame.height, ok: c.ok })),
        rawFrame: visible,
        processedFrame: visibleThreshold,
        histogram: histogram16(visible, 128).histogram,
        threshold: 128,
        cpuPixelCycles: session.cpuPixelCycles,
        gpuStencilWaves: session.gpuStencilWaves,
      };
      if (usedGpuOnly && checked.length === 3 && checked.every(c => c.ok)) {
        matched = true;
        telemetry.summary = `GPU point kernel cleared 64 pixels in ${session.gpuWaves} SIMD waves for ${session.gpuDispatchCycles} CPU cycles (saved 6 cycles vs CPU scan!).`;
        notes.push(
          `GPU POINT KERNEL: ${session.gpuItems} px → ${session.gpuWaves} waves (${session.gpuDispatchCycles} CPU dispatch cyc, 0 unsuitable) ✓`,
          ...checked.map(c => `  seed ${c.seed}: thresholded 64/64 px ✓`),
        );
      } else if (session.cpuPixelCycles > 0) {
        notes.push('Remove cpu.scan — dispatch the threshold kernel over the GPU Bus using gpu.map(frame.pixels, thresholdKernel).');
      } else if (!usedGpuOnly) {
        notes.push('Dispatch all 64 pixels with gpu.map(frame.pixels, thresholdKernel) (0 unsuitable calls).');
      } else {
        notes.push('thresholdKernel(px) must return px >= 128 ? 255 : 0 for every pixel.');
      }
      break;
    }

    case 'vision-edges': {
      const results = (verify?.results as { seed: number; pixels: number[] }[] | undefined) ?? [];
      const checked = results.map(({ seed, pixels }) => {
        const { frame } = edgesScene(seed);
        const truth = sobelFrame(frame);
        const ok = Array.isArray(pixels) && pixels.length === truth.pixels.length && pixels.every((v, i) => v === truth.pixels[i]);
        return { seed, frame, truth, ok };
      });
      const visible = edgesScene(VISIBLE_SEEDS.edges[0]).frame;
      const visibleEdges = sobelFrame(visible);
      telemetry.vision = {
        missionId: mission.id,
        frames: checked.map(c => ({ seed: c.seed, width: c.frame.width, height: c.frame.height, ok: c.ok })),
        rawFrame: visible,
        processedFrame: visibleEdges,
        edgeFrame: visibleEdges,
        cpuPixelCycles: session.cpuPixelCycles,
        gpuStencilWaves: session.gpuStencilWaves,
      };
      if (session.gpuStencilCalls >= 1 && session.gpuStencilWaves >= 16 && checked.length === 6 && checked.every(c => c.ok)) {
        matched = true;
        telemetry.summary = `Sobel 3×3 stencil verified across ${checked.length} frames (${session.gpuStencilWaves} SIMD waves + 1 halo cycle).`;
        notes.push(
          `GPU STENCIL (3×3 Sobel + edge-replicated halo): ${session.gpuStencilWaves} waves ✓`,
          ...checked.map(c => `  seed ${c.seed}: 64/64 gradient pixels matched ✓`),
        );
      } else if (session.gpuStencilCalls < 1) {
        notes.push('Dispatch sobelKernel via gpu.stencil(frame, sobelKernel) so the 3×3 halo transfer is metered.');
      } else {
        const failed = checked.filter(c => !c.ok).map(c => c.seed);
        notes.push(`Sobel output mismatch on seeds [${failed.join(', ')}]. Use Gx = [-1,0,1,-2,0,2,-1,0,1], Gy = [-1,-2,-1,0,0,0,1,2,1], clamp(round(hypot(Gx, Gy)), 0, 255).`);
      }
      break;
    }

    case 'vision-blobs': {
      const results = (verify?.results as { seed: number; boxes: unknown }[] | undefined) ?? [];
      const checked = results.map(({ seed, boxes }) => {
        const { frame } = blobsScene(seed);
        const truth = detectBlobsRef(frame, 128);
        return { seed, frame, truth, ok: boxesMatch(boxes, truth) };
      });
      const visible = blobsScene(VISIBLE_SEEDS.blobs[0]).frame;
      const visibleBoxes = detectBlobsRef(visible, 128);
      if (session.gpuCalls > 0) {
        session.gpuUnsuitableCalls += session.gpuCalls;
        telemetry.gpuUnsuitableCalls = session.gpuUnsuitableCalls;
      }
      telemetry.vision = {
        missionId: mission.id,
        frames: checked.map(c => ({ seed: c.seed, width: c.frame.width, height: c.frame.height, ok: c.ok })),
        rawFrame: visible,
        processedFrame: thresholdFrame(visible, 128),
        detections: visibleBoxes,
        cpuPixelCycles: session.cpuPixelCycles,
        gpuStencilWaves: session.gpuStencilWaves,
      };
      if (session.gpuCalls > 0) {
        notes.push('SUITABILITY VIOLATION: connected-component flood-fill is sequential (neighbor depends on neighbor). Remove gpu.* calls and run findBlobs on CPU.');
      } else if (checked.length === 5 && checked.every(c => c.ok)) {
        matched = true;
        telemetry.summary = `Connected-component labelling verified across ${checked.length} noisy frames on CPU (${visibleBoxes.length} blobs in preview).`;
        notes.push(
          `CPU CONNECTED COMPONENTS (4-connected BFS): ${checked.length}/${checked.length} frames exact ✓`,
          ...checked.map(c => `  seed ${c.seed}: ${c.truth.length} blobs [${c.truth.map(b => `(${b.x},${b.y} ${b.w}×${b.h} a=${b.area})`).join(', ')}]`),
        );
      } else {
        const failed = checked.filter(c => !c.ok).map(c => c.seed);
        notes.push(`Blob bounding boxes mismatched on seeds [${failed.join(', ')}]. Return 4-connected { x, y, w, h, area } sorted by (y, x) using threshold >= 128.`);
      }
      break;
    }

    case 'vision-stream': {
      const oldestCheck = verify?.oldestDropCheck as { queue?: number[]; dropped?: number | null } | undefined;
      const newestCheck = verify?.newestDropCheck as { queue?: number[]; dropped?: number | null } | undefined;
      const nominal = verify?.nominal as { processed: number[]; dropped: number; queueMax: number; p95LatencyMs: number; valid: boolean } | undefined;
      const burstOldest = verify?.burstOldest as { processed: number[]; dropped: number; queueMax: number; p95LatencyMs: number; valid: boolean } | undefined;
      const burstNewest = verify?.burstNewest as { processed: number[]; dropped: number; queueMax: number; p95LatencyMs: number; valid: boolean } | undefined;

      const oldestOk = Boolean(
        oldestCheck && oldestCheck.dropped === 1 &&
        Array.isArray(oldestCheck.queue) && oldestCheck.queue.join(',') === '2,3,4,5',
      );
      const newestOk = Boolean(
        newestCheck && newestCheck.dropped === 5 &&
        Array.isArray(newestCheck.queue) && newestCheck.queue.join(',') === '1,2,3,4',
      );
      const total = HIDDEN_SEEDS.stream.length;
      const nominalRatio = nominal ? nominal.processed.length / total : 0;
      const capOk = Boolean(nominal?.valid && burstOldest?.valid && burstNewest?.valid &&
        nominal.queueMax <= 4 && burstOldest.queueMax <= 4 && burstNewest.queueMax <= 4);
      const refBurst = simulateStream(
        (q, item, cap, policy) => {
          if (q.length < cap) return { queue: [...q, item], dropped: null };
          return policy === 'drop-oldest'
            ? { queue: [...q.slice(1), item], dropped: q[0] ?? null }
            : { queue: [...q], dropped: item };
        },
        HIDDEN_SEEDS.stream, 4, 'drop-oldest', true,
      );
      const latencyOk = Boolean(burstOldest && burstOldest.p95LatencyMs <= Math.max(400, refBurst.p95LatencyMs));
      const preview = captureScene(VISIBLE_SEEDS.stream);
      telemetry.vision = {
        missionId: mission.id,
        frames: [{ seed: VISIBLE_SEEDS.stream, width: preview.width, height: preview.height, ok: oldestOk && newestOk && capOk }],
        rawFrame: preview,
        cpuPixelCycles: session.cpuPixelCycles,
        gpuStencilWaves: session.gpuStencilWaves,
        queue: {
          capacity: 4,
          dropped: burstOldest?.dropped ?? 0,
          processed: nominal?.processed.length ?? 0,
          total,
          p95LatencyMs: burstOldest?.p95LatencyMs ?? 0,
          policy: 'drop-oldest',
        },
      };
      if (oldestOk && newestOk && capOk && nominalRatio >= 0.95 && latencyOk) {
        matched = true;
        telemetry.summary = `Stream queue verified · nominal ${(nominalRatio * 100).toFixed(0)}% processed · burst p95 ${burstOldest!.p95LatencyMs} ms (cap 4).`;
        notes.push(
          `FRAME STREAM BACKPRESSURE (10 fps · capacity 4):`,
          `  nominal: ${nominal!.processed.length}/${total} processed (${(nominalRatio * 100).toFixed(0)}%), maxQ=${nominal!.queueMax} ✓`,
          `  burst drop-oldest: dropped=${burstOldest!.dropped}, p95=${burstOldest!.p95LatencyMs} ms ✓`,
          `  burst drop-newest: dropped=${burstNewest!.dropped}, p95=${burstNewest!.p95LatencyMs} ms ✓`,
        );
      } else if (!oldestOk || !newestOk) {
        notes.push('Implement both policies when queue.length >= capacity: "drop-oldest" removes queue[0] and appends item; "drop-newest" keeps queue and drops item.');
      } else if (!capOk) {
        notes.push('Queue length must never exceed capacity (4).');
      } else {
        notes.push(`Stream gate failed: nominal processed ${(nominalRatio * 100).toFixed(0)}% (need ≥ 95%), burst p95 ${burstOldest?.p95LatencyMs ?? '?'} ms.`);
      }
      break;
    }

    case 'vision-classify': {
      const hasAll = Boolean(verify?.hasAll);
      const deterministic = Boolean(verify?.deterministic);
      const usesNonDet = /\bMath\.random\s*\(|\bDate\.now\s*\(/.test(source);
      const pairs = (verify?.pairs as { expected: ContactLabel; predicted: ContactLabel }[] | undefined) ?? [];
      const { matrix, accuracy } = buildConfusionMatrix(pairs);
      const previewSeed = (verify?.previewSeed as number | undefined) ?? VISIBLE_SEEDS.contacts[0];
      const previewScene = contactScene(previewSeed);
      const previewBlob = (verify?.previewBlob as BlobBox | undefined) ?? previewScene.blob;
      telemetry.vision = {
        missionId: mission.id,
        frames: [{ seed: previewSeed, width: previewScene.frame.width, height: previewScene.frame.height, ok: accuracy >= 0.9 }],
        rawFrame: previewScene.frame,
        edgeFrame: sobelFrame(previewScene.frame),
        detections: [previewBlob],
        confusion: matrix,
        accuracy,
        cpuPixelCycles: session.cpuPixelCycles,
        gpuStencilWaves: session.gpuStencilWaves,
      };
      if (usesNonDet) {
        notes.push('Determinism violation: remove Math.random() and Date.now() so training produces identical weights on every run.');
      } else if (!hasAll) {
        notes.push('Export extractFeatures(frame, blob), train(samples), and predict(model, features).');
      } else if (!deterministic) {
        notes.push('train(samples) returned different models across two identical runs. Keep training purely deterministic.');
      } else if (accuracy >= 0.9 && pairs.length === 30) {
        matched = true;
        telemetry.summary = `Contact classifier verified · ${(accuracy * 100).toFixed(0)}% held-out accuracy (30 unseen contacts, deterministic).`;
        notes.push(
          `CONTACT CLASSIFIER (held-out 30 unseen frames): accuracy = ${(accuracy * 100).toFixed(1)}% ✓`,
          `  confusion [debris, drone, intruder]:`,
          `    debris:   [${matrix[0]!.join(', ')}]`,
          `    drone:    [${matrix[1]!.join(', ')}]`,
          `    intruder: [${matrix[2]!.join(', ')}]`,
        );
      } else {
        notes.push(`Held-out accuracy is ${(accuracy * 100).toFixed(1)}% (need ≥ 90%). Try features [area, aspect = w/h, edgeDensity] with nearest-centroid distance.`);
      }
      break;
    }
  }

  const combinedStdout = [parsed.stdout.trimEnd(), ...notes].filter(Boolean).join('\n');
  return {
    stdout: combinedStdout ? `${combinedStdout}\n` : '',
    stderr: parsed.stderr,
    exitCode: 0,
    matched,
    foundry: session.foundry,
    telemetry,
  };
}

export async function runLocally(
  mission: Mission,
  files: ProjectFiles,
  command: string[],
  foundry: FoundryState,
): Promise<RunResult> {
  return executeMissionCommand(execLocal, mission, files, command, foundry);
}

export async function runInDocker(
  mission: Mission,
  files: ProjectFiles,
  command: string[],
  foundry: FoundryState,
): Promise<RunResult> {
  return executeMissionCommand(execDocker, mission, files, command, foundry);
}

export async function runWorkspaceCommand(
  mission: Mission,
  files: ProjectFiles,
  command: string[],
  foundry: FoundryState,
): Promise<RunResult> {
  return process.env.FOUNDRY_RUNNER === 'docker'
    ? runInDocker(mission, files, command, foundry)
    : runLocally(mission, files, command, foundry);
}

export async function runLiveWaveTick(
  files: ProjectFiles,
  foundry: FoundryState,
  waveNumber: number,
): Promise<TickResult> {
  const wave = generateLiveWave(waveNumber);
  const verifyScript = buildVerifyScript('src/scheduler.ts', 'live-tick', wave);
  const executor = process.env.FOUNDRY_RUNNER === 'docker' ? execDocker : execLocal;
  const raw = await executor(files, ['bun', 'run', './src/scheduler.ts'], foundry, verifyScript);
  const parsed = parseProtocol(raw);
  const budget = activeCycleBudget(foundry);

  if (raw.stopped || raw.exitCode !== 0) {
    const overload = parsed.stderr.includes('CPU cycle budget exhausted');
    const telemetry = emptyTelemetry(foundry, overload ? budget : 0);
    telemetry.overload = overload;
    return {
      waveNumber,
      ok: false,
      stderr: parsed.stderr || (raw.stopped === 'time' ? 'Live wave timed out.' : 'Scheduler crashed on live wave.'),
      foundry,
      telemetry,
    };
  }

  const replay = replayProtocol(foundry, parsed.frames, wave);
  const { session, jobTraces } = replay;
  const telemetry: RunTelemetry = {
    cpuCyclesUsed: session.cycleBudget - session.foundry.cyclesLeft,
    cpuCyclesBudget: session.cycleBudget,
    cpuCoresActive: session.foundry.cpuCores,
    busTransfers: [...session.busTransfers],
    gpuDispatchCycles: session.gpuDispatchCycles,
    gpuItems: session.gpuItems,
    gpuWaves: session.gpuWaves,
    gpuUnsuitableCalls: session.gpuUnsuitableCalls,
    ramSlots: [],
    ramFlushed: true,
    dbReads: session.dbReads,
    dbWrites: session.dbWrites,
    stackCalls: 0,
    workloads: jobTraces,
    overload: Boolean(replay.error?.includes('CPU cycle budget exhausted')),
  };

  if (replay.error) {
    return {
      waveNumber,
      ok: false,
      stderr: replay.error,
      foundry,
      telemetry,
    };
  }

  const allOk = jobTraces.length === wave.length && jobTraces.every(t => t.ok) && telemetry.gpuUnsuitableCalls === 0;
  if (allOk) {
    session.foundry.wavesSettled += 1;
    telemetry.summary = `Wave #${waveNumber} settled · CPU ${telemetry.cpuCyclesUsed}/${session.cycleBudget} · GPU ${telemetry.gpuWaves}w`;
  } else {
    telemetry.summary = `Wave #${waveNumber} degraded · check scheduler routing`;
  }

  return {
    waveNumber,
    ok: allOk,
    stderr: allOk ? '' : jobTraces.filter(t => !t.ok).map(t => `${t.id}: ${t.note ?? 'wrong output'}`).join('; '),
    foundry: allOk ? session.foundry : foundry,
    telemetry,
  };
}
