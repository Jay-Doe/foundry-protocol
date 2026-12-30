import { readFileSync } from 'node:fs';
import {
  applyFoundryCall,
  startProgram,
  type BlobBox,
  type BusAck,
  type BusConfig,
  type BusFrame,
  type BusOp,
  type BusStatus,
  type ContactLabel,
  type ContactSample,
  type FoundryState,
  type Frame,
  type HardwareTarget,
  type PortAck,
  type PortRequest,
  type Window3x3,
  type Workload,
} from './foundry-core';
import { captureScene, sampleWindow3x3 } from './vision-scenes';

export type {
  BlobBox,
  BusAck,
  BusConfig,
  BusFrame,
  BusOp,
  BusStatus,
  ContactLabel,
  ContactSample,
  Frame,
  HardwareTarget,
  PortAck,
  PortRequest,
  Window3x3,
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

export const provision = (device: 'gpu' | 'vision'): boolean => {
  assertHostContext('provision');
  return call(['provision', device]) as boolean;
};

export const cpu = {
  compute<T>(fn: () => T): T {
    assertHostContext('cpu.compute');
    if (typeof fn !== 'function') {
      throw new Error('cpu.compute expects a callback function, e.g. () => balance + delta).');
    }
    call(['cpuCompute']);
    return fn();
  },
  scan(frame: Frame, fn: (px: number, x: number, y: number) => void): void {
    assertHostContext('cpu.scan');
    if (!frame || !Array.isArray(frame.pixels) || frame.pixels.length !== frame.width * frame.height) {
      throw new Error('cpu.scan expects a valid Frame ({ width, height, pixels }).');
    }
    if (typeof fn !== 'function') {
      throw new Error('cpu.scan expects a callback: (px, x, y) => void.');
    }
    call(['cpuScan', frame.width, frame.height, frame.seed ?? 0]);
    for (let y = 0; y < frame.height; y++) {
      for (let x = 0; x < frame.width; x++) {
        fn(frame.pixels[y * frame.width + x]!, x, y);
      }
    }
  },
};

export const vision = {
  capture(seed = 101): Frame {
    assertHostContext('vision.capture');
    const override = Number(process.env.FOUNDRY_PROBE_SEED);
    const effective = Number.isInteger(override) && override >= 0 ? override : seed;
    call(['visionCapture', effective]);
    return captureScene(effective);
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
  stencil(frame: Frame, kernel: (window: Window3x3) => number): Frame {
    assertHostContext('gpu.stencil');
    if (!frame || !Array.isArray(frame.pixels) || frame.pixels.length !== frame.width * frame.height) {
      throw new Error('gpu.stencil expects a valid Frame ({ width, height, pixels }).');
    }
    if (typeof kernel !== 'function') {
      throw new Error('gpu.stencil expects a pure kernel function: (window: Window3x3) => number.');
    }
    call(['gpuStencil', frame.width, frame.height, 1, frame.seed ?? 0]);
    inGpuKernel = true;
    try {
      const output = new Array<number>(frame.width * frame.height);
      for (let y = 0; y < frame.height; y++) {
        for (let x = 0; x < frame.width; x++) {
          const result = kernel(sampleWindow3x3(frame, x, y));
          if (typeof result !== 'number' || !Number.isFinite(result)) {
            throw new Error('GPU Kernel Contract Violation: stencil kernel must return a finite number.');
          }
          output[y * frame.width + x] = result;
        }
      }
      const probe = kernel(sampleWindow3x3(frame, 0, 0));
      if (probe !== output[0]) {
        throw new Error(
          'GPU Kernel Contract Violation: stencil kernel depends on external mutable state. Keep VRAM kernels pure.',
        );
      }
      return { width: frame.width, height: frame.height, pixels: output, seed: frame.seed };
    } finally {
      inGpuKernel = false;
    }
  },
};
