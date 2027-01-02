import * as THREE from 'three';
import { CONFIG } from '../config';
import { waterAt } from './water';
import { surfaceTexture } from './surfaces';
import type { Manifest } from './chunkFormat';

let stone: THREE.BufferGeometry = new THREE.DodecahedronGeometry(1, 0);
let material: THREE.Material;
const plain = new THREE.MeshStandardMaterial({ color: 0x8d7860, roughness: 1, flatShading: true });
plain.map = surfaceTexture('earth');
material = plain;

export function setRockScan(geometry: THREE.BufferGeometry, scanned: THREE.Material): void {
  stone = geometry;
  material = scanned;
}

// Stones for one chunk, drawn in a single call. The same chunk always gets the same stones.
export function createRocks({ road, chunkSize, cellSize }: Manifest, i: number, j: number, heights: Float32Array) {
  const n = chunkSize / cellSize + 1;
  let seed = Math.abs(i * 7919 + j * 104729) + 1;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const near = road.filter((p) => Math.abs(p[0] - (i + 0.5) * chunkSize) < chunkSize &&
    Math.abs(p[2] - (j + 0.5) * chunkSize) < chunkSize);

  const mesh = new THREE.InstancedMesh(stone, material, CONFIG.rocksPerChunk);
  const dummy = new THREE.Object3D();
  let count = 0;
  for (let k = 0; k < CONFIG.rocksPerChunk; k++) {
    const x = random() * (chunkSize - cellSize), z = random() * (chunkSize - cellSize);
    const wx = i * chunkSize + x, wz = j * chunkSize + z;
    if (near.some((p) => (p[0] - wx) ** 2 + (p[2] - wz) ** 2 < 64)) continue; // keep the road clear
    const c = Math.floor(x / cellSize), r = Math.floor(z / cellSize);
    const fx = x / cellSize - c, fz = z / cellSize - r;
    const h = (row: number) => THREE.MathUtils.lerp(heights[row * n + c], heights[row * n + c + 1], fx);
    const ground = THREE.MathUtils.lerp(h(r), h(r + 1), fz);
    const water = waterAt(wx, wz);
    if (water !== null && ground < water + 0.4) continue; // no stones in the lake
    const size = 0.25 + random() ** 4 * 2.2; // mostly small, a few boulders
    dummy.position.set(wx, ground, wz);
    dummy.scale.set(size, size * 0.6, size * (0.6 + random() * 0.8));
    dummy.rotation.set(random(), random() * 6, random());
    dummy.updateMatrix();
    mesh.setMatrixAt(count++, dummy.matrix);
  }
  mesh.count = count;
  mesh.computeBoundingSphere(); // lets Three.js skip chunks behind the camera
  return mesh;
}
