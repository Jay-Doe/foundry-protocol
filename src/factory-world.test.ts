import { describe, expect, test } from 'bun:test';
import { OrthographicCamera, Vector3 } from 'three';
import { devVisionFoundry, initialFoundry } from './foundry-core';
import { centerView, fitScale, frameFactory, maxZoom, pickTile, projectTile, startView, zoomView } from './factory-camera';
import { tileSize, zone } from './factory-map';
import { bindMapNavigation, type PointerTools } from './factory-navigation';
import { createFactoryWorld } from './factory-world';
import { applyOrder, GRID, initialWorld, step, techOf, type Order, type World } from './rts-core';

const viewports = [[270, 320], [490, 260], [620, 250], [1150, 560], [1670, 675]] as const;

describe('camera', () => {
  test('opens on the CPU die and fits the whole board when zoomed out', () => {
    for (const [width, height] of viewports) {
      const start = startView(width, height);
      const die = projectTile(start, -.5, -.5);
      expect(die.x).toBeCloseTo(width / 2);
      expect(die.y).toBeCloseTo(height / 2);
      const overview = zoomView(start, 0);
      for (const column of [GRID.minColumn, GRID.maxColumn]) {
        for (const row of [GRID.minRow, GRID.maxRow]) {
          const { x, y } = projectTile(overview, column, row);
          expect(x > 0 && x < width && y > 0 && y < height).toBe(true);
        }
      }
    }
  });

  test('picking inverts projection, and both agree with the 3D camera', () => {
    const camera = new OrthographicCamera(-1, 1, 1, -1, .1, 120);
    const view = zoomView(startView(1000, 500), 1.6, 140, -70);
    frameFactory(camera, view);
    for (const [column, row, height] of [[0, 0, 0], [5, -3, 0], [-7, 6, 2]] as const) {
      const point = projectTile(view, column, row, height);
      const rendered = new Vector3(column * tileSize, height, row * tileSize).project(camera);
      expect(point.x).toBeCloseTo((rendered.x + 1) * 500, 3);
      expect(point.y).toBeCloseTo((1 - rendered.y) * 250, 3);
      if (height) continue;
      const tile = pickTile(view, point.x, point.y);
      expect(tile.column).toBeCloseTo(column);
      expect(tile.row).toBeCloseTo(row);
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
  });
});

describe('pointer', () => {
  function setup(tools?: Partial<PointerTools>) {
    const canvas = Object.assign(new EventTarget(), {
      setPointerCapture() {},
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 450 }),
    }) as unknown as HTMLCanvasElement;
    const start = startView(900, 450);
    const state = { view: start, start, canvas };
    const unbind = bindMapNavigation(canvas, change => { state.view = change(state.view); },
      tools && { current: { hover() {}, leave() {}, tap() {}, cancel() {}, ...tools } });
    const pointer = (type: string, pointerId: number, clientX: number, extra = {}) =>
      canvas.dispatchEvent(Object.assign(new Event(type), { pointerId, clientX, clientY: 225, button: 0, shiftKey: false, ...extra }));
    return Object.assign(state, { pointer, unbind });
  }

  test('dragging, pinching and returning home share a single camera', () => {
    const map = setup();
    map.pointer('pointerdown', 1, 400);
    map.pointer('pointermove', 1, 350);
    expect(map.view.x).toBeCloseTo(map.start.x + 50 / map.start.scale);
    map.pointer('pointerdown', 2, 550);
    map.pointer('pointermove', 2, 650);
    expect(map.view.scale).toBeCloseTo(map.start.scale * 1.5);
    map.pointer('pointercancel', 2, 650);
    map.pointer('pointerup', 1, 350);
    map.canvas.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Home' }));
    expect(map.view).toEqual(map.start);
    map.unbind();
    map.canvas.dispatchEvent(Object.assign(new Event('keydown'), { key: '+' }));
    expect(map.view).toEqual(map.start);
  });

  test('a click taps, a drag pans, and an active stroke draws instead of panning', () => {
    const taps: unknown[] = [];
    const strokes: unknown[] = [];
    const click = setup({ tap: (x, _y, keep) => taps.push([x, keep]) });
    click.pointer('pointerdown', 1, 400);
    click.pointer('pointermove', 1, 402);
    click.pointer('pointerup', 1, 402, { shiftKey: true });
    expect(taps).toEqual([[402, true]]);
    expect(click.view).toEqual(click.start);
    click.pointer('pointerdown', 1, 400);
    click.pointer('pointermove', 1, 460);
    click.pointer('pointerup', 1, 460);
    expect(taps).toHaveLength(1);
    expect(click.view.x).toBeLessThan(click.start.x);

    const draw = setup({ stroke: (x, _y, start) => strokes.push([x, start]) });
    draw.pointer('pointerdown', 1, 400);
    draw.pointer('pointermove', 1, 460);
    draw.pointer('pointerup', 1, 460);
    draw.pointer('pointermove', 1, 500);
    expect(strokes).toEqual([[400, true], [460, false]]);
    expect(draw.view).toEqual(draw.start);
  });
});

