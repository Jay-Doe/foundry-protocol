import { readFileSync } from 'node:fs';
import {
  applyFoundryCall,
  startProgram,
  type BusAck,
  type BusConfig,
  type BusFrame,
  type BusOp,
  type BusStatus,
  type FoundryState,
  type HardwareTarget,
  type PortAck,
  type PortRequest,
  type Workload,
} from './foundry-core';

export type {
  BusAck,
  BusConfig,
  BusFrame,
  BusOp,
  BusStatus,
  HardwareTarget,
  PortAck,
  PortRequest,
  Workload,
};

const statePath = process.env.FOUNDRY_STATE_PATH ?? '.foundry/state.json';
const initial = JSON.parse(readFileSync(statePath, 'utf8')) as FoundryState;
const session = startProgram(initial);
let inGpuKernel = false;

function assertHostContext(operation: string) {
  if (inGpuKernel) {
    throw new Error(
      `GPU Kernel Contract Violation: ${operation} cannot run inside a GPU kernel. VRAM kernels must be pure math with no I/O or host calls.`,
    );
  }
}

function call(args: unknown[]) {
  const result = applyFoundryCall(session, args);
  process.stdout.write(`\x1eFOUNDRY ${JSON.stringify(args)}\x1f`);
  return result;
}

export const wakeCore = (coreId: 1 | 2 | 3): number => {
  assertHostContext('wakeCore');
  return call(['wakeCore', coreId]) as number;
};

export const configureBus = (config: BusConfig): BusStatus => {
  assertHostContext('configureBus');
  return call(['configureBus', config]) as BusStatus;
};

export const busTransfer = (frame: BusFrame): BusAck => {
  assertHostContext('busTransfer');
  return call(['busTransfer', frame]) as BusAck;
};

export const requestPort = (request: PortRequest): PortAck => {
  assertHostContext('requestPort');
  return call(['requestPort', request]) as PortAck;
};

export const provision = (device: 'gpu'): boolean => {
  assertHostContext('provision');
  return call(['provision', device]) as boolean;
};

export const cpu = {
  compute<T>(fn: () => T): T {
    assertHostContext('cpu.compute');
    if (typeof fn !== 'function') {
      throw new Error('cpu.compute expects a function, e.g. cpu.compute(() => balance + delta).');
    }
    call(['cpuCompute']);
    return fn();
  },
};

export const db = {
  get(key: string): number | undefined {
    assertHostContext('db.get');
    return call(['dbGet', key]) as number | undefined;
  },
  set(key: string, value: number): number {
    assertHostContext('dbSet');
    return call(['dbSet', key, value]) as number;
  },
  keys(): string[] {
    assertHostContext('dbKeys');
    return call(['dbKeys']) as string[];
  },
};

export const gpu = {
  map(values: readonly number[], kernel: (sample: number) => number): number[] {
    assertHostContext('gpu.map');
    if (!Array.isArray(values) || values.length === 0 || !values.every(v => typeof v === 'number' && Number.isFinite(v))) {
      throw new Error('gpu.map expects a non-empty array of finite numbers.');
    }
    if (typeof kernel !== 'function') {
      throw new Error('gpu.map expects a pure kernel function: (sample: number) => number.');
    }
    call(['gpuDispatch', values.length]);
    inGpuKernel = true;
    try {
      const output = new Array<number>(values.length);
      for (let i = 0; i < values.length; i++) {
        const result = kernel(values[i]!);
        if (typeof result !== 'number' || !Number.isFinite(result)) {
          throw new Error('GPU Kernel Contract Violation: kernel must return a finite number for every element.');
        }
        output[i] = result;
      }
      const probe = kernel(values[0]!);
      if (probe !== output[0]) {
        throw new Error(
          'GPU Kernel Contract Violation: kernel depends on external mutable state. Parallel lanes cannot share sequential state — run sequential chains on the CPU.',
        );
      }
      return output;
    } finally {
      inGpuKernel = false;
    }
  },
};
