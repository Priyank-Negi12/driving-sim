import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Optional: public/models/<style>.glb replaces the built-in model for that style.
// The model should face +Z. It is scaled to the right length and set on the ground.
export async function loadCustomModel(style: string, length: number): Promise<THREE.Object3D | null> {
  const url = `/models/${style}.glb`;
  const head = await fetch(url, { method: 'HEAD' });
  // Vite answers a missing file with the HTML page.
  if (!head.ok || head.headers.get('content-type')?.includes('text/html')) return null;
  const model = (await new GLTFLoader().loadAsync(url)).scene;
  const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
  model.scale.setScalar(length / size.z);
  const box = new THREE.Box3().setFromObject(model);
  const centre = box.getCenter(new THREE.Vector3());
  model.position.set(-centre.x, -0.8 - box.min.y, -centre.z); // the ground is 0.8 below the body
  model.traverse((o) => (o.castShadow = true));
  return model;
}
