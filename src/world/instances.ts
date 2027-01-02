import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mapByPosition } from './bake';
import { SURFACE_BY_COLOR, surfaceTexture, TEXTURE_METRES, type Surface } from './surfaces';

// Instancing: one shape is drawn many times in a single draw call.

const LAYERS: Surface[] = ['ashlar', 'carved', 'mud', 'plaster', 'stone', 'wood', 'brush', 'earth', 'leaf'];
let shared: THREE.MeshStandardMaterial | null = null;

// One material for every building: vertex colours, plus a stack of textures.
// Each vertex says which layer of the stack it uses (0 = plain).
function buildingMaterial(): THREE.MeshStandardMaterial {
  if (shared) return shared;
  const size = 256;
  const data = new Uint8Array(size * size * 4 * (LAYERS.length + 1)).fill(255);
  LAYERS.forEach((kind, i) => {
    const canvas = surfaceTexture(kind).image as HTMLCanvasElement;
    data.set(canvas.getContext('2d')!.getImageData(0, 0, size, size).data, size * size * 4 * (i + 1));
  });
  const stack = new THREE.DataArrayTexture(data, size, size, LAYERS.length + 1);
  stack.format = THREE.RGBAFormat;
  stack.colorSpace = THREE.SRGBColorSpace;
  stack.wrapS = stack.wrapT = THREE.RepeatWrapping;
  stack.generateMipmaps = true;
  stack.minFilter = THREE.LinearMipmapLinearFilter;
  stack.magFilter = THREE.LinearFilter;
  stack.needsUpdate = true;

  shared = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });
  shared.onBeforeCompile = (shader) => {
    shader.uniforms.uStack = { value: stack };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float layer; varying float vLayer; varying vec2 vTile;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLayer = layer; vTile = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        precision highp sampler2DArray;
        uniform sampler2DArray uStack; varying float vLayer; varying vec2 vTile;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= texture(uStack, vec3(vTile, floor(vLayer + 0.5))).rgb;`);
  };
  return shared;
}

// Squashes a model made of many meshes into one geometry that can be instanced.
export function prototype(model: THREE.Object3D): { geometry: THREE.BufferGeometry; material: THREE.Material } {
  model.updateWorldMatrix(true, true);
  const parts: THREE.BufferGeometry[] = [];
  model.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    const color = (mesh.material as THREE.MeshStandardMaterial).color;
    const kind = SURFACE_BY_COLOR[color.getHex()];
    const shape = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    shape.applyMatrix4(mesh.matrixWorld);
    if (kind) mapByPosition(shape, TEXTURE_METRES[kind]);
    const n = shape.getAttribute('position').count;
    shape.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => color.toArray()).flat(), 3));
    shape.setAttribute('layer', new THREE.Float32BufferAttribute(new Array(n).fill(kind ? LAYERS.indexOf(kind) + 1 : 0), 1));
    parts.push(shape);
  });
  return { geometry: mergeGeometries(parts), material: buildingMaterial() };
}

type Kind = { geometry: THREE.BufferGeometry; material: THREE.Material };

// Collects placements, then makes one InstancedMesh per shape per 256 m square.
export class Scatter {
  private groups = new Map<string, { kind: Kind; far: number; items: [THREE.Matrix4, THREE.Color][] }>();
  private dummy = new THREE.Object3D();

  add(kind: Kind, far: number, x: number, y: number, z: number, scale: THREE.Vector3Like, yaw: number, tint = 1) {
    const key = `${kind.geometry.id}_${Math.floor(x / 256)}_${Math.floor(z / 256)}`;
    if (!this.groups.has(key)) this.groups.set(key, { kind, far, items: [] });
    this.dummy.position.set(x, y, z);
    this.dummy.scale.copy(scale);
    this.dummy.rotation.set(0, yaw, 0);
    this.dummy.updateMatrix();
    this.groups.get(key)!.items.push([this.dummy.matrix.clone(), new THREE.Color().setScalar(tint)]);
  }

  flush(scene: THREE.Scene): void {
    const at = new THREE.Vector3();
    for (const { kind, far, items } of this.groups.values()) {
      const centre = new THREE.Vector3();
      for (const [m] of items) centre.add(at.setFromMatrixPosition(m));
      centre.divideScalar(items.length);
      const mesh = new THREE.InstancedMesh(kind.geometry, kind.material, items.length);
      items.forEach(([m, tint], i) => {
        at.setFromMatrixPosition(m).sub(centre);
        mesh.setMatrixAt(i, m.setPosition(at));
        mesh.setColorAt(i, tint);
      });
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      const lod = new THREE.LOD(); // stops drawing when far away
      lod.position.copy(centre);
      lod.addLevel(mesh, 0);
      lod.addLevel(new THREE.Object3D(), far);
      scene.add(lod);
    }
    this.groups.clear();
  }
}
