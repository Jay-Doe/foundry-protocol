import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAX_CPU_CORES } from './foundry-core';
import { tileSize, tiles } from './factory-map';
import {
  bankUsage,
  blueprints,
  coreStatus,
  footprint,
  isKeepout,
  liveNetwork,
  onBoard,
  RAM_PER_BANK,
  ROOT_ID,
  type Structure,
  type StructureKind,
  type World,
} from './rts-core';

const metal = (color: number, roughness = .72) => new THREE.MeshStandardMaterial({ color, roughness, metalness: .28 });
const light = (color: number) => new THREE.MeshBasicMaterial({ color });
const TAU = Math.PI * 2;
const directions = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

export interface Cursor { kind: StructureKind; column: number; row: number; ok: boolean }
export interface FactoryScene { world: World; cursor?: Cursor; selected?: number }

/** Facts shared by every structure, computed once per update. */
interface Activity {
  busyCores: Set<string>;
  awakeCores: Set<string>;
  usage: Map<number, number>;
  busyGpus: Set<number>;
  storageActive: boolean;
  hops: Map<number, number>;
  occupied: Set<string>;
  traffic: boolean;
}
type Animate = (time: number, delta: number) => void;
interface Unit {
  root: THREE.Group;
  /** Rises out of the pad during construction. */
  body: THREE.Group;
  /** Lit parts, visible once online. */
  power: THREE.Group;
  scaffold: THREE.Group;
  head: THREE.Mesh;
  effect: THREE.Mesh;
  ignition: number;
  state?: Structure['state'];
  progress: number;
  sync: (activity: Activity) => void;
  animate: Animate[];
}

const centre = (kind: StructureKind, column: number, row: number) => ({
  x: (column + (blueprints[kind].width - 1) / 2) * tileSize,
  z: (row + (blueprints[kind].height - 1) / 2) * tileSize,
});

