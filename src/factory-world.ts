import * as THREE from 'three';
import type { FoundryState } from './foundry-core';
import {
  factorySites,
  peerNodeSites,
  ramRingCorners,
  routes,
  tileKind,
  tiles,
  tileSize,
  type FactorySite,
} from './factory-map';

const metal = (color: number, roughness = .72) => new THREE.MeshStandardMaterial({ color, roughness, metalness: .28 });
const light = (color: number) => new THREE.MeshBasicMaterial({ color });
const TAU = Math.PI * 2;

type Animate = (time: number) => void;
type Facility = {
  power: THREE.Group;
  effect: THREE.Group;
  ignition: number;
  animate: Animate[];
};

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
  const red = light(0xe66563);
  const floor = metal(0x1d202d);
  const shutter = metal(0x292c3c);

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

  // Soft particles and light spill share one generated texture.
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

  function glow(parent: THREE.Object3D, color: THREE.ColorRepresentation, x: number, y: number, z: number, scale: number, additive = true) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: mist, color, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    }));
    sprite.position.set(x, y, z);
    sprite.scale.setScalar(scale);
    parent.add(sprite);
    return sprite;
  }

  function steam(unit: Facility, x: number, y: number, z: number, color: number) {
    for (let index = 0; index < 6; index++) {
      const puff = glow(unit.power, color, x, y, z, .6, false);
      unit.animate.push(time => {
        const age = (time / 3.2 + index / 6) % 1;
        puff.position.set(x + age * .7, y + age * 1.5, z - age * .45);
        puff.scale.setScalar(.36 + age * 1.65);
        puff.material.opacity = Math.sin(age * Math.PI) * .46;
      });
    }
  }

  function fan(parent: THREE.Object3D, animate: Animate[], x: number, y: number, z: number, radius: number, speed: number) {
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
    animate.push(time => { rotor.rotation.y = time * speed; });
    return rotor;
  }

  // Continuous foundation under the sector.
  box(scene, floor, 0, -1.8, 0, 190, .3, 190);
  const blocks: { transform: THREE.Matrix4; color: THREE.Color }[] = [];
  function block(x: number, y: number, z: number, width: number, height: number, depth: number, color: number) {
    const transform = new THREE.Matrix4().makeScale(width, height, depth).setPosition(x, y, z);
    blocks.push({ transform, color: new THREE.Color(color) });
  }

  for (const { column, row, kind } of tiles) {
    const x = column * tileSize;
    const z = row * tileSize;
    const seed = Math.abs(Math.sin(column * 173.3 + row * 91.7) * 43758.5) % 1;
    const raised = kind !== 'ground';
    const ridge = Math.sin(column * .8 + row * .3) + Math.cos(row * .72 - column * .2);
    const trench = !raised && (Math.abs(row) === 8 || Math.abs(column) === 8);
    const top = raised ? -.052 : trench ? -1.32 : -.58 + Math.round(ridge * 1.6) * .13;
    const face = kind === 'core' ? (seed < .65 ? 0x36394d : 0x303549)
      : kind === 'peer' ? (seed < .65 ? 0x2c3044 : 0x272b3e)
      : kind === 'hub' ? 0x3e394e
      : kind === 'bridge' ? 0x454458
      : seed < .55 ? 0x202535 : 0x1d2131;
    block(x, (top - .11 - 1.65) / 2, z, tileSize, top - .11 + 1.65, tileSize, 0x121624);
    block(x, top - .12, z, tileSize - .018, .065, tileSize - .018, raised ? 0x535871 : 0x2a3043);
    block(x, top - .05, z, tileSize - .055, .1, tileSize - .055, face);
    if (trench) {
      const alongX = Math.abs(row) === 8;
      for (const offset of [-.24, .24]) {
        const px = alongX ? x : x + offset;
        const pz = alongX ? z + offset : z;
        block(px, top + .2, pz, alongX ? tileSize : .26, .26, alongX ? .26 : tileSize, 0x464355);
        block(px, top + .2, pz, alongX ? .13 : .34, .34, alongX ? .34 : .13, 0x87634c);
      }
    } else if (!raised && seed > .92) {
      for (let rib = -2; rib <= 2; rib++) block(x + rib * .16, top + .01, z, .094, .035, .76, 0x111623);
    }
    if (!raised) continue;

    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      if (tileKind(column + dx, row + dz) !== 'ground') continue;
      const railX = x + dx * .65;
      const railZ = z + dz * .65;
      block(railX, top + .025, railZ, dx ? .1 : 1.43, .065, dz ? .1 : 1.43, 0x626981);
      for (const offset of [-.42, 0, .42]) {
        block(railX + dz * offset, top + .065, railZ + dx * offset,
          dx ? .11 : .24, .025, dz ? .11 : .24,
          kind === 'core' ? 0xd59355 : kind === 'peer' ? 0x737fa8 : 0xa296be);
      }
    }
  }
  const terrain = new THREE.InstancedMesh(cube, metal(0xffffff), blocks.length);
  terrain.name = 'sector terrain';
  blocks.forEach(({ transform, color }, index) => {
    terrain.setMatrixAt(index, transform);
    terrain.setColorAt(index, color);
  });
  scene.add(terrain);

  // Network trunk bridges linking Node 0 to scattered peer nodes and distributed systems.
  const bridgeBeacons: THREE.Mesh[] = [];
  for (const route of routes) {
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1]!;
      const b = route[i]!;
      const x = (a.column + b.column) * tileSize / 2;
      const z = (a.row + b.row) * tileSize / 2;
      const width = Math.abs(a.column - b.column) * tileSize;
      const depth = Math.abs(a.row - b.row) * tileSize;
      box(scene, dark, x, -.01, z, width + .38, .08, depth + .38);
      box(scene, edge, x, .036, z, width + .1, .02, depth + .1);
      tank(scene, copper, x, .052, z, .14, .06);
      const beacon = tank(scene, hazard, x, .09, z, .09, .025);
      bridgeBeacons.push(beacon);
    }
  }

  function platform(parent: THREE.Group, width: number, depth: number, remote: boolean) {
    box(parent, dark, 0, -.09, 0, width + .24, .17, depth + .24);
    box(parent, remote ? shutter : steel, 0, .01, 0, width, .2, depth);
    for (const x of [-width / 2 + .09, width / 2 - .09]) {
      box(parent, remote ? dark : edge, x, .125, 0, .045, .045, depth - .18);
      for (const z of [-depth / 2 + .15, depth / 2 - .15]) {
        box(parent, remote ? shutter : hazard, x, .16, z, .22, .065, .22);
      }
    }
  }

  function place(site: FactorySite, width: number, depth: number, remote = false) {
    const group = new THREE.Group();
    const { column, row } = factorySites[site];
    group.position.set(column * tileSize, 0, row * tileSize);
    group.name = site;
    scene.add(group);
    if (width > 0 && depth > 0) platform(group, width, depth, remote);
    return group;
  }

  function facility(parent: THREE.Group, color: THREE.MeshBasicMaterial, ringScale = 1): Facility {
    const power = new THREE.Group();
    power.name = 'powered equipment';
    const effect = new THREE.Group();
    const pulse = new THREE.MeshBasicMaterial({ color: color.color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    halo(effect, pulse, 0, .16, 0, ringScale);
    parent.add(power, effect);
    effect.visible = false;
    const unit: Facility = { power, effect, ignition: Infinity, animate: [] };
    unit.animate.push(time => {
      const age = time - unit.ignition;
      effect.visible = age >= 0 && age < 1.25;
      if (!effect.visible) return;
      effect.scale.set(1.05 + age * 1.55, 1, 1.05 + age * 1.55);
      pulse.opacity = (1 - age / 1.25) * .65;
    });
    return unit;
  }

  // =========================================================================
  // NODE 0 · CENTER: 4-CORE CPU DIE (Core 0 online at spawn; Cores 1–3 sleep)
  // =========================================================================
  const cpuBay = place('cpu', 3.05, 3.05);
  const cpuUnit = facility(cpuBay, amber, 1.35);
  // Die substrate & copper interconnect pins
  box(cpuBay, armor, 0, .24, 0, 2.75, .28, 2.75);
  box(cpuBay, dark, 0, .40, 0, 2.45, .08, 2.45);
  for (let pin = -3; pin <= 3; pin++) {
    box(cpuBay, copper, pin * .34, .16, 1.44, .11, .08, .12);
    box(cpuBay, copper, pin * .34, .16, -1.44, .11, .08, .12);
    box(cpuBay, copper, 1.44, .16, pin * .34, .12, .08, .11);
    box(cpuBay, copper, -1.44, .16, pin * .34, .12, .08, .11);
  }

  const coreOffsets = [
    { name: 'core-0', x: -.62, z: -.62 },
    { name: 'core-1', x: .62, z: -.62 },
    { name: 'core-2', x: -.62, z: .62 },
    { name: 'core-3', x: .62, z: .62 },
  ] as const;

  const cpuCores: { group: THREE.Group; power: THREE.Group; animate: Animate[] }[] = [];
  for (const [idx, { name, x, z }] of coreOffsets.entries()) {
    const coreGroup = new THREE.Group();
    coreGroup.name = name;
    coreGroup.position.set(x, .44, z);
    cpuBay.add(coreGroup);

    // Passive die block & collar (always visible so all 4 cores are clear at center!)
    box(coreGroup, steel, 0, .14, 0, 1.0, .28, 1.0);
    tank(coreGroup, dark, 0, .38, 0, .38, .28);
    tank(coreGroup, edge, 0, .54, 0, .43, .08);

    const corePower = new THREE.Group();
    corePower.name = 'powered equipment';
    coreGroup.add(corePower);

    const coreAnimate: Animate[] = [];
    halo(corePower, amber, 0, .34, 0, .42);
    halo(corePower, amber, 0, .46, 0, .42);
    fan(corePower, coreAnimate, 0, .61, 0, .33, 2.6 + idx * .35);
    const coreGlow = glow(corePower, 0xff7c38, 0, .52, .05, 1.85);
    coreAnimate.push(time => {
      coreGlow.material.opacity = .56 + Math.sin(time * 2.8 + idx) * .16;
    });
    if (idx === 0) {
      const coreLight = new THREE.PointLight(0xff773f, 3.8, 5.0);
      coreLight.position.set(0, 1.1, .6);
      corePower.add(coreLight);
      coreAnimate.push(time => {
        coreLight.intensity = 3.8 + Math.sin(time * 2.5) * .6;
      });
    }
    cpuCores.push({ group: coreGroup, power: corePower, animate: coreAnimate });
  }
  // Keep cpuUnit.power attached to Core 0's rotor so existing inspection tests & ignition pulse work cleanly.
  const centralBeacon = tank(cpuUnit.power, amber, 0, .54, 0, .14, .18);
  cpuUnit.animate.push(time => {
    centralBeacon.scale.y = .85 + .2 * Math.sin(time * 3.2);
  });

  // =========================================================================
  // NODE 0 · RING 1: SYSTEM BUS RING (physically encircles the 4-core CPU!)
  // =========================================================================
  const busRingRoot = new THREE.Group();
  busRingRoot.name = 'bus';
  busRingRoot.position.set(0, 0, 0);
  scene.add(busRingRoot);
  const busUnit = facility(busRingRoot, amber, 2.25);

  const busR = 2.18; // radius around the 4-core CPU die
  const busSides = [
    { x: 0, z: -busR, w: busR * 2 + .28, d: .36 },
    { x: 0, z: busR, w: busR * 2 + .28, d: .36 },
    { x: -busR, z: 0, w: .36, d: busR * 2 - .36 },
    { x: busR, z: 0, w: .36, d: busR * 2 - .36 },
  ];
  for (const s of busSides) {
    box(busRingRoot, dark, s.x, .03, s.z, s.w, .11, s.d);
    box(busRingRoot, copper, s.x, .095, s.z, s.w > s.d ? s.w - .12 : .14, .03, s.d > s.w ? s.d - .12 : .14);
    // Illuminated 3-channel (Address / Data / Control) traces when bus is unlocked!
    box(busUnit.power, amber, s.x, .12, s.z, s.w > s.d ? s.w - .2 : .06, .025, s.d > s.w ? s.d - .2 : .06);
  }
  // 4 Cardinal Bus Transceiver Controllers sitting directly on the encircling ring
  for (const [bx, bz] of [[busR, 0], [-busR, 0], [0, busR], [0, -busR]] as const) {
    box(busRingRoot, armor, bx, .24, bz, .52, .36, .52);
    box(busRingRoot, edge, bx, .44, bz, .56, .06, .56);
    const led = box(busUnit.power, amber, bx, .50, bz, .28, .06, .28);
    busUnit.animate.push(time => {
      led.scale.setScalar(.85 + .18 * Math.sin(time * 3.8 + bx + bz));
    });
  }
  // Animated data packets orbiting continuously around the System Bus ring!
  const ringPerimeter = busR * 8;
  for (let i = 0; i < 8; i++) {
    const pkt = box(busUnit.power, i % 2 ? amber : teal, 0, .17, 0, .16, .07, .16);
    busUnit.animate.push(time => {
      const d = ((time * 2.4 + (i / 8) * ringPerimeter) % ringPerimeter);
      const seg = busR * 2;
      if (d < seg) pkt.position.set(-busR + d, .17, -busR);
      else if (d < seg * 2) pkt.position.set(busR, .17, -busR + (d - seg));
      else if (d < seg * 3) pkt.position.set(busR - (d - seg * 2), .17, busR);
      else pkt.position.set(-busR, .17, busR - (d - seg * 3));
    });
  }
  glow(busUnit.power, 0xffb050, busR, .48, 0, 1.9).material.opacity = .36;

  // =========================================================================
  // NODE 0 · RING 2: ENCIRCLING RAM BANKS (4 corner banks around CPU & Bus!)
  // =========================================================================
  const ramRoot = new THREE.Group();
  ramRoot.name = 'ram';
  ramRoot.position.set(0, 0, 0);
  scene.add(ramRoot);
  const ramUnit = facility(ramRoot, green, 3.6);

  const ramPulses: { mesh: THREE.Mesh; start: THREE.Vector3; end: THREE.Vector3 }[] = [];
  for (const [bankIdx, corner] of ramRingCorners.entries()) {
    const cx = corner.column * tileSize;
    const cz = corner.row * tileSize;
    const bank = new THREE.Group();
    bank.position.set(cx, 0, cz);
    ramRoot.add(bank);
    platform(bank, 1.95, 1.95, false);

    // 3 DIMM modules per corner RAM bank
    for (let rack = 0; rack < 3; rack++) {
      const rx = (rack - 1) * .52;
      box(bank, armor, rx, .66, 0, .42, 1.1, 1.28);
      box(bank, edge, rx, 1.24, 0, .45, .075, 1.34);
      box(bank, dark, rx, .66, .65, .32, .92, .04);
      for (let slot = 0; slot < 4; slot++) {
        const status = box(ramUnit.power, green, cx + rx, .34 + .2 * slot, cz + .68, .24, .032, .04);
        ramUnit.animate.push(time => {
          status.scale.x = .15 + .14 * (.5 + .5 * Math.sin(time * 3.1 - slot - bankIdx * 1.1 - rack));
        });
      }
    }
    glow(ramUnit.power, 0x45d9ac, cx, .72, cz + .4, 1.9).material.opacity = .38;

    // Memory trace conduit directly linking each RAM corner bank into the encircling System Bus Ring!
    const busJoin = new THREE.Vector3(Math.sign(cx) * busR, .08, Math.sign(cz) * busR);
    const bankJoin = new THREE.Vector3(cx * .82, .08, cz * .82);
    const mid = busJoin.clone().lerp(bankJoin, .5);
    const span = busJoin.distanceTo(bankJoin);
    const trace = box(ramRoot, dark, mid.x, .02, mid.z, .26, .09, span);
    trace.rotation.y = Math.atan2(bankJoin.x - busJoin.x, bankJoin.z - busJoin.z);
    const glowTrace = box(ramUnit.power, green, mid.x, .08, mid.z, .08, .025, span);
    glowTrace.rotation.y = trace.rotation.y;
    const p = box(ramUnit.power, green, 0, .12, 0, .09, .04, .28);
    p.rotation.y = trace.rotation.y;
    ramPulses.push({ mesh: p, start: busJoin, end: bankJoin });
  }
  ramUnit.animate.push(time => {
    for (const [idx, item] of ramPulses.entries()) {
      item.mesh.position.lerpVectors(item.start, item.end, (time * .9 + idx * .25) % 1);
    }
  });

  // =========================================================================
  // NODE 0 · NORTH OUTER BAY: STORAGE BUS + DATABASE
  // =========================================================================
  const dbBay = place('database', 3.05, 2.65);
  const dbUnit = facility(dbBay, violet, 1.35);
  const door = new THREE.Group();
  dbBay.add(door);
  box(dbBay, armor, 0, .77, -.12, 2.45, 1.32, 1.72);
  box(dbBay, steel, 0, 1.47, -.16, 2.62, .18, 1.82);
  box(dbBay, dark, 0, .65, .76, 1.35, 1.09, .12);
  for (let slat = 0; slat < 6; slat++) {
    box(door, slat % 2 ? shutter : edge, 0, .23 + slat * .152, .84, 1.25, .128, .06);
  }
  for (const x of [-1.08, 1.08]) {
    box(dbBay, edge, x, .76, .78, .26, 1.26, .2);
    box(dbUnit.power, violet, x, .99, .90, .12, .48, .035);
  }
  for (let beam = -2; beam <= 2; beam++) {
    box(dbBay, edge, beam * .44, 1.59, -.15, .12, .1, 1.65);
  }
  box(dbUnit.power, violet, 0, 1.33, .82, 1.34, .07, .08);
  glow(dbUnit.power, 0x8570ff, 0, .94, .92, 2.3).material.opacity = .55;

  // =========================================================================
  // NODE 0 · SOUTH OUTER BRIDGE: GPU PCIe BUS -> 4-LANE GPU ACCELERATOR
  // =========================================================================
  const gpuBusBay = place('gpuBus', 1.65, 1.5);
  const gpuBusUnit = facility(gpuBusBay, teal, 1.05);
  box(gpuBusBay, armor, 0, .34, 0, 1.28, .44, 1.08);
  box(gpuBusBay, edge, 0, .58, 0, 1.34, .06, 1.14);
  for (let lane = 0; lane < 4; lane++) {
    const lx = (lane - 1.5) * .26;
    box(gpuBusBay, dark, lx, .64, 0, .12, .05, .92);
    const bar = box(gpuBusUnit.power, teal, lx, .68, 0, .09, .04, .82);
    gpuBusUnit.animate.push(time => {
      bar.scale.z = .55 + .35 * Math.sin(time * 4.5 + lane * .8);
    });
  }
  glow(gpuBusUnit.power, 0x51d5ed, 0, .72, 0, 1.65).material.opacity = .44;

  const gpuBay = place('gpu', 3.25, 2.75);
  const gpuUnit = facility(gpuBay, teal, 1.4);
  const futurePad = box(gpuBay, dark, 0, .15, 0, 2.5, .09, 1.85);
  for (const x of [-1.14, 1.14]) box(gpuBay, hazard, x, .19, 0, .07, .025, 1.58);
  for (const x of [-1.0, 1.0]) {
    tank(gpuUnit.power, steel, x, .76, -.42, .41, 1.2);
    tank(gpuUnit.power, edge, x, 1.38, -.42, .31, .15);
    for (const y of [.46, 1.06]) halo(gpuUnit.power, teal, x, y, -.42, .43);
  }
  box(gpuUnit.power, dark, 0, .53, .56, 2.48, .48, .70);
  for (let lane = 0; lane < 4; lane++) {
    const x = (lane - 1.5) * .55;
    box(gpuUnit.power, steel, x, .69, .55, .46, .44, .72);
    box(gpuUnit.power, teal, x, .93, .55, .32, .043, .46);
    fan(gpuUnit.power, gpuUnit.animate, x, .96, .57, .17, 6);
  }
  const gpuGlow = glow(gpuUnit.power, 0x50c9ff, 0, .89, -.36, 3.5);
  gpuUnit.animate.push(time => { gpuGlow.material.opacity = .48 + .16 * Math.sin(time * 2.8); });
  steam(gpuUnit, 1.0, 1.48, -.42, 0x8bccdc);

  // =========================================================================
  // NODE 0 · EAST OUTER BAY: OPTIC ARRAY (COMPUTER VISION PERIPHERAL)
  // =========================================================================
  const cameraBay = place('camera', 1.9, 1.9);
  const cameraUnit = facility(cameraBay, opticBlue, 1.15);
  box(cameraBay, armor, 0, .30, 0, 1.42, .42, 1.42);
  box(cameraBay, edge, 0, .54, 0, 1.50, .06, 1.50);
  tank(cameraBay, dark, 0, .78, 0, .42, .42);
  const cameraRing = halo(cameraUnit.power, opticBlue, 0, 1.02, 0, .44);
  const cameraTurret = new THREE.Group();
  cameraTurret.position.set(0, 1.08, 0);
  cameraBay.add(cameraTurret);
  box(cameraTurret, steel, 0, .14, 0, .56, .28, .66);
  tank(cameraTurret, dark, 0, .14, .42, .18, .22).rotation.x = Math.PI / 2;
  const lensGlowMesh = tank(cameraUnit.power, green, 0, 1.22, 0, .16, .08);
  const scanBeam = new THREE.Mesh(
    new THREE.ConeGeometry(.62, 1.55, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x9acbff,
      transparent: true,
      opacity: .16,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  scanBeam.position.set(0, .12, 1.05);
  scanBeam.rotation.x = -Math.PI / 2;
  const beamHolder = new THREE.Group();
  beamHolder.position.set(0, 1.08, 0);
  beamHolder.add(scanBeam);
  cameraUnit.power.add(beamHolder);
  cameraUnit.animate.push(time => {
    const sweep = Math.sin(time * 1.1) * .72;
    cameraTurret.rotation.y = sweep;
    beamHolder.rotation.y = sweep;
    cameraRing.scale.setScalar(.96 + .05 * Math.sin(time * 2.6));
    lensGlowMesh.rotation.y = time * 1.5;
  });
  glow(cameraUnit.power, 0x9acbff, 0, 1.18, 0, 1.75).material.opacity = .42;

  // External bus conduits from the System Bus Ring to Database (Storage Bus), GPU Bus -> GPU (PCIe Bus), and Vision Optic Array.
  const links: { pulses: THREE.Mesh[]; start: THREE.Vector3; end: THREE.Vector3; active: () => boolean }[] = [];
  function conduit(startPos: THREE.Vector3, endPos: THREE.Vector3, color: THREE.MeshBasicMaterial, active: () => boolean) {
    const start = startPos.clone().setY(.07);
    const end = endPos.clone().setY(.07);
    const midpoint = start.clone().lerp(end, .5);
    const span = start.distanceTo(end);
    const shaft = box(scene, dark, midpoint.x, -.04, midpoint.z, .32, .14, span);
    shaft.rotation.y = Math.atan2(end.x - start.x, end.z - start.z);
    const stripe = box(scene, steel, midpoint.x, .038, midpoint.z, .12, .03, span);
    stripe.rotation.y = shaft.rotation.y;
    const pulses = Array.from({ length: 3 }, () => box(scene, color, 0, .08, 0, .085, .038, .42));
    for (const pulse of pulses) pulse.rotation.y = shaft.rotation.y;
    links.push({ pulses, start, end, active });
  }
  let currentState: FoundryState | undefined;
  conduit(new THREE.Vector3(0, 0, -busR), dbBay.position, violet, () => Boolean(currentState?.dbBus));
  conduit(new THREE.Vector3(0, 0, busR), gpuBusBay.position, teal, () => Boolean(currentState?.gpuBus));
  conduit(gpuBusBay.position, gpuBay.position, teal, () => Boolean(currentState?.gpuBus && currentState?.gpu));
  conduit(new THREE.Vector3(busR, 0, 0), cameraBay.position, opticBlue, () => Boolean(currentState?.visionBus));

  // =========================================================================
  // SCATTERED PEER COMPUTE NODES (identical concentric layout — dormant!)
  // =========================================================================
  for (const peerSite of peerNodeSites) {
    const peer = place(peerSite, 4.9, 4.9, true);
    // Identical 4-core CPU die at center (dormant)
    box(peer, dark, 0, .20, 0, 1.95, .22, 1.95);
    for (const [cx, cz] of [[-.44, -.44], [.44, -.44], [-.44, .44], [.44, .44]] as const) {
      box(peer, shutter, cx, .40, cz, .70, .24, .70);
      tank(peer, dark, cx, .56, cz, .24, .12);
    }
    // Identical encircling System Bus ring (dormant)
    const pr = 1.48;
    box(peer, copper, 0, .14, -pr, pr * 2 + .18, .07, .22);
    box(peer, copper, 0, .14, pr, pr * 2 + .18, .07, .22);
    box(peer, copper, -pr, .14, 0, .22, .07, pr * 2 - .22);
    box(peer, copper, pr, .14, 0, .22, .07, pr * 2 - .22);
    // Identical 4 encircling corner RAM banks (dormant)
    for (const [rx, rz] of [[-1.92, -1.92], [1.92, -1.92], [-1.92, 1.92], [1.92, 1.92]] as const) {
      box(peer, shutter, rx, .48, rz, .82, .72, .82);
      box(peer, steel, rx, .86, rz, .86, .06, .86);
    }
    // Remote discovery beacon
    tank(peer, dark, 0, .74, 0, .11, .35);
    tank(peer, red, 0, .95, 0, .09, .08);
    glow(peer, 0xee5247, 0, .98, 0, .9).material.opacity = .38;
  }

  // =========================================================================
  // SCATTERED SHARED DISTRIBUTED SYSTEMS (unlocked via Networking / DistSys)
  // =========================================================================
  // 1. API Gateway / Load Balancer
  const gatewayHub = place('gateway', 2.45, 2.35, true);
  box(gatewayHub, shutter, 0, .48, 0, 1.85, .74, 1.65);
  box(gatewayHub, steel, 0, .91, 0, 1.72, .16, 1.52);
  for (const ax of [-.52, 0, .52]) {
    tank(gatewayHub, dark, ax, 1.38, 0, .1, .82);
    tank(gatewayHub, copper, ax, 1.82, 0, .14, .1);
  }
  const dish = tank(gatewayHub, armor, 0, 1.65, -.38, .52, .14);
  dish.rotation.z = .56;

  // 2. Message Queue / Event Broker
  const queueHub = place('queue', 2.55, 2.25, true);
  box(queueHub, dark, 0, .25, 0, 2.05, .28, 1.65);
  for (let lane = -1; lane <= 1; lane++) {
    box(queueHub, shutter, 0, .62, lane * .48, 1.88, .44, .32);
    box(queueHub, edge, 0, .86, lane * .48, 1.92, .05, .36);
  }
  tank(queueHub, copper, -.85, 1.05, 0, .22, .38);

  // 3. Replicated DB Cluster (quorum of 3 storage vaults)
  const dbClusterHub = place('dbCluster', 2.65, 2.55, true);
  for (const [vx, vz] of [[-.62, -.45], [.62, -.45], [0, .58]] as const) {
    tank(dbClusterHub, shutter, vx, .68, vz, .48, 1.15);
    tank(dbClusterHub, edge, vx, 1.28, vz, .52, .1);
    halo(dbClusterHub, copper, vx, .92, vz, .50);
  }

  // Edge marker bollards on Node 0
  for (const [column, row] of [[-3, 1], [3, -1], [-1, -3], [1, 3]] as const) {
    const x = column * tileSize;
    const z = row * tileSize;
    tank(scene, dark, x, .26, z, .09, .58);
    tank(scene, red, x, .58, z, .085, .07);
    glow(scene, 0xee5247, x, .60, z, .72).material.opacity = .38;
  }

  const facilities = [cpuUnit, busUnit, ramUnit, dbUnit, gpuBusUnit, gpuUnit, cameraUnit];
  let previous: FoundryState | undefined;
  let openSince = -Infinity;
  let isRealtime = false;

  function update(state: FoundryState, time: number, flash: boolean) {
    currentState = state;
    cpuUnit.power.visible = true;
    // Individual cores on the 4-core center die power up as cpuCores grows 1 -> 4!
    for (let i = 0; i < cpuCores.length; i++) {
      cpuCores[i]!.power.visible = i < state.cpuCores;
    }
    busUnit.power.visible = state.bus;
    ramUnit.power.visible = state.ram;
    dbUnit.power.visible = state.database;
    gpuBusUnit.power.visible = state.gpuBus;
    gpuUnit.power.visible = state.gpu;
    cameraUnit.power.visible = state.vision;
    futurePad.visible = !state.gpu;
    isRealtime = state.realtime;

    for (const beacon of bridgeBeacons) {
      beacon.material = state.realtime ? teal : hazard;
    }

    const before = previous;
    const dbUnlocked = state.database && !before?.database;
    if (dbUnlocked) openSince = before && flash ? time : -Infinity;

    if (before && flash) {
      const newRecord = state.records !== before.records &&
        Object.entries(state.records).some(([k, v]) => before.records[k] !== v);
      const newWave = state.wavesSettled > before.wavesSettled;
      if (state.cpuCores > before.cpuCores || state.cyclesLeft < before.cyclesLeft || newWave) cpuUnit.ignition = time;
      if (state.bus && (!before.bus || newWave)) busUnit.ignition = time;
      if (state.ram && (!before.ram || newWave)) ramUnit.ignition = time;
      if (state.database && (dbUnlocked || newRecord)) dbUnit.ignition = time;
      if (state.gpuBus && (!before.gpuBus || state.gpuWavesTotal > before.gpuWavesTotal)) gpuBusUnit.ignition = time;
      if (state.gpu && (!before.gpu || state.gpuWavesTotal > before.gpuWavesTotal)) gpuUnit.ignition = time;
      if (state.vision && (!before.vision || state.framesProcessed > before.framesProcessed)) cameraUnit.ignition = time;
    }
    previous = state;
  }

  function animate(time: number) {
    const doorTravel = dbUnit.power.visible ? Math.min((time - openSince) / .95, 1) : 0;
    for (const [index, slat] of door.children.entries()) {
      slat.position.y = Math.min(.23 + index * .152 + doorTravel * .9, 1.22);
    }
    for (const core of cpuCores) {
      if (core.power.visible) for (const tick of core.animate) tick(time);
    }
    for (const unit of facilities) {
      if (unit.power.visible) for (const tick of unit.animate) tick(time);
      else unit.effect.visible = false;
    }
    const speed = isRealtime ? .36 : .18;
    for (const { pulses, start, end, active } of links) {
      const show = active();
      for (const [index, pulse] of pulses.entries()) {
        pulse.visible = show;
        pulse.position.lerpVectors(start, end, (speed * time + index / pulses.length) % 1);
      }
    }
  }

  function dispose() {
    terrain.dispose();
    const geometries = new Set([cube, cylinder, ring]);
    const materials = new Set<THREE.Material>();
    scene.traverse(object => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Sprite) {
        materials.add(object.material as THREE.Material);
      }
    });
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    mist.dispose();
  }

  return { scene, update, animate, dispose };
}
