// Shared isometric tile grid driving Node 0's concentric rings, scattered peer nodes,
// distributed-systems facilities, network trunk routes, and map overlays.
export const tileSize = 1.5;
export const pitch = 25 / Math.hypot(25, 30);
export const zone = { width: 58, height: 34 };

export function mapPoint(column: number, row: number) {
  return {
    x: (.8 * column - .6 * row) * tileSize,
    y: (.6 * column + .8 * row) * tileSize * pitch,
  };
}

function site(column: number, row: number, markerDepth: number) {
  return { column, row, markerDepth, ...mapPoint(column, row) };
}

export const factorySites = {
  // Node 0 concentric layout: 4-core CPU center -> encircling System Bus -> encircling RAM -> outer buses & peripherals.
  cpu: site(0, 0, 1.3),
  bus: site(2, 0, 0.8),
  ram: site(-2, -2, 0.9),
  database: site(1, -4, 1.2),
  gpuBus: site(0, 3, 0.55),
  gpu: site(-1, 4, 1.1),
  camera: site(4, 0, 0.9),

  // Scattered peer compute nodes (same concentric CPU + Bus + RAM + DB/GPU layout, unlocked via Networking & Distributed Systems).
  node1: site(-12, -3, 1.0),
  node2: site(12, -5, 1.0),
  node3: site(-4, 13, 1.0),

  // Shared distributed-systems infrastructure unlocked in Stages 3–5.
  gateway: site(2, -13, 1.0),
  queue: site(-12, 5, 1.0),
  dbCluster: site(11, 3, 1.0),
};
export type FactorySite = keyof typeof factorySites;

export const localSites = ['cpu', 'bus', 'ram', 'database', 'gpuBus', 'gpu', 'camera'] as const;
export const peerNodeSites = ['node1', 'node2', 'node3'] as const;
export const distributedSites = ['gateway', 'queue', 'dbCluster'] as const;
export const remoteSites = [...peerNodeSites, ...distributedSites] as const;

export const ramRingCorners = [
  { column: -2, row: -2 },
  { column: 2, row: -2 },
  { column: -2, row: 2 },
  { column: 2, row: 2 },
] as const;

export const routes = [
  // Node 0 -> North Gateway -> Peer Node 2
  [factorySites.database, { column: 1, row: -13 }, factorySites.gateway, { column: 12, row: -13 }, factorySites.node2],
  // Node 0 -> North-West Peer Node 1 -> West Message Queue
  [{ column: -3, row: -3 }, factorySites.node1, factorySites.queue],
  // Node 0 -> South-West Peer Node 3 -> West Message Queue
  [factorySites.gpu, { column: -1, row: 13 }, factorySites.node3, { column: -12, row: 13 }, factorySites.queue],
  // Node 0 -> East Replicated DB Cluster -> Peer Node 2
  [{ column: 3, row: 3 }, factorySites.dbCluster, { column: 12, row: 3 }, factorySites.node2],
];

export function tileKind(column: number, row: number) {
  // Node 0 core concentric deck (7x7 around the 4-core CPU, Bus Ring, and 4 RAM banks).
  if (Math.max(Math.abs(column), Math.abs(row)) <= 3) return 'core';
  // Node 0 peripheral bays (Database, GPU & Optic Array).
  for (const id of ['database', 'gpu', 'camera'] as const) {
    const point = factorySites[id];
    if (Math.max(Math.abs(column - point.column), Math.abs(row - point.row)) <= 1) return 'core';
  }
  // Scattered peer compute nodes (same concentric footprint, compact 5x5 raised pad).
  for (const id of peerNodeSites) {
    const point = factorySites[id];
    if (Math.max(Math.abs(column - point.column), Math.abs(row - point.row)) <= 2) return 'peer';
  }
  // Shared distributed-systems hubs.
  for (const id of distributedSites) {
    const point = factorySites[id];
    if (Math.max(Math.abs(column - point.column), Math.abs(row - point.row)) <= 1) return 'hub';
  }
  // Network trunk bridges linking nodes and distributed infrastructure.
  for (const route of routes) {
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1]!;
      const b = route[i]!;
      if ((column - a.column) * (column - b.column) <= 0 && (row - a.row) * (row - b.row) <= 0) return 'bridge';
    }
  }
  return 'ground';
}

export const tiles: { column: number; row: number; kind: ReturnType<typeof tileKind> }[] = [];
for (let column = -24; column <= 24; column++) {
  for (let row = -24; row <= 24; row++) {
    tiles.push({ column, row, kind: tileKind(column, row) });
  }
}
