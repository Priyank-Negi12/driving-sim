import * as THREE from 'three';
import { CONFIG } from '../config';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SURFACE_BY_COLOR, surfaceTexture, TEXTURE_METRES } from './surfaces';

// Graphics cards handle a few big meshes far better than thousands of small ones.
// This joins static meshes that look the same and sit in the same 256 m square.
export function bakeStatic(scene: THREE.Scene, roots: THREE.Object3D[]): void {
  const groups = new Map<string, { material: THREE.Material; parts: THREE.BufferGeometry[] }>();
  const done: THREE.Mesh[] = [];
  const position = new THREE.Vector3();

  for (const root of roots) {
    root.updateWorldMatrix(true, true);
    root.traverse((object) => {
      const mesh = object as THREE.Mesh;
      const material = mesh.material as THREE.MeshStandardMaterial;
      if (!mesh.isMesh || (object as THREE.InstancedMesh).isInstancedMesh || !material.isMeshStandardMaterial) return;

      position.setFromMatrixPosition(mesh.matrixWorld);
      const key = [material.color.getHex(), material.roughness, material.side, material.flatShading,
        Math.floor(position.x / 256), Math.floor(position.z / 256)].join('_');
      if (!groups.has(key)) groups.set(key, { material, parts: [] });

      // Copy the shape and move the copy to where the mesh stands.
      const shape = rockyMound(mesh.geometry, material.color.getHex()) ?? mesh.geometry;
      const part = shape.index ? shape.toNonIndexed() : shape.clone();
      groups.get(key)!.parts.push(part.applyMatrix4(mesh.matrixWorld));
      done.push(mesh);
    });
  }

  done.forEach((mesh) => mesh.removeFromParent());
  const textured = new Map<THREE.Material, THREE.Material>(); // one textured copy per material
  for (const { material, parts } of groups.values()) {
    const geometry = mergeGeometries(parts);
    const kind = SURFACE_BY_COLOR[(material as THREE.MeshStandardMaterial).color.getHex()];
    let used: THREE.Material = material;
    if (kind) {
      mapByPosition(geometry, TEXTURE_METRES[kind]);
      if (!textured.has(material)) {
        const copy = (material as THREE.MeshStandardMaterial).clone();
        copy.map = copy.bumpMap = surfaceTexture(kind); // bumps make joints catch the light
        copy.bumpScale = kind === 'plaster' ? 1 : 3;
        textured.set(material, copy);
      }
      used = textured.get(material)!;
    }
    const merged = new THREE.Mesh(geometry, used);
    merged.receiveShadow = true;
    scene.add(hideWhenFar(merged));
    parts.forEach((part) => part.dispose());
  }
}

// Wraps a merged mesh so Three.js stops drawing it when the camera is far away.
function hideWhenFar(mesh: THREE.Mesh): THREE.LOD {
  mesh.geometry.computeBoundingBox();
  const box = mesh.geometry.boundingBox!;
  const centre = box.getCenter(new THREE.Vector3());
  const tall = box.max.y - box.min.y > 25; // monasteries and monuments show from farther off
  mesh.geometry.translate(-centre.x, -centre.y, -centre.z); // LOD measures from its own position
  const lod = new THREE.LOD();
  lod.position.copy(centre);
  lod.addLevel(mesh, 0);
  lod.addLevel(new THREE.Object3D(), (CONFIG.loadRadius + 200) * (tall ? 2 : 1)); // nothing to draw
  return lod;
}

// Texture coordinates taken from world positions, so scaled boxes never look stretched.
export function mapByPosition(geometry: THREE.BufferGeometry, metres: number): void {
  const p = geometry.getAttribute('position');
  const n = geometry.getAttribute('normal');
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < p.count; i++) {
    const flat = Math.abs(n.getY(i)) > 0.7; // roofs and floors
    const length = Math.hypot(n.getX(i), n.getZ(i)) || 1;
    const along = (p.getZ(i) * n.getX(i) - p.getX(i) * n.getZ(i)) / length; // sideways along a wall
    uv.setXY(i, (flat ? p.getX(i) : along) / metres, (flat ? p.getZ(i) : p.getY(i)) / metres);
  }
}

// The smooth earth cylinder under the monastery becomes a ridged, rocky spur.
function rockyMound(geometry: THREE.BufferGeometry, color: number): THREE.BufferGeometry | null {
  if (color !== 0xa58a66 || geometry.type !== 'CylinderGeometry') return null;
  const { radiusTop, radiusBottom, height } = (geometry as THREE.CylinderGeometry).parameters;
  const rock = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, 64, 14);
  const p = rock.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const angle = Math.atan2(z, x);
    const ridges = 0.1 * Math.sin(angle * 7 + y * 0.12) + 0.07 * Math.sin(angle * 17 - y * 0.35) +
      0.04 * Math.sin(angle * 31 + y * 0.9);
    p.setXYZ(i, x * (1.05 + ridges), y, z * (1.05 + ridges));
  }
  rock.computeVertexNormals();
  return rock;
}
