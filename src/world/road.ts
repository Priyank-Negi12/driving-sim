import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { Manifest } from './chunkFormat';
import { addSurface } from './grid';
import { roadTexture } from './textures';

// Road ribbon with sloping shoulders, plus a pole at each landmark.
export function buildRoad(world: RAPIER.World, scene: THREE.Scene, { road, roadWidth, landmarks }: Manifest): void {
  // Split long roads for frustum culling, keeping shared border poses identical.
  const half = roadWidth / 2;
  const across = [[-half - 1.5, -0.25], [-half, 0], [half, 0], [half + 1.5, -0.25]];
  const positions = new Float32Array(road.length * across.length * 3);

  road.forEach((p, i) => {
    const { yaw } = roadPose(road, i);
    const left = { x: Math.cos(yaw), z: -Math.sin(yaw) };
    across.forEach(([side, drop], k) => {
      positions.set([p[0] + left.x * side, p[1] + drop, p[2] + left.z * side], (i * across.length + k) * 3);
    });
  });
  const material=new THREE.MeshStandardMaterial({ map: roadTexture(), roughness:.85 });
  // Texture coordinates: u across the road, v along it (one repeat per 12 m).
  const uv: number[] = [];
  let along = 0;
  road.forEach((p, i) => {
    if (i > 0) along += Math.hypot(p[0] - road[i - 1][0], p[2] - road[i - 1][2]);
    // The first column is the right-hand edge, so u runs from 0 to 1 toward the left.
    for (const u of [0, 0.15, 0.85, 1]) uv.push(u, along / 12);
  });
  for(let first=0;first<road.length-1;first+=128) {
    const end=Math.min(first+129,road.length);
    const {mesh}=addSurface(world,scene,positions.slice(first*12,end*12),end-first,4,material);
    mesh.geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv.slice(first*8,end*8),2));
  }

  const pole = new THREE.CylinderGeometry(0.15, 0.15, 8);
  const paint = new THREE.MeshStandardMaterial({ color: 0xffc233 });
  for (const mark of landmarks) {
    const mesh = new THREE.Mesh(pole, paint);
    const p = road[mark.roadIndex];
    const { yaw } = roadPose(road, mark.roadIndex);
    mesh.position.set(p[0] + Math.cos(yaw) * (half + 2), p[1] + 4, p[2] - Math.sin(yaw) * (half + 2));
    scene.add(mesh);
  }
}

// Position and heading of the road at point i.
export function roadPose(road: Manifest['road'], i: number) {
  const a = road[Math.max(i - 1, 0)];
  const b = road[Math.min(i + 1, road.length - 1)];
  const [x, y, z] = road[i];
  return { x, y, z, yaw: Math.atan2(b[0] - a[0], b[2] - a[2]) };
}

export function nearestRoadIndex(road: Manifest['road'], pos: { x: number; z: number }): number {
  let best = 0;
  let bestD = Infinity;
  road.forEach((p, i) => {
    const d = (p[0] - pos.x) ** 2 + (p[2] - pos.z) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}
