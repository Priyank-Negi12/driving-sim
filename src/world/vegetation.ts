import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG, QUALITY } from '../config';
import type { Manifest } from './chunkFormat';
import { waterAt } from './water';

const painted = (geometry: THREE.BufferGeometry, hex: number, y = 0) => {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.translate(0, y, 0);
  const c = new THREE.Color(hex);
  const n = g.getAttribute('position').count;
  g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => c.toArray()).flat(), 3));
  return g;
};
const leafy = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true });
const tree = (parts: THREE.BufferGeometry[]) => ({ geometry: mergeGeometries(parts), material: leafy });
const trunk = (h: number) => painted(new THREE.CylinderGeometry(0.14, 0.24, h, 6), 0x65432c, h / 2);
const blob = (r: number, hex: number, x: number, y: number, z: number) =>
  painted(new THREE.IcosahedronGeometry(r, 1).translate(x, 0, z), hex, y);

// Every tree is about 7 m tall with its foot at y = 0.
export const TREES = {
  poplar: tree([trunk(2), painted(new THREE.ConeGeometry(0.9, 6, 8), 0x5f7f2f, 4.5)]),
  pine: tree([trunk(2), ...[0, 1, 2].map((k) => painted(new THREE.ConeGeometry(2 - k * 0.45, 2.6, 8), 0x2f5230, 2.6 + k * 1.4))]),
  broadleaf: tree([trunk(3.4), blob(1.9, 0x4e7a2c, 0, 4.6, 0), blob(1.3, 0x628c34, 1.2, 4, 0.4), blob(1.4, 0x3f6a26, -1, 4.2, -0.5), blob(1.2, 0x5a8430, 0, 5.9, 0.2)]),
  shrub: tree([blob(0.8, 0x6a7f3a, 0, 0.4, 0), blob(0.55, 0x7b8f45, 0.6, 0.25, 0.2)]),
};

// A tuft of grass: a few thin blades, darker at the foot.
function tuft(): THREE.BufferGeometry {
  const points: number[] = [], colors: number[] = [], normals: number[] = [];
  const foot = new THREE.Color(0x3f6122), tip = new THREE.Color(0x9bbd4a);
  for (let k = 0; k < 7; k++) {
    const a = k * 2.4, r = 0.12 + (k % 3) * 0.12, x = Math.cos(a) * r, z = Math.sin(a) * r;
    const h = 0.35 + (k % 4) * 0.1;
    points.push(x - 0.05, 0, z, x + 0.05, 0, z, x + Math.cos(a) * 0.18, h, z + Math.sin(a) * 0.18);
    colors.push(...foot.toArray(), ...foot.toArray(), ...tip.toArray());
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0); // lit like the ground beneath
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return g;
}

const wind = { value: 0 };
const blade = tuft();
const grass = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
grass.onBeforeCompile = (shader) => {
  shader.uniforms.uTime = wind;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nuniform float uTime;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      // Tips sway; feet stay put. Each tuft is out of step with its neighbours.
      transformed.x += sin(uTime * 1.8 + instanceMatrix[3].x * 0.3 + instanceMatrix[3].z * 0.2) * position.y * 0.22;`);
};
// Keep the normals pointing up on both faces, so the back of a blade isn't black.
const upright = '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nnormal *= faceDirection;\n#endif';
const sway = grass.onBeforeCompile;
grass.onBeforeCompile = (shader, renderer) => {
  sway.call(grass, shader, renderer);
  shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', upright);
};

const TUFTS = { low: 600, medium: 1350, high: 5500 };

// Meadows for one chunk. In the desert, skip grass entirely to save memory and draw calls.
export function createMeadow(manifest: Manifest, i: number, j: number, heights: Float32Array): THREE.LOD | null {
  const { chunkSize, cellSize, road, biome = 'desert' } = manifest;
  if (biome === 'desert') return null; // no meadows in the high desert
  const n = chunkSize / cellSize + 1;
  let seed = Math.abs(i * 9173 + j * 66029) + 1;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const near = road.filter((p) => Math.abs(p[0] - (i + 0.5) * chunkSize) < chunkSize &&
    Math.abs(p[2] - (j + 0.5) * chunkSize) < chunkSize);

  const total = TUFTS[QUALITY];
  const mesh = new THREE.InstancedMesh(blade, grass, total);
  const dummy = new THREE.Object3D(), tint = new THREE.Color();
  const middle = new THREE.Vector3((i + 0.5) * chunkSize, heights[(n * n) >> 1], (j + 0.5) * chunkSize);
  let count = 0;
  // Grass grows in patches, so choose patch centres, then tufts around each.
  for (let patch = 0; patch < total / 22; patch++) {
    let px = random() * (chunkSize - 20) + 6, pz = random() * (chunkSize - 20) + 6;
    // Two patches in three line the roadside, where you can see them.
    if (near.length && patch % 3) {
      const p = near[Math.floor(random() * near.length)];
      const side = (random() < 0.5 ? -1 : 1) * (9 + random() * 16);
      px = THREE.MathUtils.clamp(p[0] - i * chunkSize + side, 6, chunkSize - 14);
      pz = THREE.MathUtils.clamp(p[2] - j * chunkSize + side * (random() - 0.5), 6, chunkSize - 14);
    }
    const flowers = random() > 0.82;
    for (let k = 0; k < 22 && count < total; k++) {
      const x = THREE.MathUtils.clamp(px + (random() - 0.5) * 12, 0, chunkSize - cellSize);
      const z = THREE.MathUtils.clamp(pz + (random() - 0.5) * 12, 0, chunkSize - cellSize);
      const wx = i * chunkSize + x, wz = j * chunkSize + z;
      const c = Math.floor(x / cellSize), r = Math.floor(z / cellSize);
      const h00 = heights[r * n + c], h01 = heights[r * n + c + 1], h10 = heights[(r + 1) * n + c];
      if (Math.abs(h01 - h00) > 2.5 || Math.abs(h10 - h00) > 2.5) continue; // too steep
      const y = h00 + (h01 - h00) * (x / cellSize - c) + (h10 - h00) * (z / cellSize - r);
      const water = waterAt(wx, wz);
      if ((water !== null && y < water + 0.2) || near.some((p) => (p[0] - wx) ** 2 + (p[2] - wz) ** 2 < 49)) continue;
      dummy.position.set(wx - middle.x, y - middle.y - 0.05, wz - middle.z);
      dummy.rotation.y = random() * 6.3;
      dummy.scale.setScalar(0.8 + random() * 0.9);
      dummy.updateMatrix();
      mesh.setMatrixAt(count, dummy.matrix);
      // Some patches are flecked with yellow or pink flowers.
      mesh.setColorAt(count++, tint.set(flowers && k % 4 === 0 ? (patch % 2 ? 0xfff06a : 0xff9ac0) : 0xffffff));
    }
  }
  mesh.count = count;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  mesh.onBeforeRender = () => { wind.value = performance.now() / 1000; };
  const lod = new THREE.LOD();
  lod.position.copy(middle);
  lod.addLevel(mesh, 0);
  lod.addLevel(new THREE.Object3D(), Math.min(CONFIG.loadRadius, 340)); // grass can't be seen far off
  return lod;
}
