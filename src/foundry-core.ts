export const CYCLES_PER_CORE = 3;
export const MAX_CPU_CORES = 4;
export const CPU_CYCLES = CYCLES_PER_CORE * MAX_CPU_CORES;
export const CPU_PIXELS_PER_CYCLE = 8;
export const GPU_LANES = 4;
export const GPU_DISPATCH_CYCLES = 2;
export const GPU_HALO_CYCLES = 1;
export const GPU_MIN_SUITABLE_BATCH = 4;
export const VISION_PROTOCOL = 6;
export const VISION_MAX_DIM = 16;

const MAX_VALUE = 1_000_000;
const MIN_VALUE = -1_000_000;
const MAX_RECORDS = 32;
const MAX_GPU_ITEMS = 64;
export const MAX_GPU_STENCIL_ITEMS = 256;

export type HardwareTarget = 'database' | 'gpu' | 'vision';
export type BusOp = 'READ' | 'WRITE';
export type ContactLabel = 'debris' | 'drone' | 'intruder';

export interface Frame {
  readonly width: number;
  readonly height: number;
  readonly pixels: readonly number[];
  readonly seed?: number;
}

export type Window3x3 = readonly [
  nw: number, n: number, ne: number,
  w: number, c: number, e: number,
  sw: number, s: number, se: number,
];

export interface BlobBox {
  x: number;
  y: number;
  w: number;
  h: number;
  area: number;
  label?: ContactLabel;
}

export interface ContactSample {
  readonly seed: number;
  readonly frame: Frame;
  readonly blob: BlobBox;
  readonly label?: ContactLabel;
}

export interface BusConfig {
  addressBits: number;
  dataBits: number;
  control: 'rw';
}

export interface BusStatus {
  ok: boolean;
  addressBits: number;
  dataBits: number;
  control: 'rw';
}

export interface BusFrame {
  address: number;
  op: BusOp;
  data?: number;
}

export interface BusAck {
  ok: boolean;
  address: number;
  op: BusOp;
  data: number;
}

export interface PortRequest {
  target: HardwareTarget;
  protocol: number;
  voltage: number;
}

export interface PortAck {
  ok: boolean;
  target: HardwareTarget;
  protocol: number;
}

export type Workload =
  | { id: string; kind: 'small'; values: number[] }
  | { id: string; kind: 'sequential'; seed: number; deltas: number[] }
  | { id: string; kind: 'io'; key: string; delta: number }
  | { id: string; kind: 'parallel-batch'; values: number[] }
  | { id: string; kind: 'frame'; seed: number };

export interface RamSlot {
  address: string;
  name: string;
  kind: 'const' | 'let';
  type: string;
  value: string;
}

export interface BusTrace {
  op: BusOp;
  address: number;
  data: number;
}

export interface WorkloadTrace {
  id: string;
  kind: Workload['kind'];
  target: 'cpu' | 'gpu' | 'cpu+db' | 'vision' | 'none';
  items: number;
  cpuCycles: number;
  gpuWaves: number;
  suitable: boolean;
  output: number;
  expected: number;
  ok: boolean;
  note?: string;
}

export interface VisionTrace {
  missionId?: string;
  frames: { seed: number; width: number; height: number; ok: boolean }[];
  rawFrame?: Frame;
  processedFrame?: Frame;
  edgeFrame?: Frame;
  cpuPixelCycles: number;
  gpuStencilWaves: number;
  histogram?: number[];
  threshold?: number;
  detections?: BlobBox[];
  confusion?: number[][];
  accuracy?: number;
  queue?: { capacity: number; dropped: number; processed: number; total: number; p95LatencyMs: number; policy?: string };
}

export interface RunTelemetry {
  cpuCyclesUsed: number;
  cpuCyclesBudget: number;
  cpuCoresActive: number;
  busTransfers: BusTrace[];
  gpuDispatchCycles: number;
  gpuItems: number;
  gpuWaves: number;
  gpuUnsuitableCalls: number;
  ramSlots: RamSlot[];
  ramFlushed: boolean;
  dbReads: number;
  dbWrites: number;
  stackCalls: number;
  workloads: WorkloadTrace[];
  overload: boolean;
  summary?: string;
  vision?: VisionTrace;
}

