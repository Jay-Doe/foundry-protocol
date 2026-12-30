import { describe, expect, test } from 'bun:test';
import { OrthographicCamera } from 'three';
import { initialFoundry } from './foundry-core';
import { centerView, fitScale, frameFactory, maxZoom, projectFactorySite, startView, zoomView } from './factory-camera';
import { factorySites, localSites, remoteSites, tileKind, zone, type FactorySite } from './factory-map';
import { bindMapNavigation } from './factory-navigation';
import { createFactoryWorld } from './factory-world';

describe('factory rendering', () => {
  test('opens on Node 0 concentric bays and reveals all scattered peer nodes & distributed systems at sector scale', () => {
    const camera = new OrthographicCamera(-1, 1, 1, -1, .1, 120);
    for (const [width, height] of [[270, 320], [370, 460], [490, 260], [530, 320], [620, 250], [1150, 560], [1670, 675]] as const) {
      const start = startView(width, height);
      frameFactory(camera, start);
      for (const site of localSites) {
        const { x, y } = projectFactorySite(camera, site);
        expect(x).toBeGreaterThan(10);
        expect(x).toBeLessThan(90);
        expect(y).toBeGreaterThan(12);
        expect(y).toBeLessThan(92);
      }
      for (const site of remoteSites) {
        const { x, y } = projectFactorySite(camera, site);
        expect(x < 0 || x > 100 || y < 0 || y > 100).toBe(true);
      }
      const overview = zoomView(start, 0);
      expect(overview.scale).toBe(fitScale(width, height));
      frameFactory(camera, overview);
      for (const site of Object.keys(factorySites) as FactorySite[]) {
        const { x, y } = projectFactorySite(camera, site);
        expect(x).toBeGreaterThan(8);
        expect(x).toBeLessThan(92);
        expect(y).toBeGreaterThan(12);
        expect(y).toBeLessThan(88);
      }
    }
  });

  test('keeps the cursor anchored while zooming and clamps the camera at the map edges', () => {
    const start = startView(960, 450);
    const zoomed = zoomView(start, 1.5, 120, -60);
    expect(zoomed.x + 120 / zoomed.scale).toBeCloseTo(start.x + 120 / start.scale);
    expect(zoomed.y - 60 / zoomed.scale).toBeCloseTo(start.y - 60 / start.scale);
    const limit = zoomView(zoomed, 1000);
    expect(limit.scale).toBe(fitScale(960, 450) * maxZoom);
    const edge = centerView(limit, 200, -100);
    expect(edge.x + edge.width / (2 * edge.scale)).toBeCloseTo(zone.width / 2);
    expect(edge.y - edge.height / (2 * edge.scale)).toBeCloseTo(-zone.height / 2);
    expect(zoomView(edge, 0)).toEqual(zoomView(start, 0));
  });

  test('dragging, pinching and returning home share a single camera', () => {
    const canvas = Object.assign(new EventTarget(), {
      setPointerCapture() {},
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 450 }),
    }) as unknown as HTMLCanvasElement;
    const start = startView(900, 450);
    let view = start;
    const unbind = bindMapNavigation(canvas, change => { view = change(view); });
    function pointer(type: string, pointerId: number, clientX: number) {
      canvas.dispatchEvent(Object.assign(new Event(type), { pointerId, clientX, clientY: 225, button: 0 }));
    }
    pointer('pointerdown', 1, 400);
    pointer('pointermove', 1, 350);
    expect(view.x).toBeCloseTo(50 / start.scale);
    pointer('pointerdown', 2, 550);
    pointer('pointermove', 2, 650);
    expect(view.scale).toBeCloseTo(start.scale * 1.5);
    pointer('pointercancel', 2, 650);
    pointer('pointerup', 1, 350);
    canvas.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Home' }));
    expect(view).toEqual(start);
    unbind();
    canvas.dispatchEvent(Object.assign(new Event('keydown'), { key: '+' }));
    expect(view).toEqual(start);
  });

  test('every Node 0 bay, peer node, and distributed system connects across adjacent raised tiles', () => {
    const visited = new Set<string>();
    const queue: [number, number][] = [[0, 0]];
    for (const [column, row] of queue) {
      const key = `${column},${row}`;
      if (visited.has(key) || tileKind(column, row) === 'ground') continue;
      visited.add(key);
      queue.push([column + 1, row], [column - 1, row], [column, row + 1], [column, row - 1]);
    }
    for (const { column, row } of Object.values(factorySites)) {
      expect(visited.has(`${column},${row}`)).toBe(true);
    }
  });

  test('starts with ONLY Core 0 of 4 cores powered and unlocks 4 cores -> Bus -> RAM -> DB -> GPU Bus -> GPU progressively', () => {
    const world = createFactoryWorld();
    const state = initialFoundry();
    const powered = (id: FactorySite) => world.scene.getObjectByName(id)?.getObjectByName('powered equipment');
    const corePowered = (idx: number) => world.scene.getObjectByName(`core-${idx}`)?.getObjectByName('powered equipment');
    try {
      world.update(state, 0, false);
      world.animate(0);
      const rotor = corePowered(0)?.children.find(part => part.type === 'Group');
      expect(rotor?.rotation.y).toBe(0);
      world.animate(.6);
      expect(rotor?.rotation.y).toBeGreaterThan(0);

      // At spawn: ONLY Core 0 (1 of 4 center cores) is online!
      expect([0, 1, 2, 3].map(i => corePowered(i)?.visible)).toEqual([true, false, false, false]);
      // Encircling Bus, encircling RAM, Database, GPU Bus, GPU, and Optic Array all start offline!
      expect(localSites.map(id => powered(id)?.visible)).toEqual([true, false, false, false, false, false, false]);
      expect(state).toEqual(initialFoundry());

      // Unlock all 4 CPU cores -> System Bus -> encircling RAM
      world.update({ ...state, cpuCores: 4, bus: true, ram: true }, .6, true);
      world.animate(1);
      expect([0, 1, 2, 3].map(i => corePowered(i)?.visible)).toEqual([true, true, true, true]);
      expect(localSites.map(id => powered(id)?.visible)).toEqual([true, true, true, false, false, false, false]);

      // Unlock Database, GPU PCIe Bus, and GPU (Optic Array stays dark until Vision I handshake)
      world.update({ ...state, cpuCores: 4, bus: true, ram: true, dbBus: true, database: true, gpuBus: true, gpu: true, realtime: true }, 1, false);
      world.animate(1);
      expect(localSites.map(id => powered(id)?.visible)).toEqual([true, true, true, true, true, true, false]);

      // Unlock Optic Array (Vision I)
      world.update({ ...state, cpuCores: 4, bus: true, ram: true, dbBus: true, database: true, gpuBus: true, gpu: true, realtime: true, visionBus: true, vision: true }, 1.2, true);
      world.animate(1.4);
      expect(localSites.map(id => powered(id)?.visible)).toEqual([true, true, true, true, true, true, true]);

      // Scattered peer nodes & distributed systems stay dormant during Stage 1
      for (const remote of remoteSites) {
        expect(powered(remote)).toBeUndefined();
      }
    } finally {
      world.dispose();
    }
  });
});
