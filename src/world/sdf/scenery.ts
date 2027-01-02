import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { RouteData } from '../chunkFormat';
import { siteFor } from '../placement';
import { roadPose } from '../road';
import { blend, box, cone, meshSdf, sphere, union, type Sdf } from './sdf';

const mat = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.95, flatShading: true });
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// Chorten: stepped square base, rounded dome, tapering spire.
function chorten() {
  const white = union(
    box(0.4, 1.8, 0.4, 1.8), box(1.05, 1.4, 0.3, 1.4), box(1.55, 1.05, 0.25, 1.05),
    blend(0.5, sphere(0, 2.7, 0, 1.05), cone(0, 0, 1.7, 2.7, 0.7, 1.05)),
    box(3.9, 0.45, 0.3, 0.45),
  );
  const gold = union(cone(0, 0, 4.1, 5.8, 0.42, 0.08), sphere(0, 6, 0, 0.22));
  return {
    white: meshSdf(white, v(-2.2, -0.2, -2.2), v(2.2, 4.5, 2.2), 0.16),
    gold: meshSdf(gold, v(-0.8, 3.9, -0.8), v(0.8, 6.4, 0.8), 0.11),
  };
}

// Eroded clay pinnacles: several melted cones with rain gullies down the sides.
function pinnacle(seed: number) {
  const spires: Sdf = blend(2.5,
    cone(0, 0, -2, 13, 6, 0.6),
    cone(3.5, 1 + (seed % 3), -2, 8 + seed, 4, 0.4),
    cone(-3, -2.5 + seed, -2, 10 - seed, 4.5, 0.4),
  );
  const eroded: Sdf = (x, y, z) => {
    const gully = Math.sin(Math.atan2(z, x) * 11 + seed * 3 + Math.sin(y * 0.6)) * 0.55;
    return spires(x, y, z) + gully * THREE.MathUtils.clamp(1 - y / 15, 0, 1) + Math.sin(y * 2.4) * 0.12;
  };
  return meshSdf(eroded, v(-10, -2, -10), v(10, 16, 10), 0.55);
}

function boulder(seed: number) {
  const lumps = blend(0.8, sphere(0, 0.5, 0, 1.3), sphere(1, 0.3, 0.4, 0.8), sphere(-0.7, 0.6, -0.6, 0.9));
  const rough: Sdf = (x, y, z) =>
    lumps(x, y, z) + 0.18 * Math.sin(x * 3.1 + seed) * Math.sin(y * 3.7) * Math.sin(z * 2.9 + seed * 2);
  return meshSdf(rough, v(-2.5, -1.2, -2.5), v(2.5, 2.4, 2.5), 0.4);
}

export async function buildSdfScenery(world: RAPIER.World, scene: THREE.Scene, route: RouteData): Promise<void> {
  const { road, landmarks } = route.manifest;
  const site = siteFor(route);

  let seed = 23;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // Places one shape beside road point i, if it is clear of every part of the road.
  const place = async (parts: [THREE.BufferGeometry, THREE.Material][], i: number, side: number, gap: number, scale: number) => {
    const k = THREE.MathUtils.clamp(Math.round(i), 1, road.length - 2);
    const { x, z, yaw } = roadPose(road, k);
    const px = x + Math.cos(yaw) * side, pz = z - Math.sin(yaw) * side;
    const r = (parts[0][0].boundingSphere ?? (parts[0][0].computeBoundingSphere(), parts[0][0].boundingSphere!)).radius;
    const reach = r * scale * 0.6;
    if (!site.free(px, pz, reach, gap - reach)) return null;
    const f = await site.footprint(px, pz, reach);
    if (!f) return null; // outside the map
    const y = f.low; // seat it on the lowest ground under it, so no edge hangs in the air
    site.claim(px, pz, reach);
    for (const [geometry, material] of parts) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(px, y - 0.2, pz);
      mesh.scale.setScalar(scale);
      mesh.rotation.y = random() * Math.PI * 2;
      scene.add(mesh);
    }
    return { x: px, y, z: pz };
  };

  const stupa = chorten();
  const white = mat(0xeee8da), gold = mat(0xd9a520), clay = mat(0xcdb275), stone = mat(0x777064);
  const desert = (route.manifest.biome ?? 'desert') === 'desert';
  for (const mark of desert ? landmarks : []) {
    for (const offset of [-22, -17, 24]) {
      const at = await place([[stupa.white, white], [stupa.gold, gold]], mark.roadIndex + offset,
        offset < 0 ? 9 : -9, 7.5, 1);
      if (at) world.createCollider(RAPIER.ColliderDesc.cylinder(2, 1.8).setTranslation(at.x, at.y + 1.7, at.z));
    }
  }

  const lamayuru = landmarks.find((m) => m.name.startsWith('Lamayuru'));
  if (lamayuru) { // the "moonland"
    const shapes = [0, 1, 2].map(pinnacle);
    for (let k = 0; k < 40; k++) {
      const side = (random() < 0.5 ? -1 : 1) * (40 + random() * 110);
      await place([[shapes[k % 3], clay]], lamayuru.roadIndex - 90 + random() * 120, side, 30, 0.6 + random() * 0.9);
    }
  }

  const rocks = [boulder(1), boulder(4)];
  for (let i = 10; i < road.length - 10; i += 14) {
    const side = (random() < 0.5 ? -1 : 1) * (8 + random() * 14);
    await place([[rocks[i % 2], stone]], i, side, 7.5, 0.5 + random() * 0.9);
  }
}
