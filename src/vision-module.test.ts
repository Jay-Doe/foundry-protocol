import { describe, expect, test } from 'bun:test';
import {
  applyFoundryCall,
  CPU_PIXELS_PER_CYCLE,
  devVisionFoundry,
  initialFoundry,
  MAX_GPU_STENCIL_ITEMS,
  migrateFoundry,
  startProgram,
  validFoundry,
} from './foundry-core';
import { isVisionMission, missions, starterFiles, validProject } from './missions';
import { loadProjectFromStorage, normalizeProject, LEGACY_V4_STORAGE_KEY, STORAGE_KEY } from './project-state';
import { frameToRgba } from './vision-panel';
import { blobsScene, captureScene, contactScene, edgesScene, gradientScene, HIDDEN_SEEDS, VISIBLE_SEEDS } from './vision-scenes';
import { detectBlobsRef, histogram16, sobelFrame, thresholdFrame } from '../server/vision-verify';
import { runLocally } from '../server/runner';

const missionById = (id: string) => {
  const m = missions.find(item => item.id === id);
  if (!m) throw new Error(`Missing mission ${id}`);
  return m;
};

describe('vision contracts, migration & dev mode', () => {
  test('starter project stays well within workspace limits and includes all 7 vision missions', () => {
    const files = starterFiles();
    expect(validProject(files)).toBe(true);
    expect(missions.filter(isVisionMission)).toHaveLength(7);
  });

  test('validFoundry strictly validates v5 (17 keys) and migrateFoundry upgrades v4 (14 keys)', () => {
    const v5 = initialFoundry();
    expect(Object.keys(v5)).toHaveLength(17);
    expect(validFoundry(v5)).toBe(true);
    expect(validFoundry({ ...v5, vision: 'yes' })).toBe(false);

    const legacyV4 = {
      cpuCores: 4,
      bus: true,
      ram: true,
      functions: true,
      dbBus: true,
      database: true,
      cpuVerified: true,
      gpuBus: true,
      gpu: true,
      realtime: true,
      cyclesLeft: 12,
      records: { 'audit-total': 2 },
      wavesSettled: 3,
      gpuWavesTotal: 12,
    };
    expect(Object.keys(legacyV4)).toHaveLength(14);
    expect(validFoundry(legacyV4)).toBe(false);
    const migrated = migrateFoundry(legacyV4);
    expect(migrated).toBeDefined();
    expect(validFoundry(migrated)).toBe(true);
    expect(migrated!.visionBus).toBe(false);
    expect(migrated!.vision).toBe(false);
    expect(migrated!.framesProcessed).toBe(0);
    expect(migrateFoundry({ ...legacyV4, cpuCores: 99 })).toBeUndefined();

    // Storage migration path (v4 -> v5)
    const map = new Map<string, string>([
      [LEGACY_V4_STORAGE_KEY, JSON.stringify({ files: starterFiles(), completed: ['cpu-boot'], index: 1, foundry: legacyV4 })],
    ]);
    const store = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => { map.set(k, v); },
    };
    const loaded = loadProjectFromStorage(store, false);
    expect(loaded.foundry.vision).toBe(false);
    expect(loaded.completed).toEqual(['cpu-boot']);
    expect(map.has(STORAGE_KEY)).toBe(true);
  });

  test('normalizeProject clamps sequential access in prod and allows direct Vision jump in dev mode', () => {
    const raw = { files: starterFiles(), completed: [], index: 12, foundry: devVisionFoundry(true) };
    const prod = normalizeProject(raw, false);
    expect(prod.index).toBe(0);
    const dev = normalizeProject(raw, true);
    expect(dev.index).toBe(12);
    expect(missions[dev.index]?.id).toBe('vision-pixel-kernel');
  });

  test('scene generators are deterministic and visible/hidden seeds are disjoint', () => {
    expect(gradientScene(101)).toEqual(gradientScene(101));
    expect(edgesScene(511)).toEqual(edgesScene(511));
    expect(blobsScene(521)).toEqual(blobsScene(521));
    expect(contactScene(201)).toEqual(contactScene(201));

    const visible = new Set<number>([
      VISIBLE_SEEDS.optic,
      VISIBLE_SEEDS.histogram,
      ...VISIBLE_SEEDS.edges,
      ...VISIBLE_SEEDS.blobs,
      VISIBLE_SEEDS.stream,
      ...VISIBLE_SEEDS.contacts,
    ]);
    for (const s of [...HIDDEN_SEEDS.optic, ...HIDDEN_SEEDS.histogram, ...HIDDEN_SEEDS.edges, ...HIDDEN_SEEDS.blobs, ...HIDDEN_SEEDS.stream]) {
      expect(visible.has(s)).toBe(false);
    }
  });

  test('property checks: constant Sobel is zero, threshold idempotent, histogram sums to w*h, blob areas match foreground', () => {
    const constant = { width: 8, height: 8, pixels: Array(64).fill(117) };
    expect(sobelFrame(constant).pixels.every(v => v === 0)).toBe(true);

    const f = captureScene(102);
    const once = thresholdFrame(f, 128);
    const twice = thresholdFrame(once, 128);
    expect(twice.pixels).toEqual(once.pixels);

    const { histogram } = histogram16(f, 128);
    expect(histogram.reduce((a, b) => a + b, 0)).toBe(64);

    const { frame, boxes } = blobsScene(522);
    const fg = frame.pixels.filter(px => px >= 128).length;
    expect(boxes.reduce((a, b) => a + b.area, 0)).toBe(fg);
    expect(detectBlobsRef(frame, 128)).toEqual(boxes);
  });

  test('frameToRgba maps grayscale and edge highlight modes accurately', () => {
    const f = { width: 2, height: 1, pixels: [10, 200] };
    const gray = frameToRgba(f, 'grayscale');
    expect([...gray]).toEqual([10, 10, 10, 255, 200, 200, 200, 255]);
    const edge = frameToRgba(f, 'edge');
    expect([...edge]).toEqual([20, 21, 34, 255, 255, 139, 148, 255]);
  });
});

