import * as THREE from 'three';

// A signed distance field answers: how far is this point from the surface?
// Negative = inside, positive = outside. Shapes are combined with simple maths.
export type Sdf = (x: number, y: number, z: number) => number;

export const sphere = (cx: number, cy: number, cz: number, r: number): Sdf =>
  (x, y, z) => Math.hypot(x - cx, y - cy, z - cz) - r;

export const box = (cy: number, hx: number, hy: number, hz: number): Sdf => (x, y, z) => {
  const dx = Math.abs(x) - hx, dy = Math.abs(y - cy) - hy, dz = Math.abs(z) - hz;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dy, dz), 0);
};

// Upright cone with flat ends: radius r1 at height y1, radius r2 at y2.
export const cone = (cx: number, cz: number, y1: number, y2: number, r1: number, r2: number): Sdf =>
  (x, y, z) => {
    const t = THREE.MathUtils.clamp((y - y1) / (y2 - y1), 0, 1);
    return Math.max(Math.hypot(x - cx, z - cz) - (r1 + (r2 - r1) * t), y1 - y, y - y2);
  };

export const union = (...shapes: Sdf[]): Sdf => (x, y, z) => Math.min(...shapes.map((s) => s(x, y, z)));

// Union that melts shapes into each other over a distance k.
export const blend = (k: number, ...shapes: Sdf[]): Sdf => (x, y, z) =>
  shapes.map((s) => s(x, y, z)).reduce((a, b) => {
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.min(a, b) - h * h * k * 0.25;
  });

// Turns a field into triangles ("surface nets"): one vertex in every grid cell
// that the surface passes through, joined to its neighbours.
export function meshSdf(field: Sdf, min: THREE.Vector3, max: THREE.Vector3, cell: number): THREE.BufferGeometry {
  const n = [max.x - min.x, max.y - min.y, max.z - min.z].map((s) => Math.ceil(s / cell) + 1);
  const at = (i: number, j: number, k: number) => i + n[0] * (j + n[1] * k);
  const value = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0; k < n[2]; k++)
    for (let j = 0; j < n[1]; j++)
      for (let i = 0; i < n[0]; i++)
        value[at(i, j, k)] = field(min.x + i * cell, min.y + j * cell, min.z + k * cell);

  const positions: number[] = [];
  const vertexOf = new Map<number, number>();
  for (let k = 0; k < n[2] - 1; k++)
    for (let j = 0; j < n[1] - 1; j++)
      for (let i = 0; i < n[0] - 1; i++) {
        // Average the points where the surface crosses the cell's 12 edges.
        let x = 0, y = 0, z = 0, count = 0;
        for (let c = 0; c < 8; c++) {
          for (const bit of [1, 2, 4]) {
            if (c & bit) continue;
            const d = c | bit;
            const a = value[at(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))];
            const b = value[at(i + (d & 1), j + ((d >> 1) & 1), k + ((d >> 2) & 1))];
            if (a < 0 === b < 0) continue;
            const t = a / (a - b);
            x += (c & 1) + (bit === 1 ? t : 0);
            y += ((c >> 1) & 1) + (bit === 2 ? t : 0);
            z += ((c >> 2) & 1) + (bit === 4 ? t : 0);
            count++;
          }
        }
        if (!count) continue;
        vertexOf.set(at(i, j, k), positions.length / 3);
        positions.push(min.x + (i + x / count) * cell, min.y + (j + y / count) * cell, min.z + (k + z / count) * cell);
      }

  const index: number[] = [];
  const step = [1, n[0], n[0] * n[1]];
  for (let k = 1; k < n[2] - 1; k++)
    for (let j = 1; j < n[1] - 1; j++)
      for (let i = 1; i < n[0] - 1; i++) {
        const here = at(i, j, k);
        for (let axis = 0; axis < 3; axis++) {
          const inside = value[here] < 0;
          if (inside === value[here + step[axis]] < 0) continue;
          const u = step[(axis + 1) % 3], v = step[(axis + 2) % 3];
          const [a, b, c, d] = [here - u - v, here - v, here, here - u].map((q) => vertexOf.get(q)!);
          if (inside) index.push(a, b, c, a, c, d);
          else index.push(a, c, b, a, d, c);
        }
      }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((positions.length / 3) * 2), 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}
