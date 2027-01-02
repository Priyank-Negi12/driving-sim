import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { setRockScan } from './rocks';

// Drop rock.glb and tree.glb into public/models to replace the built-in shapes.
type Part = { geometry: THREE.BufferGeometry; material: THREE.Material };
const LIMIT = { rock: 500, tree: 8000 }; // triangles per copy, to stay smooth

async function load(name: keyof typeof LIMIT): Promise<Part[] | null> {
  const url = `/models/${name}.glb`;
  const head = await fetch(url, { method: 'HEAD' });
  if (!head.ok || head.headers.get('content-type')?.includes('text/html')) return null;
  const model = (await new GLTFLoader().loadAsync(url)).scene;
  model.updateWorldMatrix(true, true);

  const parts: Part[] = [];
  const bounds = new THREE.Box3();
  let triangles = 0;
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    geometry.computeBoundingBox();
    bounds.union(geometry.boundingBox!);
    triangles += (geometry.index ?? geometry.getAttribute('position')).count / 3;
    parts.push({ geometry, material: mesh.material as THREE.Material });
  });
  if (triangles > LIMIT[name]) {
    console.warn(`${name}.glb has ${Math.round(triangles)} triangles (limit ${LIMIT[name]}). Simplify it first.`);
    return null;
  }

  // Centre it, then size it: a rock is 2 wide and slightly sunk, a tree is 1 tall.
  const size = bounds.getSize(new THREE.Vector3()), centre = bounds.getCenter(new THREE.Vector3());
  const scale = name === 'rock' ? 2 / Math.max(size.x, size.z) : 1 / size.y;
  for (const { geometry } of parts) {
    geometry.translate(-centre.x, -bounds.min.y, -centre.z).scale(scale, scale, scale);
    if (name === 'rock') geometry.translate(0, -0.3, 0);
    geometry.computeBoundingSphere();
  }
  return parts;
}

// Call before the terrain is created.
export async function useRockScan(): Promise<void> {
  const parts = await load('rock');
  if (parts) setRockScan(parts[0].geometry, parts[0].material); // one mesh only
}

// Call after the props are built and before they are merged.
export async function useTreeScan(scene: THREE.Scene): Promise<void> {
  const parts = await load('tree');
  if (!parts) return;
  const cells = new Map<string, THREE.Matrix4[]>();
  const dummy = new THREE.Object3D();
  for (const object of [...scene.children]) {
    const mesh = object as THREE.Mesh;
    const color = (mesh.material as THREE.MeshStandardMaterial | undefined)?.color?.getHex();
    const crown = mesh.geometry?.type === 'ConeGeometry' && (color === 0x5f7f2f || color === 0x718b43);
    const trunk = color === 0x65432c && mesh.scale.x === 0.25 && mesh.scale.y === 2;
    if (!crown && !trunk) continue;
    scene.remove(mesh);
    if (!crown) continue;
    const height = mesh.scale.y + 1;
    dummy.position.set(mesh.position.x, mesh.position.y - mesh.scale.y / 2 - 1, mesh.position.z);
    dummy.scale.setScalar(height);
    dummy.rotation.y = mesh.position.x * 7; // a fixed "random" turn
    dummy.updateMatrix();
    const key = `${Math.floor(mesh.position.x / 256)}_${Math.floor(mesh.position.z / 256)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key)!.push(dummy.matrix.clone());
  }
  for (const matrices of cells.values()) {
    for (const { geometry, material } of parts) {
      const trees = new THREE.InstancedMesh(geometry, material, matrices.length);
      matrices.forEach((m, i) => trees.setMatrixAt(i, m));
      trees.castShadow = true;
      trees.computeBoundingSphere();
      scene.add(trees);
    }
  }
}
