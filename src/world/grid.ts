import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

// A surface from rows x cols points, used for both terrain and road.
export function addSurface(
  world: RAPIER.World, scene: THREE.Scene,
  positions: Float32Array, rows: number, cols: number, material: THREE.Material,
  solid = true, // false = only drawn, the car can't touch it
) {
  const index: number[] = [];
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      const b = a + cols;
      index.push(a, b, a + 1, a + 1, b, b + 1); // two triangles facing up
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();

  const collider = solid
    ? world.createCollider(RAPIER.ColliderDesc.trimesh(positions, new Uint32Array(index),RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES))
    : null;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return { mesh, collider };
}