describe('vision core cost model & gating', () => {
  test('gates vision port behind M10, charges 8 px/cyc on cpu.scan, and overflows on double pass', () => {
    const fresh = startProgram(initialFoundry());
    expect(() => applyFoundryCall(fresh, ['requestPort', { target: 'vision', protocol: 6, voltage: 12 }])).toThrow(/Mission 10/);

    const preOptic = startProgram(devVisionFoundry(false));
    expect(() => applyFoundryCall(preOptic, ['provision', 'vision'])).toThrow(/Vision Optic Bus/);
    applyFoundryCall(preOptic, ['requestPort', { target: 'vision', protocol: 6, voltage: 12 }]);
    applyFoundryCall(preOptic, ['provision', 'vision']);
    expect(preOptic.foundry.visionBus).toBe(true);
    expect(preOptic.foundry.vision).toBe(true);
    applyFoundryCall(preOptic, ['visionCapture', 101]);
    expect(preOptic.foundry.framesProcessed).toBe(1);

    // CPU scan: 8x8 = 64 px -> 8 cycles; second pass needs 8 more -> overflows 12-cycle budget!
    expect(CPU_PIXELS_PER_CYCLE).toBe(8);
    const scanSession = startProgram(devVisionFoundry(true));
    applyFoundryCall(scanSession, ['cpuScan', 8, 8, 102]);
    expect(scanSession.cpuPixelCycles).toBe(8);
    expect(() => applyFoundryCall(scanSession, ['cpuScan', 8, 8, 102])).toThrow(/CPU cycle budget exhausted/);

    // Stencil bound check
    const stencilSession = startProgram(devVisionFoundry(true));
    applyFoundryCall(stencilSession, ['gpuStencil', 16, 16, 1, 201]);
    expect(stencilSession.gpuStencilWaves).toBe(MAX_GPU_STENCIL_ITEMS / 4);
    expect(() => applyFoundryCall(stencilSession, ['gpuStencil', 17, 16, 1, 201])).toThrow(/1..16/);
  });
});