export interface FoundryState {
  cpuCores: number;
  bus: boolean;
  ram: boolean;
  functions: boolean;
  dbBus: boolean;
  database: boolean;
  cpuVerified: boolean;
  gpuBus: boolean;
  gpu: boolean;
  realtime: boolean;
  visionBus: boolean;
  vision: boolean;
  framesProcessed: number;
  cyclesLeft: number;
  records: Record<string, number>;
  wavesSettled: number;
  gpuWavesTotal: number;
}

export function activeCycleBudget(state: Pick<FoundryState, 'cpuCores'>): number {
  return Math.max(1, Math.min(MAX_CPU_CORES, state.cpuCores)) * CYCLES_PER_CORE;
}

export function initialFoundry(): FoundryState {
  return {
    cpuCores: 1,
    bus: false,
    ram: false,
    functions: false,
    dbBus: false,
    database: false,
    cpuVerified: false,
    gpuBus: false,
    gpu: false,
    realtime: false,
    visionBus: false,
    vision: false,
    framesProcessed: 0,
    cyclesLeft: CYCLES_PER_CORE,
    records: {},
    wavesSettled: 0,
    gpuWavesTotal: 0,
  };
}

/**
 * Validated FoundryState preset for dev-mode direct Vision testing.
 * Keeps `visionBus` and `vision` off for V1 so the handshake gate itself stays testable.
 */
export function devVisionFoundry(opticOnline: boolean): FoundryState {
  return {
    cpuCores: MAX_CPU_CORES,
    bus: true,
    ram: true,
    functions: true,
    dbBus: true,
    database: true,
    cpuVerified: true,
    gpuBus: true,
    gpu: true,
    realtime: true,
    visionBus: opticOnline,
    vision: opticOnline,
    framesProcessed: 0,
    cyclesLeft: CPU_CYCLES,
    records: { 'audit-total': 1 },
    wavesSettled: 1,
    gpuWavesTotal: 4,
  };
}

function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function recordKey(key: unknown): key is string {
  return typeof key === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(key);
}

function validBaseFoundry(state: Partial<FoundryState>): boolean {
  const records = state.records;
  if (!records || typeof records !== 'object' || Array.isArray(records)) return false;
  const entries = Object.entries(records);
  if (!integer(state.cpuCores, 1, MAX_CPU_CORES)) return false;
  const budget = state.cpuCores * CYCLES_PER_CORE;
  return typeof state.bus === 'boolean' &&
    typeof state.ram === 'boolean' &&
    typeof state.functions === 'boolean' &&
    typeof state.dbBus === 'boolean' &&
    typeof state.database === 'boolean' &&
    typeof state.cpuVerified === 'boolean' &&
    typeof state.gpuBus === 'boolean' &&
    typeof state.gpu === 'boolean' &&
    typeof state.realtime === 'boolean' &&
    integer(state.cyclesLeft, 0, budget) &&
    integer(state.wavesSettled, 0, MAX_VALUE) &&
    integer(state.gpuWavesTotal, 0, MAX_VALUE) &&
    entries.length <= MAX_RECORDS &&
    entries.every(([key, amount]) => recordKey(key) && integer(amount, MIN_VALUE, MAX_VALUE));
}

export function validFoundry(value: unknown): value is FoundryState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const state = value as Partial<FoundryState>;
  return Object.keys(state).length === 17 &&
    validBaseFoundry(state) &&
    typeof state.visionBus === 'boolean' &&
    typeof state.vision === 'boolean' &&
    integer(state.framesProcessed, 0, MAX_VALUE);
}

/** Upgrade a strict v4 (14-key) FoundryState snapshot to v5 (17 keys), or return undefined if invalid. */
export function migrateFoundry(value: unknown): FoundryState | undefined {
  if (validFoundry(value)) return value;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const state = value as Partial<FoundryState>;
  if (Object.keys(state).length !== 14 || !validBaseFoundry(state)) return undefined;
  return {
    cpuCores: state.cpuCores!,
    bus: state.bus!,
    ram: state.ram!,
    functions: state.functions!,
    dbBus: state.dbBus!,
    database: state.database!,
    cpuVerified: state.cpuVerified!,
    gpuBus: state.gpuBus!,
    gpu: state.gpu!,
    realtime: state.realtime!,
    visionBus: false,
    vision: false,
    framesProcessed: 0,
    cyclesLeft: state.cyclesLeft!,
    records: { ...state.records! },
    wavesSettled: state.wavesSettled!,
    gpuWavesTotal: state.gpuWavesTotal!,
  };
}

