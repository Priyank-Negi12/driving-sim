import type { RouteData } from './chunkFormat';
import { roadPose } from './road';
import { waterAt } from './water';

// One shared answer to "how high is the ground here?" and "is this spot taken?".
function createSite({ manifest, loadChunk, nearby }: RouteData) {
  const { chunkSize, cellSize, road } = manifest;
  const n = chunkSize / cellSize + 1;
  const known = new Set(manifest.chunks.map(([i, j]) => `${i}_${j}`));
  const cache = new Map<string, Promise<Float32Array>>();
  const taken: { x: number; z: number; r: number }[] = [];

  // Height on the drawn triangle itself (see grid.ts), not just the nearest sample.
  async function ground(x: number, z: number): Promise<number | null> {
    const i = Math.floor(x / chunkSize), j = Math.floor(z / chunkSize), key = `${i}_${j}`;
    if (!known.has(key)) return null;
    if (!cache.has(key)) cache.set(key, loadChunk(i, j));
    const h = await cache.get(key)!;
    const gx = (x - i * chunkSize) / cellSize, gz = (z - j * chunkSize) / cellSize;
    const c = Math.min(Math.floor(gx), n - 2), r = Math.min(Math.floor(gz), n - 2);
    const fx = gx - c, fz = gz - r;
    const at = (row: number, col: number) => h[row * n + col];
    const height = fx + fz <= 1
      ? at(r, c) + (at(r, c + 1) - at(r, c)) * fx + (at(r + 1, c) - at(r, c)) * fz
      : at(r + 1, c + 1) + (at(r + 1, c) - at(r + 1, c + 1)) * (1 - fx) + (at(r, c + 1) - at(r + 1, c + 1)) * (1 - fz);
    // Under water (or right at the edge) counts as no ground, so nothing is placed there.
    const water = waterAt(x, z);
    return water !== null && height < water + 0.4 ? null : height;
  }

  // Lowest and highest ground under a circle of radius r.
  async function footprint(x: number, z: number, r: number): Promise<{ low: number; high: number } | null> {
    let low = Infinity, high = -Infinity;
    for (const ring of [0, 0.5, 1]) {
      for (let a = 0; a < (ring ? 12 : 1); a++) {
        const h = await ground(x + Math.cos((a * Math.PI) / 6) * r * ring, z + Math.sin((a * Math.PI) / 6) * r * ring);
        if (h === null) return null;
        low = Math.min(low, h);
        high = Math.max(high, h);
      }
    }
    return { low, high };
  }

  const free = (x: number, z: number, r: number, roadGap = 6) =>
    (nearby?.(x,z,r+roadGap) ?? road).every((p) => Math.hypot(p[0] - x, p[2] - z) > r + roadGap) &&
    taken.every((t) => Math.hypot(t.x - x, t.z - z) > r + t.r);
  const claim = (x: number, z: number, r: number) => taken.push({ x, z, r });

  // Big landmarks already standing, so a later one is not hidden behind them.
  const big: { x: number; z: number; r: number }[] = [];

  // Where a driver first sees a place: the same point main.ts starts you at with ?at=.
  const viewpoint = (roadIndex: number) =>
    roadPose(road, Math.min(Math.max(2, roadIndex - 15), road.length - 2));

  // Can the upper part of the model be seen from there, or is a hill or landmark in the way?
  async function visible(from: { x: number; y: number; z: number }, x: number, z: number, top: number, r: number) {
    const dx = x - from.x, dz = z - from.z, length = Math.hypot(dx, dz), eye = from.y + 3;
    for (let d = 8; d < length - r; d += 8) {
      const t = d / length, px = from.x + dx * t, pz = from.z + dz * t;
      if (big.some((b) => Math.hypot(b.x - px, b.z - pz) < b.r)) return false;
      const h = await ground(px, pz); // null is water or off the map: nothing in the way
      if (h !== null && h > eye + (top - eye) * t) return false;
    }
    return true;
  }

  return {
    ground,
    footprint,
    free,
    claim,
    viewpoint,
    // A spot ahead of the driver with a clear view, as near straight ahead as fits.
    // Wide models can't stand straight ahead without covering the road, so they swing aside.
    async ahead(roadIndex: number, radius: number, maxSlope: number, lookHeight: number) {
      const from = viewpoint(roadIndex);
      // Every candidate, best first: close, and not far off to the side.
      // 0.75 radians (43 degrees) is about the edge of the screen.
      const spots: { x: number; z: number; cost: number }[] = [];
      for (const turn of [0, 0.15, -0.15, 0.3, -0.3, 0.45, -0.45, 0.6, -0.6, 0.75, -0.75]) {
        for (const extra of [45, 60, 85, 115, 150]) {
          const far = radius + extra;
          spots.push({
            x: from.x + Math.sin(from.yaw + turn) * far,
            z: from.z + Math.cos(from.yaw + turn) * far,
            cost: far + Math.abs(turn) * 150,
          });
        }
      }
      for (const { x, z } of spots.sort((a, b) => a.cost - b.cost)) {
        if (!free(x, z, radius)) continue;
        const f = await footprint(x, z, radius);
        if (!f || f.high - f.low > maxSlope) continue;
        if (await visible(from, x, z, f.high + lookHeight, radius)) return { x, z, high: f.high, slope: f.high - f.low };
      }
      return null;
    },
    // Stand a big landmark: claim its ground, and keep the line of sight to it clear.
    settle(x: number, z: number, radius: number, roadIndex: number) {
      const from = viewpoint(roadIndex), dx = x - from.x, dz = z - from.z, length = Math.hypot(dx, dz);
      for (let d = 10; d < length - radius; d += 10) claim(from.x + (dx * d) / length, from.z + (dz * d) / length, 10);
      claim(x, z, radius);
      big.push({ x, z, r: radius });
    },
    // The turn that points a model's front (+z) at the driver.
    faceDriver(x: number, z: number, roadIndex: number) {
      const from = viewpoint(roadIndex);
      return Math.atan2(from.x - x, from.z - z);
    },
  };
}

const sites = new WeakMap<RouteData, ReturnType<typeof createSite>>();
export function siteFor(route: RouteData) {
  if (!sites.has(route)) sites.set(route, createSite(route));
  return sites.get(route)!;
}
