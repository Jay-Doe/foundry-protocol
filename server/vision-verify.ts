import type { BlobBox, ContactLabel, Frame } from '../src/foundry-core';
import { sampleWindow3x3 } from '../src/vision-scenes';

export const CONTACT_LABELS: readonly ContactLabel[] = ['debris', 'drone', 'intruder'];

export function meanBrightness(frame: Frame): number {
  const sum = frame.pixels.reduce((acc, px) => acc + px, 0);
  return Math.round(sum / frame.pixels.length);
}

export function histogram16(frame: Frame, threshold = 128): { histogram: number[]; brightCount: number } {
  const histogram = Array.from({ length: 16 }, () => 0);
  let brightCount = 0;
  for (const px of frame.pixels) {
    const bin = Math.max(0, Math.min(15, Math.floor(px / 16)));
    histogram[bin]! += 1;
    if (px >= threshold) brightCount += 1;
  }
  return { histogram, brightCount };
}

export function thresholdFrame(frame: Frame, threshold = 128): Frame {
  return {
    width: frame.width,
    height: frame.height,
    pixels: frame.pixels.map(px => (px >= threshold ? 255 : 0)),
    seed: frame.seed,
  };
}

export function sobelValue(w: readonly number[]): number {
  const gx = -w[0]! + w[2]! - 2 * w[3]! + 2 * w[5]! - w[6]! + w[8]!;
  const gy = -w[0]! - 2 * w[1]! - w[2]! + w[6]! + 2 * w[7]! + w[8]!;
  return Math.min(255, Math.round(Math.hypot(gx, gy)));
}

export function sobelFrame(frame: Frame): Frame {
  const pixels: number[] = [];
  for (let y = 0; y < frame.height; y++) {
    for (let x = 0; x < frame.width; x++) {
      pixels.push(sobelValue(sampleWindow3x3(frame, x, y)));
    }
  }
  return { width: frame.width, height: frame.height, pixels, seed: frame.seed };
}

export function detectBlobsRef(frame: Frame, threshold = 128): BlobBox[] {
  const { width, height, pixels } = frame;
  const visited = new Uint8Array(width * height);
  const boxes: BlobBox[] = [];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const startIdx = y * width + x;
      if (visited[startIdx] || (pixels[startIdx] ?? 0) < threshold) continue;
      const queue: [number, number][] = [[x, y]];
      visited[startIdx] = 1;
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let area = 0;

      while (queue.length > 0) {
        const [cx, cy] = queue.shift()!;
        area += 1;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]] as const) {
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const nIdx = ny * width + nx;
          if (!visited[nIdx] && (pixels[nIdx] ?? 0) >= threshold) {
            visited[nIdx] = 1;
            queue.push([nx, ny]);
          }
        }
      }
      boxes.push({ x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1, area });
    }
  }

  return boxes.sort((a, b) => a.y - b.y || a.x - b.x);
}

export function boxesMatch(actual: unknown, expected: BlobBox[]): boolean {
  if (!Array.isArray(actual) || actual.length !== expected.length) return false;
  const sorted = [...actual].sort((a, b) => (a?.y ?? 0) - (b?.y ?? 0) || (a?.x ?? 0) - (b?.x ?? 0));
  return expected.every((exp, i) => {
    const got = sorted[i] as Partial<BlobBox> | undefined;
    return got &&
      got.x === exp.x &&
      got.y === exp.y &&
      got.w === exp.w &&
      got.h === exp.h &&
      got.area === exp.area;
  });
}

export function simulateStream(
  enqueueFn: (queue: number[], item: number, capacity: number, policy: 'drop-oldest' | 'drop-newest') => { queue: number[]; dropped: number | null },
  seeds: readonly number[],
  capacity: number,
  policy: 'drop-oldest' | 'drop-newest',
  bursty: boolean,
): { processed: number[]; dropped: number; queueMax: number; p95LatencyMs: number } {
  let queue: { seed: number; arrivedAt: number }[] = [];
  const processed: number[] = [];
  const latencies: number[] = [];
  let dropped = 0;
  let queueMax = 0;
  let tick = 0;
  let cursor = 0;

  while (cursor < seeds.length || queue.length > 0) {
    tick += 100; // 10 fps = 100 ms per frame step
    const arrivals = bursty && tick === 200 ? 6 : bursty && tick === 400 ? 5 : 1;
    for (let i = 0; i < arrivals && cursor < seeds.length; i++) {
      const incoming = seeds[cursor++]!;
      const res = enqueueFn(queue.map(entry => entry.seed), incoming, capacity, policy);
      if (!res || !Array.isArray(res.queue) || res.queue.length > capacity) {
        queueMax = Math.max(queueMax, res?.queue?.length ?? capacity + 1);
        return { processed, dropped, queueMax, p95LatencyMs: 9999 };
      }
      const nextQueue = res.queue.map(seed => {
        const existing = queue.find(entry => entry.seed === seed);
        return existing ?? { seed, arrivedAt: tick };
      });
      queue = nextQueue;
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
  const p95Idx = latencies.length === 0 ? 0 : Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95));
  return { processed, dropped, queueMax, p95LatencyMs: latencies[p95Idx] ?? 0 };
}

export function buildConfusionMatrix(pairs: { expected: ContactLabel; predicted: ContactLabel }[]): {
  matrix: number[][];
  accuracy: number;
} {
  const matrix = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  let correct = 0;
  for (const { expected, predicted } of pairs) {
    const r = CONTACT_LABELS.indexOf(expected);
    const c = CONTACT_LABELS.indexOf(predicted);
    if (r >= 0 && c >= 0) {
      matrix[r]![c]! += 1;
      if (r === c) correct += 1;
    }
  }
  return {
    matrix,
    accuracy: pairs.length === 0 ? 0 : correct / pairs.length,
  };
}