export interface ProgramSession {
  foundry: FoundryState;
  cycleBudget: number;
  wokenCores: Set<number>;
  busBuffer: Map<number, number>;
  busTransfers: BusTrace[];
  cpuSteps: number;
  cpuPixelCycles: number;
  dbReads: number;
  dbWrites: number;
  gpuCalls: number;
  gpuItems: number;
  gpuWaves: number;
  gpuDispatchCycles: number;
  gpuUnsuitableCalls: number;
  gpuStencilCalls: number;
  gpuStencilWaves: number;
  visionCaptures: number;
  visionSeeds: number[];
}

export function startProgram(state: FoundryState): ProgramSession {
  const budget = activeCycleBudget(state);
  const wokenCores = new Set<number>();
  for (let core = 0; core < state.cpuCores; core++) wokenCores.add(core);
  return {
    foundry: {
      ...state,
      records: { ...state.records },
      cyclesLeft: budget,
    },
    cycleBudget: budget,
    wokenCores,
    busBuffer: new Map(),
    busTransfers: [],
    cpuSteps: 0,
    cpuPixelCycles: 0,
    dbReads: 0,
    dbWrites: 0,
    gpuCalls: 0,
    gpuItems: 0,
    gpuWaves: 0,
    gpuDispatchCycles: 0,
    gpuUnsuitableCalls: 0,
    gpuStencilCalls: 0,
    gpuStencilWaves: 0,
    visionCaptures: 0,
    visionSeeds: [],
  };
}

function spendCycles(session: ProgramSession, amount: number, reason: string) {
  const state = session.foundry;
  if (state.cyclesLeft < amount) {
    throw new Error(
      `CPU cycle budget exhausted (${session.cycleBudget - state.cyclesLeft}/${session.cycleBudget} used, needed ${amount} more for ${reason}). Offload large parallel batches to the GPU.`,
    );
  }
  state.cyclesLeft -= amount;
}

