import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { regionalHouse, regionFor, type Region } from './architecture/regional';
import { CONFIG } from '../config';
import { prototype, Scatter } from './instances';
import { TREES } from './vegetation';
import type { RouteData } from './chunkFormat';
import { buildLandmarks } from './landmarks';
import { MONASTERIES, MONASTERY_RADIUS, MONASTERY_SCALE } from './monastery';
import { siteFor } from './placement';
import { roadPose } from './road';

const mat = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true });
const STONE = mat(0x777064), DARK = mat(0x2d2420), WOOD = mat(0x65432c);
const FLAGS = [0x2b6fd6, 0xf4f4f4, 0xd63a2f, 0x2f9e4f, 0xf2c230].map(
  (c) => new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide }));
const unitBox = new THREE.BoxGeometry(1, 1, 1);
const flagShape = new THREE.PlaneGeometry(0.45, 0.35);

type Kind = { width: number; height: number; depth: number; geometry: THREE.BufferGeometry; material: THREE.Material };

export async function buildProps(world: RAPIER.World, scene: THREE.Scene, route: RouteData): Promise<void> {
  const { road, roadWidth, landmarks } = route.manifest;
  const site = siteFor(route);
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  const mesh = (geometry: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number,
    sx: number, sy: number, sz: number, yaw = 0) => {
    const object = new THREE.Mesh(geometry, m);
    object.position.set(x, y, z);
    object.scale.set(sx, sy, sz);
    object.rotation.y = yaw;
    scene.add(object);
  };
  const beside = (i: number, side: number) => {
    const { x, z, yaw } = roadPose(road, THREE.MathUtils.clamp(Math.round(i), 1, road.length - 2));
    return { x: x + Math.cos(yaw) * side, z: z - Math.sin(yaw) * side, yaw };
  };

  // Monasteries go first, on the flattest of several spots, so nothing else takes them.
  for (const { match, build } of MONASTERIES) {
    const mark = landmarks.find((m) => match.test(m.name));
    if (!mark) continue;
    // First choice: ahead of the driver with a clear view. Otherwise the flattest spot beside the road.
    let best: { x: number; z: number; high: number; slope: number } | null =
      await site.ahead(mark.roadIndex, MONASTERY_RADIUS, 10, 30);
    if (!best) search: for (const offset of [0, -20, 20, -40, 40, -70, 70, -100, 100]) {
      for (const side of [80, -80, 95, -95, 115, -115, 150, -150, 200, -200]) {
        const at = beside(mark.roadIndex + offset, side);
        if (!site.free(at.x, at.z, MONASTERY_RADIUS)) continue;
        const f = await site.footprint(at.x, at.z, MONASTERY_RADIUS);
        if (!f || (best && f.high - f.low >= best.slope)) continue;
        best = { x: at.x, z: at.z, high: f.high, slope: f.high - f.low };
        if (best.slope < 3) break search; // level enough
      }
    }
    if (!best) {
      console.warn(`No room found for the monastery at ${mark.name}`);
      continue;
    }
    const group = build();
    group.position.set(best.x, best.high, best.z);
    group.rotation.y = site.faceDriver(best.x, best.z, mark.roadIndex);
    group.scale.setScalar(MONASTERY_SCALE);
    scene.add(group);
    site.settle(best.x, best.z, MONASTERY_RADIUS, mark.roadIndex);
  }

  await buildLandmarks(scene, route); // before the villages, so they get room

  // Outside Ladakh there are no prayer flags, just trees around each place.
  const desert = (route.manifest.biome ?? 'desert') === 'desert';

  // Prayer flags: each pole reaches down to its own patch of ground.
  for (const { roadIndex } of desert ? landmarks : []) {
    const i = Math.min(roadIndex + 6, road.length - 2);
    const p = roadPose(road, i);
    const half = roadWidth / 2 + 2.5;
    const top = p.y + 7;
    for (const x of [-half, half]) {
      const at = beside(i, x);
      const low = (await site.ground(at.x, at.z)) ?? p.y;
      mesh(unitBox, DARK, at.x, (top + low - 0.5) / 2, at.z, 0.2, top - low + 0.5, 0.2);
    }
    for (let k = 0; k <= 30; k++) {
      const t = k / 30, at = beside(i, -half + 2 * half * t);
      mesh(flagShape, FLAGS[k % 5], at.x, top - 0.2 - 4.8 * t * (1 - t), at.z, 1, 1, 1, p.yaw);
    }
  }

  // A low stone wall round a compound, built in short pieces that follow the ground.
  const compoundWall = async (x: number, z: number, yaw: number, size: number) => {
    const half = size / 2, step = size / Math.ceil(size / 1.5);
    const turn = new THREE.Vector3();
    for (let side = 0; side < 4; side++) {
      for (let t = -half + step / 2; t < half; t += step) {
        if (side === 0 && Math.abs(t) < 1.8) continue; // gate
        turn.set(t, 0, half).applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw + (side * Math.PI) / 2);
        const low = await site.ground(x + turn.x, z + turn.z);
        if (low === null) continue;
        mesh(unitBox, STONE, x + turn.x, low + 0.2, z + turn.z, step + 0.1, 1.4, 0.35, yaw + (side * Math.PI) / 2);
      }
    }
  };

  // Buildings and plants are instanced: a few shapes, drawn many times.
  const scatter = new Scatter();
  const biome = route.manifest.biome ?? 'desert';
  const far = CONFIG.loadRadius + 250;
  // A set of houses and shops for each region on this stage, built once.
  const sets = new Map<Region, { homes: Kind[]; shops: Kind[] }>();
  const kitFor = (region: Region) => {
    if (!sets.has(region)) {
      const make = (seed: number, shop: boolean) => {
        const { model, width, height, depth } = regionalHouse(region, seed, shop);
        return { width, height, depth, ...prototype(model) };
      };
      sets.set(region, {
        homes: [3, 1108, 2214, 3321, 4427, 5533, 6640, 7741].map((n) => make(n, false)),
        shops: [911, 1922, 2933, 3944].map((n) => make(n, true)),
      });
    }
    return sets.get(region)!;
  };
  const footing = prototype(new THREE.Mesh(unitBox, STONE));
  const one = new THREE.Vector3(1, 1, 1);
  const size = new THREE.Vector3();

  const plant = (x: number, y: number, z: number) => {
    const kind = random() < 0.2 ? TREES.shrub
      : biome === 'plains' ? TREES.broadleaf : biome === 'forest' ? TREES.pine : TREES.poplar;
    const s = 0.7 + random() * 0.6;
    scatter.add(kind, far, x, y - 0.2, z, size.setScalar(s), random() * 6.3, 0.85 + random() * 0.3);
  };

  // Between places, plains and forest get groves along the road.
  if (!desert) {
    for (let i = 10; i < road.length - 10; i += 3) {
      for (let k = 0; k < 2; k++) {
        const at = beside(i, (random() < 0.5 ? -1 : 1) * (10 + random() * 60));
        if (!site.free(at.x, at.z, 1.5)) continue;
        const y = await site.ground(at.x, at.z);
        if (y !== null) plant(at.x, y, at.z);
      }
    }
  }

  // Stands one building on a stone footing, if the ground there allows it.
  const build = async (kind: Kind, at: { x: number; z: number }, yaw: number, space: number) => {
    const { width, height, depth } = kind;
    if (!site.free(at.x, at.z, space)) return false;
    const f = await site.footprint(at.x, at.z, Math.hypot(width, depth) / 2 + 0.5);
    if (!f || f.high - f.low > 3) return false; // too steep to build on
    const floor = f.high - 0.1, below = floor - f.low + 0.8;
    scatter.add(footing, far, at.x, floor + 0.1 - below / 2, at.z, size.set(width + 0.6, below, depth + 0.6), yaw);
    scatter.add(kind, far, at.x, floor, at.z, one, yaw, 0.85 + random() * 0.15);
    const turn = new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
    world.createCollider(RAPIER.ColliderDesc.cuboid(width / 2, height / 2, depth / 2)
      .setTranslation(at.x, floor + 0.55 + height / 2, at.z).setRotation(turn));
    site.claim(at.x, at.z, space);
    return true;
  };

  for (const { name, roadIndex } of landmarks) {
    if (/ La$/.test(name)) continue; // high passes are bare
    const region = regionFor(name, route.manifest.name, biome);
    const { homes, shops } = kitFor(region);
    // Cities are busier than mountain villages.
    const urban=/Delhi|Chandigarh|Panipat|Ambala|Manali|Kullu|Mandi|^Leh$|^Kargil$|Srinagar/.test(name);
    const wanted=urban?48:region==='ladakh'?10:18;
    const toRoad = (side: number) => (side > 0 ? -Math.PI / 2 : Math.PI / 2);
    // A short bazaar first: shops close to the road, facing it.
    for (let tries = 0, open = 0; tries < 60 && open < (urban?12:5); tries++) {
      const side = (tries % 2 ? 1 : -1) * 12.5;
      const at = beside(roadIndex + (random() - 0.5) * (urban?54:24), side);
      const kind = shops[open % shops.length];
      if (await build(kind, at, at.yaw + toRoad(side), kind.width / 2 + 0.6)) open++;
    }
    for (let tries = 0, houses = 0; tries < 400 && houses < wanted; tries++) {
      const side = (random() < 0.5 ? -1 : 1) * (20 + random() * 45);
      const at = beside(roadIndex + (random() - 0.5) * (urban?92:60), side);
      const kind = homes[Math.floor(random() * homes.length)];
      const radius = Math.hypot(kind.width, kind.depth) / 2 + 0.5;
      const walled = region === 'ladakh' && houses % 5 === 0;
      const yaw = at.yaw + toRoad(side) + random() * 0.4 - 0.2;
      if (!(await build(kind, at, yaw, walled ? radius + 3 : radius))) continue;
      if (walled) await compoundWall(at.x, at.z, yaw, radius * 2 + 4);
      houses++;
    }

    for (let tries = 0, plants = 0; tries < 200 && plants < 45; tries++) {
      const at = beside(roadIndex + (random() - 0.5) * 70, (random() < 0.5 ? -1 : 1) * (9 + random() * 45));
      if (!site.free(at.x, at.z, 1.2)) continue;
      const y = await site.ground(at.x, at.z);
      if (y === null) continue;
      plant(at.x, y, at.z);
      site.claim(at.x, at.z, 0.8);
      plants++;
    }
  }
  scatter.flush(scene);
}