describe('scene', () => {
  test('opens with a lone CPU die and shows cores as asleep, free or busy', () => {
    const factory = createFactoryWorld();
    try {
      let world: World = initialWorld(techOf(initialFoundry()));
      const core = (index: number) => factory.scene.getObjectByName(`core-${index}`)!;
      const awake = () => [0, 1, 2, 3].map(index => core(index).visible);
      factory.update({ world }, 0);
      expect(factory.scene.children.filter(child => /^(cpu|bus|ram|storage|gpu|optic)-/.test(child.name)).map(child => child.name))
        .toEqual(['cpu-1']);
      expect(awake()).toEqual([true, false, false, false]);
      expect(core(0).getObjectByName('free')!.visible).toBe(true);

      world = { ...world, tech: { ...world.tech, cores: 4 }, waiting: [{ id: 'a', kind: 'small', items: 3, ram: 0, dueAt: 99 }] };
      const receipt = applyOrder(world, { type: 'run', job: 'a', on: 'cpu', cores: 1 });
      if (!receipt.ok) throw new Error(receipt.reason);
      factory.update({ world: receipt.world }, 1);
      expect(awake()).toEqual([true, true, true, true]);
      expect(core(0).getObjectByName('busy')!.visible).toBe(true);
      expect(core(1).getObjectByName('busy')!.visible).toBe(false);
    } finally {
      factory.dispose();
    }
  });

  test('structures rise from a scaffold, power up when online and leave when demolished', () => {
    const factory = createFactoryWorld();
    try {
      let world = initialWorld(techOf(devVisionFoundry(true)));
      const order = (next: Order) => {
        const receipt = applyOrder(world, next);
        if (!receipt.ok) throw new Error(receipt.reason);
        world = receipt.world;
      };
      const advance = (ticks: number) => { for (let i = 0; i < ticks; i++) world = step({ ...world, nextArrival: 1e9 }).world; };
      order({ type: 'build', kind: 'bus', column: 1, row: 0 });
      order({ type: 'build', kind: 'ram', column: 1, row: 1 });
      const id = world.nextId - 1;
      factory.update({ world, cursor: { kind: 'gpu', column: 2, row: -2, ok: false } }, 0);
      const bank = () => factory.scene.getObjectByName(`ram-${id}`);
      expect(bank()!.getObjectByName('scaffold')!.visible).toBe(true);
      expect(bank()!.getObjectByName('powered equipment')!.visible).toBe(false);
      expect(factory.scene.getObjectByName('placement ghost')!.visible).toBe(true);

      advance(20);
      factory.update({ world, selected: id }, 1);
      factory.animate(1.2);
      expect(bank()!.getObjectByName('scaffold')!.visible).toBe(false);
      expect(bank()!.getObjectByName('powered equipment')!.visible).toBe(true);
      expect(factory.scene.getObjectByName('selection')!.visible).toBe(true);
      expect(factory.scene.getObjectByName('placement ghost')!.visible).toBe(false);

      order({ type: 'remove', id });
      factory.update({ world }, 2);
      expect(bank()).toBeUndefined();
    } finally {
      factory.dispose();
    }
  });
});