export function applyFoundryCall(session: ProgramSession, call: unknown): unknown {
  if (!Array.isArray(call) || typeof call[0] !== 'string') {
    throw new Error('Invalid system API call.');
  }
  const { foundry: state } = session;
  const [name, arg1, arg2, arg3, arg4] = call;

  switch (name) {
    case 'wakeCore': {
      if (call.length !== 2 || !integer(arg1, 1, MAX_CPU_CORES - 1)) {
        throw new Error('wakeCore expects a sleeping core ID: 1, 2, or 3 (Core 0 is already online).');
      }
      if (session.wokenCores.has(arg1)) {
        return state.cpuCores;
      }
      spendCycles(session, 1, `wakeCore(${arg1})`);
      session.wokenCores.add(arg1);
      state.cpuCores = Math.min(MAX_CPU_CORES, session.wokenCores.size);
      return state.cpuCores;
    }

    case 'configureBus': {
      if (state.cpuCores < MAX_CPU_CORES) {
        throw new Error('Unlock all 4 CPU cores in Mission 02 before initializing the System Bus ring.');
      }
      if (call.length !== 2 || !arg1 || typeof arg1 !== 'object' || Array.isArray(arg1)) {
        throw new Error('Bus contract violation: configureBus expects a BusConfig object.');
      }
      const cfg = arg1 as Partial<BusConfig>;
      if (cfg.addressBits !== 16) {
        throw new Error('Bus contract rejected: addressBits must be 16 to address the encircling RAM ring.');
      }
      if (cfg.dataBits !== 64) {
        throw new Error('Bus contract rejected: dataBits must be 64 to carry TypeScript 64-bit numbers.');
      }
      if (cfg.control !== 'rw') {
        throw new Error('Bus contract rejected: control channel must be "rw" (read/write).');
      }
      spendCycles(session, 1, 'System Bus ring initialization');
      state.bus = true;
      return { ok: true, addressBits: 16, dataBits: 64, control: 'rw' } satisfies BusStatus;
    }

    case 'busTransfer': {
      if (!state.bus) {
        throw new Error('System Bus ring is offline. Call configureBus first.');
      }
      if (call.length !== 2 || !arg1 || typeof arg1 !== 'object' || Array.isArray(arg1)) {
        throw new Error('Bus frame violation: busTransfer expects { address, op, data? }.');
      }
      const frame = arg1 as Partial<BusFrame>;
      if (!integer(frame.address, 0, 65_535)) {
        throw new Error('Bus frame rejected: address must be an integer in 0..65535 (16-bit).');
      }
      if (frame.op === 'WRITE') {
        if (!integer(frame.data, MIN_VALUE, MAX_VALUE)) {
          throw new Error('Bus frame rejected: WRITE requires an integer data value.');
        }
        spendCycles(session, 1, `Bus WRITE @${frame.address}`);
        session.busBuffer.set(frame.address, frame.data);
        session.busTransfers.push({ op: 'WRITE', address: frame.address, data: frame.data });
        return { ok: true, address: frame.address, op: 'WRITE', data: frame.data } satisfies BusAck;
      }
      if (frame.op === 'READ') {
        spendCycles(session, 1, `Bus READ @${frame.address}`);
        const value = session.busBuffer.get(frame.address) ?? 0;
        session.busTransfers.push({ op: 'READ', address: frame.address, data: value });
        return { ok: true, address: frame.address, op: 'READ', data: value } satisfies BusAck;
      }
      throw new Error('Bus frame rejected: op must be "READ" or "WRITE".');
    }

    case 'requestPort': {
      if (call.length !== 2 || !arg1 || typeof arg1 !== 'object' || Array.isArray(arg1)) {
        throw new Error('Boundary violation: requestPort expects a PortRequest object.');
      }
      const req = arg1 as Partial<PortRequest>;
      if (req.target !== 'database' && req.target !== 'gpu' && req.target !== 'vision') {
        throw new Error('Contract rejected: target must be "database", "gpu", or "vision".');
      }
      if (typeof req.voltage !== 'number' || !Number.isFinite(req.voltage) || req.voltage < 1 || req.voltage > 12) {
        throw new Error('Contract rejected: voltage must be within 1..12V.');
      }
      if (req.target === 'database') {
        if (req.protocol !== 2) {
          throw new Error('Contract rejected: database Storage Bus requires protocol 2.');
        }
        spendCycles(session, 1, 'Database Storage Bus port negotiation');
        state.dbBus = true;
        return { ok: true, target: 'database', protocol: 2 } satisfies PortAck;
      }
      if (req.target === 'gpu') {
        if (!state.database) {
          throw new Error('Bring the Database online before wiring the GPU PCIe Bus.');
        }
        if (req.protocol !== 4) {
          throw new Error('Contract rejected: GPU PCIe Bus requires protocol 4.');
        }
        spendCycles(session, 1, 'GPU PCIe Bus port negotiation');
        state.gpuBus = true;
        return { ok: true, target: 'gpu', protocol: 4 } satisfies PortAck;
      }
      if (!state.gpu || !state.realtime) {
        throw new Error('Complete Mission 10 (GPU + live scheduler) before opening the Vision Optic Bus.');
      }
      if (req.protocol !== VISION_PROTOCOL) {
        throw new Error(`Contract rejected: Vision Optic Bus requires protocol ${VISION_PROTOCOL}.`);
      }
      if (req.voltage !== 12) {
        throw new Error('Contract rejected: Vision Optic Bus requires regulated 12V power.');
      }
      spendCycles(session, 1, 'Vision Optic Bus port negotiation');
      state.visionBus = true;
      return { ok: true, target: 'vision', protocol: VISION_PROTOCOL } satisfies PortAck;
    }

    case 'dbGet': {
      if (!state.dbBus) {
        throw new Error('Database Storage Bus is offline. Call requestPort({ target: "database", protocol: 2, voltage }) first.');
      }
      if (call.length !== 2 || !recordKey(arg1)) {
        throw new Error('db.get expects a lowercase key (letters, digits, hyphens, max 32 chars).');
      }
      spendCycles(session, 1, `db.get("${arg1}")`);
      session.dbReads += 1;
      return Object.prototype.hasOwnProperty.call(state.records, arg1) ? state.records[arg1] : undefined;
    }

    case 'dbSet': {
      if (!state.dbBus) {
        throw new Error('Database Storage Bus is offline. Open the Storage Bus contract before writing.');
      }
      if (call.length !== 3 || !recordKey(arg1) || !integer(arg2, MIN_VALUE, MAX_VALUE)) {
        throw new Error('db.set expects (key, integer) within valid bounds.');
      }
      if (!Object.prototype.hasOwnProperty.call(state.records, arg1) && Object.keys(state.records).length >= MAX_RECORDS) {
        throw new Error(`Database record cap reached (${MAX_RECORDS}).`);
      }
      spendCycles(session, 1, `db.set("${arg1}")`);
      state.records[arg1] = arg2;
      state.database = true;
      session.dbWrites += 1;
      return arg2;
    }

    case 'dbKeys': {
      if (!state.dbBus) {
        throw new Error('Database Storage Bus is offline.');
      }
      spendCycles(session, 1, 'db.keys()');
      session.dbReads += 1;
      return Object.keys(state.records).sort();
    }

    case 'cpuCompute': {
      if (call.length !== 1 && call.length !== 2) {
        throw new Error('Invalid cpu.compute call.');
      }
      spendCycles(session, 1, 'cpu.compute');
      session.cpuSteps += 1;
      return true;
    }

    case 'cpuScan': {
      if (call.length !== 3 && call.length !== 4) {
        throw new Error('cpu.scan expects a valid Frame.');
      }
      const w = arg1;
      const h = arg2;
      if (!integer(w, 1, VISION_MAX_DIM) || !integer(h, 1, VISION_MAX_DIM)) {
        throw new Error(`cpu.scan frame dimensions must be 1..${VISION_MAX_DIM}.`);
      }
      const pixels = w * h;
      const cost = Math.ceil(pixels / CPU_PIXELS_PER_CYCLE);
      spendCycles(session, cost, `cpu.scan(${w}x${h} = ${pixels} px @ ${CPU_PIXELS_PER_CYCLE} px/cyc)`);
      session.cpuPixelCycles += cost;
      session.cpuSteps += cost;
      if (integer(arg3, 0, MAX_VALUE)) session.visionSeeds.push(arg3);
      return { pixels, cycles: cost };
    }

    case 'provision': {
      if (call.length !== 2 || (arg1 !== 'gpu' && arg1 !== 'vision')) {
        throw new Error('Available hardware to provision: "gpu", "vision".');
      }
      if (arg1 === 'gpu') {
        if (!state.gpuBus) {
          throw new Error('GPU PCIe Bus is offline. Open the GPU Bus with requestPort({ target: "gpu", protocol: 4, voltage: 12 }) first.');
        }
        if (state.gpu) return true;
        spendCycles(session, 1, 'GPU device provisioning over PCIe');
        state.gpu = true;
        return true;
      }
      if (!state.visionBus) {
        throw new Error(`Vision Optic Bus is offline. Open it with requestPort({ target: "vision", protocol: ${VISION_PROTOCOL}, voltage: 12 }) first.`);
      }
      if (state.vision) return true;
      spendCycles(session, 1, 'Optic Array provisioning over Vision Bus');
      state.vision = true;
      return true;
    }

    case 'visionCapture': {
      if (!state.vision) {
        throw new Error('Optic Array is offline. Open the Vision Bus and call provision("vision") before capturing frames.');
      }
      const seed = call.length === 1 ? 101 : arg1;
      if (!integer(seed, 0, MAX_VALUE)) {
        throw new Error('vision.capture seed must be a non-negative integer.');
      }
      spendCycles(session, 1, `vision.capture(seed=${seed})`);
      session.visionCaptures += 1;
      session.visionSeeds.push(seed);
      state.framesProcessed = Math.min(MAX_VALUE, state.framesProcessed + 1);
      return { seed };
    }

    case 'gpuDispatch': {
      if (!state.gpu) {
        throw new Error('GPU is offline. Open the GPU Bus and call provision("gpu") before dispatching parallel kernels.');
      }
      if (call.length !== 2 || !integer(arg1, 1, MAX_GPU_ITEMS)) {
        throw new Error(`gpu.map requires a non-empty array of 1 to ${MAX_GPU_ITEMS} numbers.`);
      }
      spendCycles(session, GPU_DISPATCH_CYCLES, 'GPU PCIe Bus transfer & kernel dispatch');
      const waves = Math.ceil(arg1 / GPU_LANES);
      session.gpuCalls += 1;
      session.gpuItems += arg1;
      session.gpuWaves += waves;
      session.gpuDispatchCycles += GPU_DISPATCH_CYCLES;
      if (arg1 < GPU_MIN_SUITABLE_BATCH) {
        session.gpuUnsuitableCalls += 1;
      }
      state.gpuWavesTotal = Math.min(MAX_VALUE, state.gpuWavesTotal + waves);
      return { waves, lanes: GPU_LANES, suitable: arg1 >= GPU_MIN_SUITABLE_BATCH };
    }

    case 'gpuStencil': {
      if (!state.gpu) {
        throw new Error('GPU is offline. Open the GPU Bus and call provision("gpu") before dispatching stencil kernels.');
      }
      const w = arg1;
      const h = arg2;
      const radius = arg3;
      if (!integer(w, 1, VISION_MAX_DIM) || !integer(h, 1, VISION_MAX_DIM) || radius !== 1) {
        throw new Error(`gpu.stencil expects frame dimensions 1..${VISION_MAX_DIM} and 3x3 radius 1.`);
      }
      const total = w * h;
      if (total > MAX_GPU_STENCIL_ITEMS) {
        throw new Error(`gpu.stencil supports up to ${MAX_GPU_STENCIL_ITEMS} pixels.`);
      }
      const cost = GPU_DISPATCH_CYCLES + GPU_HALO_CYCLES;
      spendCycles(session, cost, `gpu.stencil(${w}x${h} + halo transfer)`);
      const waves = Math.ceil(total / GPU_LANES);
      session.gpuCalls += 1;
      session.gpuStencilCalls += 1;
      session.gpuItems += total;
      session.gpuWaves += waves;
      session.gpuStencilWaves += waves;
      session.gpuDispatchCycles += cost;
      if (integer(arg4, 0, MAX_VALUE)) session.visionSeeds.push(arg4);
      state.gpuWavesTotal = Math.min(MAX_VALUE, state.gpuWavesTotal + waves);
      return { waves, lanes: GPU_LANES, haloCycles: GPU_HALO_CYCLES };
    }

    default:
      throw new Error(`Unknown system API call: ${name}`);
  }
}