describe('vision runner end-to-end verification (V1–V7)', () => {
  test('V1 passes reference solution and rejects hardcoded mean brightness', async () => {
    const files = starterFiles();
    files['src/optic.ts'] = [
      'import { provision, requestPort, vision, type Frame } from "./system.ts";',
      'requestPort({ target: "vision", protocol: 6, voltage: 12 });',
      'provision("vision");',
      'export const frame = vision.capture(101);',
      'export function meanBrightness(f: Frame): number {',
      '  let sum = 0;',
      '  for (let y = 0; y < f.height; y++) for (let x = 0; x < f.width; x++) sum += f.pixels[y * f.width + x]!;',
      '  return Math.round(sum / f.pixels.length);',
      '}',
    ].join('\n');
    const ok = await runLocally(missionById('vision-optic'), files, ['bun', 'run', './src/optic.ts'], devVisionFoundry(false));
    expect(ok.matched).toBe(true);
    expect(ok.foundry?.vision).toBe(true);
    expect(ok.telemetry?.vision?.frames).toHaveLength(3);

    files['src/optic.ts'] = files['src/optic.ts'].replace(/return Math\.round.*$/m, 'return 120;');
    const fail = await runLocally(missionById('vision-optic'), files, ['bun', 'run', './src/optic.ts'], devVisionFoundry(false));
    expect(fail.matched).toBe(false);
  });

  test('V2 passes single fused pass and overflows on double cpu.scan pass', async () => {
    const files = starterFiles();
    files['src/histogram.ts'] = [
      'import { cpu, vision, type Frame } from "./system.ts";',
      'export function analyzeCpu(f: Frame): { histogram: number[]; brightCount: number } {',
      '  const histogram = Array.from({ length: 16 }, () => 0);',
      '  let brightCount = 0;',
      '  cpu.scan(f, px => { histogram[Math.min(15, Math.floor(px / 16))]! += 1; if (px >= 128) brightCount += 1; });',
      '  return { histogram, brightCount };',
      '}',
      'export const report = analyzeCpu(vision.capture(102));',
    ].join('\n');
    const ok = await runLocally(missionById('vision-histogram'), files, ['bun', 'run', './src/histogram.ts'], devVisionFoundry(true));
    expect(ok.matched).toBe(true);
    expect(ok.telemetry?.vision?.cpuPixelCycles).toBe(8);

    files['src/histogram.ts'] += '\nexport const second = analyzeCpu(vision.capture(102));\n';
    const overflow = await runLocally(missionById('vision-histogram'), files, ['bun', 'run', './src/histogram.ts'], devVisionFoundry(true));
    expect(overflow.matched).toBe(false);
    expect(overflow.telemetry?.overload).toBe(true);
  });

  test('V3 passes GPU point kernel and V4 passes Sobel stencil while rejecting stateful kernel', async () => {
    const files = starterFiles();
    files['src/pixel-kernel.ts'] = [
      'import { gpu, vision } from "./system.ts";',
      'export const thresholdKernel = (px: number): number => px >= 128 ? 255 : 0;',
      'const frame = vision.capture(102);',
      'export const binary = gpu.map(frame.pixels, thresholdKernel);',
    ].join('\n');
    const v3 = await runLocally(missionById('vision-pixel-kernel'), files, ['bun', 'run', './src/pixel-kernel.ts'], devVisionFoundry(true));
    expect(v3.matched).toBe(true);
    expect(v3.telemetry?.gpuWaves).toBe(16);

    files['src/edges.ts'] = [
      'import { gpu, vision, type Window3x3 } from "./system.ts";',
      'export function sobelKernel([nw, n, ne, w, _c, e, sw, s, se]: Window3x3): number {',
      '  const gx = -nw + ne - 2 * w + 2 * e - sw + se;',
      '  const gy = -nw - 2 * n - ne + sw + 2 * s + se;',
      '  return Math.min(255, Math.round(Math.hypot(gx, gy)));',
      '}',
      'export const edges = gpu.stencil(vision.capture(103), sobelKernel);',
    ].join('\n');
    const v4 = await runLocally(missionById('vision-edges'), files, ['bun', 'run', './src/edges.ts'], devVisionFoundry(true));
    expect(v4.matched).toBe(true);
    expect(v4.telemetry?.vision?.gpuStencilWaves).toBe(16);

    files['src/edges.ts'] = [
      'import { gpu, vision, type Window3x3 } from "./system.ts";',
      'let acc = 0;',
      'export function sobelKernel(w: Window3x3): number { acc += 1; return w[4] + acc; }',
      'export const edges = gpu.stencil(vision.capture(103), sobelKernel);',
    ].join('\n');
    const impure = await runLocally(missionById('vision-edges'), files, ['bun', 'run', './src/edges.ts'], devVisionFoundry(true));
    expect(impure.matched).toBe(false);
    expect(impure.stderr).toMatch(/mutable state/);
  });

  test('V5 passes CPU BFS blobs and rejects unsuitable GPU calls', async () => {
    const files = starterFiles();
    files['src/blobs.ts'] = [
      'import { vision, type BlobBox, type Frame } from "./system.ts";',
      'export function findBlobs(frame: Frame, threshold = 128): BlobBox[] {',
      '  const { width, height, pixels } = frame;',
      '  const seen = new Uint8Array(width * height);',
      '  const out: BlobBox[] = [];',
      '  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {',
      '    const start = y * width + x;',
      '    if (seen[start] || pixels[start]! < threshold) continue;',
      '    const q: [number, number][] = [[x, y]]; seen[start] = 1;',
      '    let minX = x, maxX = x, minY = y, maxY = y, area = 0;',
      '    while (q.length) {',
      '      const [cx, cy] = q.shift()!; area++;',
      '      minX = Math.min(minX, cx); maxX = Math.max(maxX, cx); minY = Math.min(minY, cy); maxY = Math.max(maxY, cy);',
      '      for (const [nx, ny] of [[cx+1,cy],[cx-1,cy],[cx,cy+1],[cx,cy-1]] as const) {',
      '        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;',
      '        const idx = ny * width + nx;',
      '        if (!seen[idx] && pixels[idx]! >= threshold) { seen[idx] = 1; q.push([nx, ny]); }',
      '      }',
      '    }',
      '    out.push({ x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1, area });',
      '  }',
      '  return out.sort((a, b) => a.y - b.y || a.x - b.x);',
      '}',
      'export const detections = findBlobs(vision.capture(105), 128);',
    ].join('\n');
    const ok = await runLocally(missionById('vision-blobs'), files, ['bun', 'run', './src/blobs.ts'], devVisionFoundry(true));
    expect(ok.matched).toBe(true);
    expect(ok.telemetry?.vision?.detections?.length).toBeGreaterThanOrEqual(2);

    files['src/blobs.ts'] = 'import { gpu, vision } from "./system.ts";\ngpu.map(vision.capture(105).pixels, x => x);\nexport const findBlobs = () => [];\n';
    const badGpu = await runLocally(missionById('vision-blobs'), files, ['bun', 'run', './src/blobs.ts'], devVisionFoundry(true));
    expect(badGpu.matched).toBe(false);
    expect(badGpu.telemetry?.gpuUnsuitableCalls).toBeGreaterThan(0);
  });

  test('V6 verifies drop-oldest/drop-newest stream backpressure deterministically across 3 runs', async () => {
    const files = starterFiles();
    files['src/stream.ts'] = [
      'export type DropPolicy = "drop-oldest" | "drop-newest";',
      'export function enqueueFrame(queue: number[], item: number, capacity: number, policy: DropPolicy) {',
      '  if (queue.length < capacity) return { queue: [...queue, item], dropped: null };',
      '  return policy === "drop-oldest"',
      '    ? { queue: [...queue.slice(1), item], dropped: queue[0] ?? null }',
      '    : { queue: [...queue], dropped: item };',
      '}',
    ].join('\n');
    const results = [];
    for (let i = 0; i < 3; i++) {
      results.push(await runLocally(missionById('vision-stream'), files, ['bun', 'run', './src/stream.ts'], devVisionFoundry(true)));
    }
    for (const r of results) expect(r.matched).toBe(true);
    expect(results[0]!.telemetry?.vision?.queue).toEqual(results[1]!.telemetry?.vision?.queue);
    expect(results[1]!.telemetry?.vision?.queue).toEqual(results[2]!.telemetry?.vision?.queue);
  });

  test('V7 passes deterministic centroid classifier >= 90% and rejects Math.random()', async () => {
    const files = starterFiles();
    files['src/classify.ts'] = [
      'import type { BlobBox, ContactLabel, ContactSample, Frame } from "./system.ts";',
      'export interface Model { centroids: Record<ContactLabel, number[]> }',
      'const LABELS: readonly ContactLabel[] = ["debris", "drone", "intruder"];',
      'export function extractFeatures(frame: Frame, blob: BlobBox): number[] {',
      '  let bright = 0;',
      '  for (let y = blob.y; y < blob.y + blob.h; y++) for (let x = blob.x; x < blob.x + blob.w; x++) {',
      '    if ((frame.pixels[y * frame.width + x] ?? 0) >= 128) bright++;',
      '  }',
      '  return [blob.area / 30, (blob.w / Math.max(1, blob.h)) / 4, bright / Math.max(1, blob.w * blob.h)];',
      '}',
      'export function train(samples: ContactSample[]): Model {',
      '  const centroids = { debris: [0, 0, 0], drone: [0, 0, 0], intruder: [0, 0, 0] };',
      '  for (const label of LABELS) {',
      '    const group = samples.filter(s => s.label === label);',
      '    for (const s of group) {',
      '      const f = extractFeatures(s.frame, s.blob);',
      '      for (let i = 0; i < 3; i++) centroids[label][i]! += f[i]! / group.length;',
      '    }',
      '  }',
      '  return { centroids };',
      '}',
      'export function predict(model: Model, features: number[]): ContactLabel {',
      '  let best: ContactLabel = "debris", bestDist = Infinity;',
      '  for (const label of LABELS) {',
      '    const d = features.reduce((sum, v, i) => sum + (v - model.centroids[label][i]!) ** 2, 0);',
      '    if (d < bestDist) { bestDist = d; best = label; }',
      '  }',
      '  return best;',
      '}',
    ].join('\n');
    const ok = await runLocally(missionById('vision-classify'), files, ['bun', 'run', './src/classify.ts'], devVisionFoundry(true));
    expect(ok.matched).toBe(true);
    expect(ok.telemetry?.vision?.accuracy).toBeGreaterThanOrEqual(0.9);
    expect(ok.telemetry?.vision?.confusion).toHaveLength(3);

    files['src/classify.ts'] += '\n// ' + 'Math.random()\n';
    const rand = await runLocally(missionById('vision-classify'), files, ['bun', 'run', './src/classify.ts'], devVisionFoundry(true));
    expect(rand.matched).toBe(false);
    expect(rand.stdout).toMatch(/Determinism violation/);
  });
});