export function createFactoryWorld() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x10121d);
  scene.add(new THREE.HemisphereLight(0xdbccff, 0x43354b, 1.15));
  const key = new THREE.DirectionalLight(0xffdfbf, 1.8);
  key.position.set(-5, 10, 6);
  const rim = new THREE.DirectionalLight(0x858aff, 1.4);
  rim.position.set(1, 4, -7);
  scene.add(key, rim);

  const cube = new THREE.BoxGeometry(1, 1, 1);
  const cylinder = new THREE.CylinderGeometry(1, 1, 1, 16);
  const ring = new THREE.TorusGeometry(1, .035, 6, 40);
  const beam = new THREE.ConeGeometry(.62, 1.55, 16, 1, true);
  // Address, data and control traces for one bus arm, running from the tile centre to its +x edge.
  const traces = mergeGeometries([-.17, 0, .17].map(offset =>
    new THREE.BoxGeometry(tileSize / 2, .03, .07).translate(tileSize / 4, 0, offset)));
  const geometries = [cube, cylinder, ring, beam, traces];

  const steel = metal(0x343b55);
  const edge = metal(0x606a85, .52);
  const armor = metal(0x464057);
  const dark = metal(0x171b28);
  const copper = metal(0x92614d);
  const hazard = light(0x8e613c);
  const amber = light(0xffb050);
  const green = light(0x65efbd);
  const teal = light(0x51d5ed);
  const opticBlue = light(0x9acbff);
  const violet = light(0xa59cff);
  const accent = light(0xe1adf6);
  const shutter = metal(0x292c3c);
  const translucent = (color: number, opacity: number) =>
    new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const scan = translucent(0x9acbff, .16);
  const allowed = translucent(0x65efbd, .42);
  const refused = translucent(0xff6b6b, .42);
  const shared = new Set<THREE.Material>([steel, edge, armor, dark, copper, hazard, amber, green, teal, opticBlue, violet,
    accent, shutter, scan, allowed, refused]);

  function mesh(parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material,
    x: number, y: number, z: number, width: number, height: number, depth: number) {
    const part = new THREE.Mesh(geometry, material);
    part.position.set(x, y, z);
    part.scale.set(width, height, depth);
    parent.add(part);
    return part;
  }

  function box(parent: THREE.Object3D, material: THREE.Material,
    x: number, y: number, z: number, width: number, height: number, depth: number) {
    return mesh(parent, cube, material, x, y, z, width, height, depth);
  }

  function tank(parent: THREE.Object3D, material: THREE.Material,
    x: number, y: number, z: number, radius: number, height: number) {
    return mesh(parent, cylinder, material, x, y, z, radius, height, radius);
  }

  function halo(parent: THREE.Object3D, material: THREE.Material, x: number, y: number, z: number, radius: number) {
    const part = mesh(parent, ring, material, x, y, z, radius, radius, radius);
    part.rotation.x = -Math.PI / 2;
    return part;
  }

  // Soft light spill shares one generated texture.
  const size = 32;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const radius = Math.hypot((x + .5) * 2 / size - 1, (y + .5) * 2 / size - 1);
      pixels.set([255, 255, 255, Math.round(255 * Math.max(0, 1 - radius) ** 2)], (y * size + x) * 4);
    }
  }
  const mist = new THREE.DataTexture(pixels, size, size);
  mist.needsUpdate = true;
  mist.magFilter = THREE.LinearFilter;
  mist.minFilter = THREE.LinearFilter;

  function glow(parent: THREE.Object3D, color: THREE.ColorRepresentation, x: number, y: number, z: number, scale: number, opacity = 1) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: mist, color, opacity, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    sprite.position.set(x, y, z);
    sprite.scale.setScalar(scale);
    parent.add(sprite);
    return sprite;
  }

  function fan(parent: THREE.Object3D, x: number, y: number, z: number, radius: number) {
    const rotor = new THREE.Group();
    rotor.position.set(x, y, z);
    parent.add(rotor);
    tank(rotor, dark, 0, -.04, 0, radius, .1);
    tank(rotor, edge, 0, .06, 0, radius * .22, .12);
    for (let blade = 0; blade < 5; blade++) {
      const angle = blade * TAU / 5;
      box(rotor, steel, Math.sin(angle) * radius * .48, .035, Math.cos(angle) * radius * .48,
        radius * .32, .065, radius * .66).rotation.y = angle + .32;
    }
    return rotor;
  }

  // -------------------------------------------------------------------------
  // Terrain: an empty board, its keep-out areas and the rough ground around it
  // -------------------------------------------------------------------------
  const floor = box(scene, metal(0x1d202d), 0, -1.8, 0, 190, .3, 190);
  floor.name = 'floor';
  const blocks: { transform: THREE.Matrix4; color: THREE.Color }[] = [];
  function block(x: number, y: number, z: number, width: number, height: number, depth: number, color: number) {
    const transform = new THREE.Matrix4().makeScale(width, height, depth).setPosition(x, y, z);
    blocks.push({ transform, color: new THREE.Color(color) });
  }
  for (const { column, row, kind } of tiles) {
    const x = column * tileSize;
    const z = row * tileSize;
    const seed = Math.abs(Math.sin(column * 173.3 + row * 91.7) * 43758.5) % 1;
    const board = kind !== 'ground';
    const ridge = Math.sin(column * .8 + row * .3) + Math.cos(row * .72 - column * .2);
    const top = board ? -.052 : -.78 + Math.round(ridge * 1.6) * .13;
    const face = board ? ((column + row) % 2 ? 0x32364a : 0x2d3144) : seed < .55 ? 0x202535 : 0x1d2131;
    block(x, (top - .11 - 1.65) / 2, z, tileSize, top - .11 + 1.65, tileSize, 0x121624);
    block(x, top - .12, z, tileSize - .018, .065, tileSize - .018, board ? 0x535871 : 0x2a3043);
    block(x, top - .05, z, tileSize - .055, .1, tileSize - .055, face);
    if (kind === 'keepout') {
      // Finned regulator heatsinks that run on across neighbouring tiles.
      block(x, .13, z, tileSize, .36, isKeepout(column, row + 1) || isKeepout(column, row - 1) ? tileSize : 1.3, 0x262a3b);
      for (let rib = -2; rib <= 2; rib++) block(x + rib * .28, .52, z, .12, .5, 1.3, 0x59607c);
    }
    if (!board) continue;
    for (const [dx, dz] of directions) {
      if (onBoard(column + dx, row + dz)) continue;
      const railX = x + dx * .65;
      const railZ = z + dz * .65;
      block(railX, top + .025, railZ, dx ? .1 : 1.43, .065, dz ? .1 : 1.43, 0x626981);
      block(railX, top + .065, railZ, dx ? .11 : .24, .025, dz ? .11 : .24, 0xd59355);
    }
  }
  const terrain = new THREE.InstancedMesh(cube, metal(0xffffff), blocks.length);
  terrain.name = 'sector terrain';
  blocks.forEach(({ transform, color }, index) => {
    terrain.setMatrixAt(index, transform);
    terrain.setColorAt(index, color);
  });
  scene.add(terrain);

  // -------------------------------------------------------------------------
  // Structures. Each model is centred on its footprint.
  // -------------------------------------------------------------------------
  type Model = Pick<Unit, 'sync'>;
  type BuildModel = (body: THREE.Group, power: THREE.Group, animate: Animate[], structure: Structure) => Model;

  const models: Record<StructureKind, BuildModel> = {
    cpu(body, power, animate, { id }) {
      box(body, armor, 0, .24, 0, 2.62, .28, 2.62);
      box(body, dark, 0, .40, 0, 2.4, .08, 2.4);
      for (let pin = -3; pin <= 3; pin++) {
        for (const side of [-1, 1]) {
          box(body, copper, pin * .34, .16, side * 1.36, .11, .08, .12);
          box(body, copper, side * 1.36, .16, pin * .34, .12, .08, .11);
        }
      }
      if (id === ROOT_ID) {
        const lamp = new THREE.PointLight(0xff773f, 3.4, 5);
        lamp.position.set(0, 1.4, 0);
        power.add(lamp);
      }
      const cores = Array.from({ length: MAX_CPU_CORES }, (_, index) => {
        const x = index % 2 ? .6 : -.6;
        const z = index < 2 ? -.6 : .6;
        box(body, steel, x, .58, z, 1, .28, 1);
        tank(body, dark, x, .82, z, .38, .28);
        tank(body, edge, x, .98, z, .43, .08);
        const awake = new THREE.Group();
        awake.name = `core-${index}`;
        awake.position.set(x, .44, z);
        power.add(awake);
        const busy = new THREE.Group();
        busy.name = 'busy';
        const free = new THREE.Group();
        free.name = 'free';
        awake.add(busy, free);
        for (const [state, material] of [[busy, amber], [free, green]] as const) {
          halo(state, material, 0, .36, 0, .43);
          halo(state, material, 0, .64, 0, .44);
        }
        const heat = glow(busy, 0xff7c38, 0, .6, .05, 2, .75);
        glow(free, 0x45d9ac, 0, .6, .05, 1.2, .3);
        const rotor = fan(awake, 0, .62, 0, .34);
        animate.push((time, delta) => {
          if (!awake.visible) return;
          rotor.rotation.y += delta * (busy.visible ? 11 : 1.2);
          heat.material.opacity = .7 + Math.sin(time * 6 + index) * .14;
        });
        return { id: `${id}.${index}`, awake, busy, free };
      });
      return {
        sync({ busyCores, awakeCores }) {
          for (const core of cores) {
            core.awake.visible = awakeCores.has(core.id);
            core.busy.visible = busyCores.has(core.id);
            core.free.visible = !core.busy.visible;
          }
        },
      };
    },

    bus(body, power, animate, { id, column, row }) {
      box(body, dark, 0, .03, 0, 1.36, .1, 1.36);
      box(body, armor, 0, .1, 0, .62, .1, .62);
      const arms = directions.map(([dx, dy]) => {
        const arm = new THREE.Group();
        arm.rotation.y = Math.atan2(-dy, dx);
        body.add(arm);
        box(arm, copper, tileSize / 4, .075, 0, tileSize / 2, .05, .56);
        const lit = mesh(power, traces, amber, 0, .115, 0, 1, 1, 1);
        lit.rotation.y = arm.rotation.y;
        return { key: `${column + dx},${row + dy}`, arm, lit };
      });
      const packet = box(power, teal, 0, .19, 0, .34, .1, .34);
      let distance = 0;
      let traffic = false;
      // Packets ripple outward one hop at a time, faster while something is transferring.
      animate.push(time => {
        const phase = ((time * (traffic ? 9 : 2.5) - distance) % 7 + 7) % 7;
        packet.scale.setScalar(phase < 1.4 ? .34 * Math.sin(phase / 1.4 * Math.PI) + .001 : .001);
      });
      return {
        sync({ hops, occupied, traffic: moving }) {
          distance = hops.get(id) ?? 0;
          traffic = moving;
          for (const { key: neighbour, arm, lit } of arms) {
            arm.visible = occupied.has(neighbour);
            lit.visible = arm.visible;
          }
        },
      };
    },

    ram(body, power, _animate, { id }) {
      const leds: THREE.Mesh[] = [];
      for (let module = 0; module < 4; module++) {
        const x = (module - 1.5) * .64;
        box(body, armor, x, .66, 0, .42, 1.1, .98);
        box(body, edge, x, 1.24, 0, .45, .075, 1.04);
        box(body, dark, x, .66, .5, .32, .92, .04);
        // Four lights per module, sixteen in total: two per GB.
        for (let slot = 0; slot < 4; slot++) {
          leds.push(box(power, green, x, .34 + .2 * slot, .535, .24, .07, .04));
        }
      }
      glow(power, 0x45d9ac, 0, .72, .4, 2, .22);
      return {
        sync({ usage }) {
          const lit = (usage.get(id) ?? 0) / RAM_PER_BANK * leds.length;
          leds.forEach((led, index) => { led.visible = index < lit; });
        },
      };
    },

    storage(body, power, animate) {
      box(body, armor, 0, .77, -.12, 2.45, 1.32, 1.72);
      box(body, steel, 0, 1.47, -.16, 2.62, .18, 1.82);
      box(body, dark, 0, .65, .76, 1.35, 1.09, .12);
      const slats = Array.from({ length: 6 }, (_, index) =>
        box(body, index % 2 ? shutter : edge, 0, .23 + index * .152, .84, 1.25, .128, .06));
      for (const x of [-1.08, 1.08]) {
        box(body, edge, x, .76, .78, .26, 1.26, .2);
        box(power, violet, x, .99, .9, .12, .48, .035);
      }
      for (let rib = -2; rib <= 2; rib++) box(body, edge, rib * .44, 1.59, -.15, .12, .1, 1.65);
      box(power, violet, 0, 1.33, .82, 1.34, .07, .08);
      const spill = glow(power, 0x8570ff, 0, .94, .92, 2.3, .3);
      let active = false;
      let open = 0;
      animate.push((_time, delta) => {
        open = Math.max(0, Math.min(1, open + (active ? delta : -delta) * 2.5));
        slats.forEach((slat, index) => { slat.position.y = Math.min(.23 + index * .152 + open * .9, 1.22); });
        spill.material.opacity = .3 + open * .4;
      });
      return { sync({ storageActive }) { active = storageActive; } };
    },

    gpu(body, power, animate, { id }) {
      box(body, armor, 0, .42, .12, 4, .52, 1.9);
      box(body, dark, 0, .7, .12, 3.8, .08, 1.72);
      box(body, copper, 0, .16, 1.16, 2.6, .1, .2);
      const rotors = Array.from({ length: 4 }, (_, lane) => {
        const x = (lane - 1.5) * .94;
        box(body, steel, x, .8, .12, .86, .14, 1.62);
        box(power, teal, x, .89, .84, .56, .05, .1);
        tank(body, edge, x, .87, .02, .42, .06);
        return fan(power, x, .94, .02, .36);
      });
      for (const x of [-1.5, 1.5]) {
        tank(body, steel, x, .66, -1.02, .3, .9);
        tank(body, edge, x, 1.14, -1.02, .24, .12);
      }
      box(body, edge, 0, .62, -1.02, 2.4, .12, .14);
      const load = new THREE.Group();
      load.name = 'busy';
      power.add(load);
      for (let lane = 0; lane < 4; lane++) halo(load, teal, (lane - 1.5) * .94, .99, .02, .41);
      const heat = glow(load, 0x50c9ff, 0, 1, .1, 4.4, .7);
      animate.push((time, delta) => {
        for (const rotor of rotors) rotor.rotation.y += delta * (load.visible ? 16 : 1);
        heat.material.opacity = .56 + .16 * Math.sin(time * 5);
      });
      return { sync({ busyGpus }) { load.visible = busyGpus.has(id); } };
    },

    optic(body, power, animate) {
      box(body, armor, 0, .30, 0, 1.2, .42, 1.2);
      box(body, edge, 0, .54, 0, 1.26, .06, 1.26);
      tank(body, dark, 0, .78, 0, .38, .42);
      halo(power, opticBlue, 0, 1.02, 0, .4);
      const turret = new THREE.Group();
      turret.position.set(0, 1.08, 0);
      body.add(turret);
      box(turret, steel, 0, .14, 0, .5, .28, .6);
      tank(turret, dark, 0, .14, .38, .16, .22).rotation.x = Math.PI / 2;
      const sweep = new THREE.Group();
      sweep.position.copy(turret.position);
      power.add(sweep);
      mesh(sweep, beam, scan, 0, .12, 1.05, 1, 1, 1).rotation.x = -Math.PI / 2;
      glow(power, 0x9acbff, 0, 1.18, 0, 1.6, .42);
      animate.push(time => {
        turret.rotation.y = Math.sin(time * 1.1) * .72;
        sweep.rotation.y = turret.rotation.y;
      });
      return { sync() {} };
    },
  };

  function createUnit(structure: Structure): Unit {
    const { kind, column, row } = structure;
    const width = blueprints[kind].width * tileSize;
    const depth = blueprints[kind].height * tileSize;
    const root = new THREE.Group();
    root.name = `${kind}-${structure.id}`;
    const { x, z } = centre(kind, column, row);
    root.position.set(x, 0, z);
    scene.add(root);
    if (kind !== 'bus') {
      box(root, dark, 0, -.02, 0, width - .08, .1, depth - .08);
      box(root, steel, 0, .06, 0, width - .2, .1, depth - .2);
    }

    const body = new THREE.Group();
    const power = new THREE.Group();
    power.name = 'powered equipment';
    body.add(power);
    root.add(body);

    // Corner posts and a print head that climbs as construction advances.
    const scaffold = new THREE.Group();
    scaffold.name = 'scaffold';
    root.add(scaffold);
    const height = kind === 'bus' ? .3 : 1.5;
    for (const px of [-1, 1]) {
      for (const pz of [-1, 1]) {
        box(scaffold, hazard, px * (width / 2 - .1), height / 2, pz * (depth / 2 - .1), .07, height, .07);
      }
    }
    const head = box(scaffold, amber, 0, .1, 0, width - .2, .035, .06);

    const effect = halo(root, new THREE.MeshBasicMaterial({
      color: 0xffd9a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }), 0, .16, 0, 1);
    effect.visible = false;

    const animate: Animate[] = [];
    const { sync } = models[kind](body, power, animate, structure);
    return { root, body, power, scaffold, head, effect, ignition: -Infinity, progress: 0, sync, animate };
  }

  function disposeUnit(unit: Unit) {
    scene.remove(unit.root);
    unit.root.traverse(object => {
      if (!(object instanceof THREE.Mesh || object instanceof THREE.Sprite)) return;
      const material = object.material as THREE.Material;
      if (!shared.has(material)) material.dispose();
    });
  }

  // -------------------------------------------------------------------------
  // Placement ghost & selection
  // -------------------------------------------------------------------------
  const ghost = new THREE.Group();
  ghost.name = 'placement ghost';
  const ghostPad = box(ghost, allowed, 0, .06, 0, 1, .06, 1);
  const ghostBody = box(ghost, allowed, 0, .55, 0, 1, .9, 1);
  ghost.visible = false;
  const outline = new THREE.Group();
  outline.name = 'selection';
  const outlineBars = directions.map(() => box(outline, accent, 0, .06, 0, 1, .06, .06));
  outline.visible = false;
  scene.add(ghost, outline);

  const units = new Map<number, Unit>();
  let now = 0;

  function update({ world, cursor, selected }: FactoryScene, time: number) {
    const cores = coreStatus(world);
    const activity: Activity = {
      awakeCores: new Set(cores.map(core => core.id)),
      busyCores: new Set(cores.filter(core => core.task).map(core => core.id)),
      usage: bankUsage(world),
      busyGpus: new Set(world.running.flatMap(run => run.gpu ?? [])),
      storageActive: world.running.some(run => run.job.kind === 'io'),
      hops: liveNetwork(world).hops,
      occupied: new Set(world.structures.flatMap(s => footprint(s).map(tile => `${tile.column},${tile.row}`))),
      traffic: world.running.some(run => run.load > 0),
    };

    const present = new Set(world.structures.map(s => s.id));
    for (const [id, unit] of units) {
      if (present.has(id)) continue;
      disposeUnit(unit);
      units.delete(id);
    }
    for (const structure of world.structures) {
      let unit = units.get(structure.id);
      // A reset can reuse an id for something else.
      if (unit && unit.root.name !== `${structure.kind}-${structure.id}`) {
        disposeUnit(unit);
        unit = undefined;
      }
      if (!unit) {
        unit = createUnit(structure);
        units.set(structure.id, unit);
      }
      const { x, z } = centre(structure.kind, structure.column, structure.row);
      unit.root.position.set(x, 0, z);
      const done = structure.state === 'online';
      if (done && unit.state === 'building') unit.ignition = time;
      unit.state = structure.state;
      unit.progress = done ? 1 : structure.progress / blueprints[structure.kind].ticks;
      unit.body.visible = structure.state !== 'queued';
      unit.body.scale.y = .08 + .92 * unit.progress;
      unit.power.visible = done;
      unit.scaffold.visible = !done;
      unit.head.visible = structure.state === 'building';
      unit.sync(activity);
    }

    ghost.visible = Boolean(cursor);
    if (cursor) {
      const { width, height } = blueprints[cursor.kind];
      const { x, z } = centre(cursor.kind, cursor.column, cursor.row);
      ghost.position.set(x, 0, z);
      for (const part of [ghostPad, ghostBody]) {
        part.material = cursor.ok ? allowed : refused;
        part.scale.x = width * tileSize - .06;
        part.scale.z = height * tileSize - .06;
      }
      ghostBody.visible = cursor.kind !== 'bus';
    }
    const target = world.structures.find(s => s.id === selected);
    outline.visible = Boolean(target);
    if (target) {
      const { width, height } = blueprints[target.kind];
      const { x, z } = centre(target.kind, target.column, target.row);
      outline.position.set(x, 0, z);
      outlineBars.forEach((bar, index) => {
        const [dx, dz] = directions[index]!;
        bar.position.set(dx * width * tileSize / 2, .06, dz * height * tileSize / 2);
        bar.scale.set(dx ? .07 : width * tileSize, .07, dx ? height * tileSize : .07);
      });
    }
  }

  function animate(time: number) {
    const delta = Math.max(0, time - now);
    now = time;
    for (const unit of units.values()) {
      const age = time - unit.ignition;
      unit.effect.visible = age >= 0 && age < 1.25;
      if (unit.effect.visible) {
        unit.effect.scale.setScalar(1.05 + age * 1.8);
        (unit.effect.material as THREE.MeshBasicMaterial).opacity = (1 - age / 1.25) * .65;
      }
      if (unit.power.visible) for (const tick of unit.animate) tick(time, delta);
      else if (unit.head.visible) {
        unit.head.position.y = .12 + unit.progress * 1.2;
        unit.head.position.z = Math.sin(time * 3.4) * unit.scaffold.children[0]!.position.z;
      }
    }
  }

  function dispose() {
    for (const unit of units.values()) disposeUnit(unit);
    units.clear();
    terrain.dispose();
    for (const material of [terrain.material, floor.material].flat()) material.dispose();
    for (const material of shared) material.dispose();
    for (const geometry of geometries) geometry.dispose();
    mist.dispose();
  }

  return { scene, update, animate, dispose };
}
