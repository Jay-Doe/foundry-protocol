import type { BlobBox, ContactLabel, Frame, Window3x3 } from './foundry-core';

/** Disjoint seed pools: visible seeds populate UI previews/starters; hidden seeds verify gates. */
export const VISIBLE_SEEDS = {
  optic: 101,
  histogram: 102,
  edges: [103, 104] as const,
  blobs: [105, 106] as const,
  stream: 107,
  contacts: [201, 202, 203, 204, 205, 206] as const,
} as const;

export const HIDDEN_SEEDS = {
  optic: [501, 502] as const,
  histogram: [503, 504] as const,
  edges: [511, 512, 513, 514, 515] as const,
  blobs: [521, 522, 523, 524] as const,
  stream: [601, 602, 603, 604, 605, 606, 607, 608, 609, 610, 611, 612, 613, 614, 615, 616, 617, 618, 619, 620] as const,
} as const;

export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampU8(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

export function sampleWindow3x3(frame: Frame, x: number, y: number): Window3x3 {
  const at = (cx: number, cy: number) => {
    const sx = Math.max(0, Math.min(frame.width - 1, cx));
    const sy = Math.max(0, Math.min(frame.height - 1, cy));
    return frame.pixels[sy * frame.width + sx] ?? 0;
  };
  return [
    at(x - 1, y - 1), at(x, y - 1), at(x + 1, y - 1),
    at(x - 1, y),     at(x, y),     at(x + 1, y),
    at(x - 1, y + 1), at(x, y + 1), at(x + 1, y + 1),
  ];
}

export function gradientScene(seed: number, size = 8): Frame {
  const rng = mulberry32(seed);
  const flipX = rng() > 0.5;
  const base = Math.floor(rng() * 32);
  const pixels: number[] = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const gx = flipX ? size - 1 - x : x;
      const val = base + (gx / (size - 1)) * 140 + (y / (size - 1)) * 75 + (rng() - 0.5) * 12;
      pixels.push(clampU8(val));
    }
  }
  return { width: size, height: size, pixels, seed };
}

export function noiseScene(seed: number, sigma = 18, size = 8): Frame {
  const rng = mulberry32(seed);
  const base = 90 + Math.floor(rng() * 60);
  const pixels: number[] = [];
  for (let i = 0; i < size * size; i++) {
    const u = (rng() + rng() + rng()) / 3 - 0.5;
    pixels.push(clampU8(base + u * sigma * 4));
  }
  return { width: size, height: size, pixels, seed };
}

export function edgesScene(seed: number, size = 8): { frame: Frame; verticalX: number; horizontalY: number } {
  const rng = mulberry32(seed);
  const verticalX = 2 + Math.floor(rng() * (size - 4));
  const horizontalY = 2 + Math.floor(rng() * (size - 4));
  const mode = Math.floor(rng() * 3); // 0 vertical, 1 horizontal, 2 L-corner box
  const low = 24 + Math.floor(rng() * 24);
  const high = 195 + Math.floor(rng() * 45);
  const pixels: number[] = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const on = mode === 0
        ? x >= verticalX
        : mode === 1
          ? y >= horizontalY
          : x >= verticalX && y >= horizontalY;
      pixels.push(on ? high : low);
    }
  }
  return { frame: { width: size, height: size, pixels, seed }, verticalX, horizontalY };
}

export function blobsScene(seed: number, count?: number, size = 8): { frame: Frame; boxes: BlobBox[] } {
  const rng = mulberry32(seed);
  const targetCount = count ?? (2 + Math.floor(rng() * 2));
  const pixels = Array.from({ length: size * size }, () => clampU8(12 + rng() * 28));
  const boxes: BlobBox[] = [];

  for (let attempt = 0; attempt < 40 && boxes.length < targetCount; attempt++) {
    const w = 1 + Math.floor(rng() * 2);
    const h = 1 + Math.floor(rng() * 2);
    const x = Math.floor(rng() * (size - w));
    const y = Math.floor(rng() * (size - h));
    // Require 1-cell dark border separating blobs (8-neighborhood safe for 4-connected BFS).
    const collides = boxes.some(b =>
      x <= b.x + b.w && x + w >= b.x - 1 &&
      y <= b.y + b.h && y + h >= b.y - 1,
    );
    if (collides) continue;
    let area = 0;
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        pixels[(y + dy) * size + (x + dx)] = clampU8(185 + rng() * 65);
        area += 1;
      }
    }
    boxes.push({ x, y, w, h, area });
  }

  // Sort deterministically by top-left scan order.
  boxes.sort((a, b) => a.y - b.y || a.x - b.x);
  return { frame: { width: size, height: size, pixels, seed }, boxes };
}