export function generateLiveWave(waveNumber: number): Workload[] {
  const seed = (waveNumber * 2654435761) >>> 0;
  const pick = (offset: number, min: number, span: number) => min + (((seed >>> offset) ^ (waveNumber * 31 + offset)) % span);

  const smallLen = pick(0, 2, 2); // 2 or 3
  const smallValues = Array.from({ length: smallLen }, (_, i) => pick(i * 3 + 2, 2, 9));

  const seqLen = pick(6, 2, 2); // 2 or 3
  const seqDeltas = Array.from({ length: seqLen }, (_, i) => pick(i * 4 + 5, 1, 11) - 4);
  const seqSeed = pick(10, 10, 40);

  const batchLen = pick(12, 12, 13); // 12..24 parallel items (would overload 12-cycle 4-core CPU!)
  const batchValues = Array.from({ length: batchLen }, (_, i) => 1 + ((seed + i * 7 + waveNumber) % 9));

  const wave: Workload[] = [
    { id: `ctrl-${waveNumber}`, kind: 'small', values: smallValues },
    { id: `seq-${waveNumber}`, kind: 'sequential', seed: seqSeed, deltas: seqDeltas },
    { id: `audit-${waveNumber}`, kind: 'io', key: 'live-waves', delta: 1 },
    { id: `sensor-${waveNumber}`, kind: 'parallel-batch', values: batchValues },
  ];

  if (waveNumber % 2 === 0 && smallLen + seqLen <= 5) {
    wave.push({ id: `mini-${waveNumber}`, kind: 'parallel-batch', values: [pick(16, 2, 7), pick(20, 3, 7)] });
  }
  return wave;
}
