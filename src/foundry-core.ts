export const CYCLES_PER_CORE = 3;
export const MAX_CPU_CORES = 4;
export const CPU_CYCLES = CYCLES_PER_CORE * MAX_CPU_CORES;
export const GPU_LANES = 4;
export const GPU_DISPATCH_CYCLES = 2;
export const GPU_MIN_SUITABLE_BATCH = 4;

const MAX_VALUE = 1_000_000;
const MIN_VALUE = -1_000_000;
const MAX_RECORDS = 32;
const MAX_GPU_ITEMS = 64;

export type HardwareTarget = 'database' | 'gpu';
export type BusOp = 'READ' | 'WRITE';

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
  | { id: string; kind: 'parallel-batch'; values: number[] };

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
  target: 'cpu' | 'gpu' | 'cpu+db' | 'none';
  items: number;
  cpuCycles: number;
  gpuWaves: number;
  suitable: boolean;
  output: number;
  expected: number;
  ok: boolean;
  note?: string;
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
    cyclesLeft: CYCLES_PER_CORE,
    records: {},
    wavesSettled: 0,
    gpuWavesTotal: 0,
  };
}

function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function recordKey(key: unknown): key is string {
  return typeof key === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(key);
}

export function validFoundry(value: unknown): value is FoundryState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const state = value as Partial<FoundryState>;
  const records = state.records;
  if (!records || typeof records !== 'object' || Array.isArray(records)) return false;
  const entries = Object.entries(records);
  if (!integer(state.cpuCores, 1, MAX_CPU_CORES)) return false;
  const budget = state.cpuCores * CYCLES_PER_CORE;
  return Object.keys(state).length === 14 &&
    typeof state.bus === 'boolean' &&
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

export interface ProgramSession {
  foundry: FoundryState;
  cycleBudget: number;
  wokenCores: Set<number>;
  busBuffer: Map<number, number>;
  busTransfers: BusTrace[];
  cpuSteps: number;
  dbReads: number;
  dbWrites: number;
  gpuCalls: number;
  gpuItems: number;
  gpuWaves: number;
  gpuDispatchCycles: number;
  gpuUnsuitableCalls: number;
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
    dbReads: 0,
    dbWrites: 0,
    gpuCalls: 0,
    gpuItems: 0,
    gpuWaves: 0,
    gpuDispatchCycles: 0,
    gpuUnsuitableCalls: 0,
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
  const [name, arg1, arg2] = call;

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
        throw new Error('System Bus ring is offline. Call configureBus(...) before transferring frames.');
      }
      if (call.length !== 2 || !arg1 || typeof arg1 !== 'object' || Array.isArray(arg1)) {
        throw new Error('Bus contract violation: busTransfer expects a BusFrame object.');
      }
      const frame = arg1 as Partial<BusFrame>;
      if (!integer(frame.address, 0, 255)) {
        throw new Error('Bus contract rejected: address must be an integer from 0 to 255.');
      }
      if (frame.op !== 'READ' && frame.op !== 'WRITE') {
        throw new Error('Bus contract rejected: op must be "READ" or "WRITE".');
      }
      spendCycles(session, 1, `bus ${frame.op} 0x${frame.address.toString(16).padStart(2, '0')}`);
      if (frame.op === 'WRITE') {
        if (!integer(frame.data, MIN_VALUE, MAX_VALUE)) {
          throw new Error(`Bus WRITE requires an integer data payload between ${MIN_VALUE} and ${MAX_VALUE}.`);
        }
        session.busBuffer.set(frame.address, frame.data);
        session.busTransfers.push({ op: 'WRITE', address: frame.address, data: frame.data });
        return { ok: true, address: frame.address, op: 'WRITE', data: frame.data } satisfies BusAck;
      }
      const value = session.busBuffer.get(frame.address) ?? 0;
      session.busTransfers.push({ op: 'READ', address: frame.address, data: value });
      return { ok: true, address: frame.address, op: 'READ', data: value } satisfies BusAck;
    }

    case 'requestPort': {
      if (!state.functions) {
        throw new Error('Complete Mission 05 (Functions) before opening external API ports off the System Bus.');
      }
      if (call.length !== 2 || !arg1 || typeof arg1 !== 'object' || Array.isArray(arg1)) {
        throw new Error('Boundary contract violation: requestPort expects a PortRequest object.');
      }
      const req = arg1 as Partial<PortRequest>;
      if (req.target !== 'database' && req.target !== 'gpu') {
        throw new Error('Boundary contract rejected: target must be "database" or "gpu".');
      }
      if (!integer(req.voltage, 1, 12)) {
        throw new Error('Boundary contract rejected: voltage must be a whole number from 1 to 12.');
      }
      if (req.target === 'database') {
        if (req.protocol !== 2) {
          throw new Error('Boundary contract rejected: database Storage Bus requires protocol 2.');
        }
        spendCycles(session, 1, 'Storage Bus handshake');
        state.dbBus = true;
        return { ok: true, target: 'database', protocol: 2 } satisfies PortAck;
      }
      if (!state.database || !state.cpuVerified) {
        throw new Error('Engineering gate locked: verify Database persistence and sequential CPU workloads before opening the GPU PCIe Bus.');
      }
      if (req.protocol !== 4) {
        throw new Error('Boundary contract rejected: GPU PCIe Bus requires protocol 4.');
      }
      spendCycles(session, 1, 'GPU PCIe Bus handshake');
      state.gpuBus = true;
      return { ok: true, target: 'gpu', protocol: 4 } satisfies PortAck;
    }

    case 'dbGet': {
      if (!state.dbBus) {
        throw new Error('Database Storage Bus is offline. Cross the boundary contract in Mission 06 first.');
      }
      if (call.length !== 2 || !recordKey(arg1)) {
        throw new Error('Database key must be lowercase letters, digits, or hyphens (1–32 chars, starting with a letter).');
      }
      spendCycles(session, 1, `db.get("${arg1}")`);
      session.dbReads += 1;
      return Object.hasOwn(state.records, arg1) ? state.records[arg1] : undefined;
    }

    case 'dbSet': {
      if (!state.dbBus) {
        throw new Error('Database Storage Bus is offline. Cross the boundary contract in Mission 06 first.');
      }
      if (call.length !== 3 || !recordKey(arg1)) {
        throw new Error('Database key must be lowercase letters, digits, or hyphens (1–32 chars, starting with a letter).');
      }
      if (!integer(arg2, MIN_VALUE, MAX_VALUE)) {
        throw new Error(`Database value must be a whole number between ${MIN_VALUE} and ${MAX_VALUE}.`);
      }
      if (!Object.hasOwn(state.records, arg1) && Object.keys(state.records).length >= MAX_RECORDS) {
        throw new Error(`Database capacity reached (${MAX_RECORDS} keys).`);
      }
      spendCycles(session, 1, `db.set("${arg1}")`);
      session.dbWrites += 1;
      state.records[arg1] = arg2;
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

    case 'provision': {
      if (call.length !== 2 || arg1 !== 'gpu') {
        throw new Error('Available hardware to provision: "gpu".');
      }
      if (!state.gpuBus) {
        throw new Error('GPU PCIe Bus is offline. Open the GPU Bus with requestPort({ target: "gpu", protocol: 4, voltage: 12 }) first.');
      }
      if (state.gpu) return true;
      spendCycles(session, 1, 'GPU device provisioning over PCIe');
      state.gpu = true;
      return true;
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