/**
 * Deterministic 16x16 contact generator with realistic intra-class variation & slight overlap:
 * - debris: compact irregular low-area clump (low aspect, moderate brightness)
 * - drone: wide horizontal silhouette with dark notch / twin rotors (high aspect, medium-high edge density)
 * - intruder: tall vertical high-area high-contrast chassis (high area & high edge density)
 */
export function contactScene(seed: number, forcedLabel?: ContactLabel): {
  frame: Frame;
  blob: BlobBox;
  label: ContactLabel;
} {
  const size = 16;
  const rng = mulberry32(seed);
  const labels: readonly ContactLabel[] = ['debris', 'drone', 'intruder'];
  const label = forcedLabel ?? labels[Math.floor(rng() * 3)]!;
  const pixels = Array.from({ length: size * size }, () => clampU8(10 + rng() * 24));

  let w = 2;
  let h = 2;
  let hollowCenter = false;
  let notch = false;

  if (label === 'debris') {
    w = 2 + Math.floor(rng() * 2); // 2..3
    h = 2 + Math.floor(rng() * 2); // 2..3
  } else if (label === 'drone') {
    w = 7 + Math.floor(rng() * 3); // 7..9
    h = 2 + Math.floor(rng() * 2); // 2..3
    notch = rng() > 0.15;
  } else {
    w = 4 + Math.floor(rng() * 2); // 4..5
    h = 7 + Math.floor(rng() * 3); // 7..9
    hollowCenter = rng() > 0.25;
  }

  const x = Math.max(1, Math.min(size - w - 1, 1 + Math.floor(rng() * (size - w - 1))));
  const y = Math.max(1, Math.min(size - h - 1, 1 + Math.floor(rng() * (size - h - 1))));
  let area = 0;

  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      if (notch && dy === 0 && dx === Math.floor(w / 2)) continue;
      if (hollowCenter && dy >= 2 && dy < h - 2 && dx >= 1 && dx < w - 1) continue;
      // Small deterministic dropout creates realistic boundary jitter without destroying separability.
      if (rng() < 0.06 && (dx === w - 1 && dy === h - 1)) continue;
      pixels[(y + dy) * size + (x + dx)] = clampU8(190 + rng() * 60);
      area += 1;
    }
  }
  if (area === 0) {
    pixels[y * size + x] = 220;
    area = 1;
  }

  return {
    frame: { width: size, height: size, pixels, seed },
    blob: { x, y, w, h, area, label },
    label,
  };
}

/** Canonical scene lookup used by `vision.capture(seed)` inside the child runtime. */
export function captureScene(seed: number): Frame {
  if (seed >= 200 && seed < 400) return contactScene(seed).frame;
  if (seed >= 520 && seed < 540) return blobsScene(seed).frame;
  if (seed >= 510 && seed < 520) return edgesScene(seed).frame;
  if (seed === 103 || seed === 104) return edgesScene(seed).frame;
  if (seed === 105 || seed === 106) return blobsScene(seed).frame;
  if (seed === 107 || (seed >= 600 && seed < 700)) return blobsScene(seed, 2).frame;
  if (seed === 102 || seed === 503 || seed === 504) return gradientScene(seed);
  return gradientScene(seed);
}

export function renderAsciiFrame(frame: Frame): string {
  const ramp = ' .:-=+*#%@';
  const rows: string[] = [];
  for (let y = 0; y < frame.height; y++) {
    let row = '';
    for (let x = 0; x < frame.width; x++) {
      const px = frame.pixels[y * frame.width + x] ?? 0;
      const idx = Math.max(0, Math.min(ramp.length - 1, Math.floor((px / 256) * ramp.length)));
      row += ramp[idx]! + ramp[idx]!;
    }
    rows.push(row);
  }
  return rows.join('\n');
}
