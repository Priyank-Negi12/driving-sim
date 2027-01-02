import * as THREE from 'three';
import { CONFIG } from '../config';
import { createSky } from './sky';

// Sky, haze and lights.
export function createScene() {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(CONFIG.hazeColor, 310, 1120); // distance haze

  // Soft fill light: blue from the sky, warm bounce from the ground.
  scene.add(new THREE.HemisphereLight(0xd4ddee, 0x96744c, 1.3));

  const sunOffset = new THREE.Vector3(25, 22, 14); // lower sun = longer shadows, more relief
  const sun = new THREE.DirectionalLight(0xffdfb0, 2.7);
  sun.castShadow = CONFIG.shadowMapSize > 0;
  if (sun.castShadow) sun.shadow.mapSize.set(CONFIG.shadowMapSize, CONFIG.shadowMapSize);
  const c = sun.shadow.camera; // the area that receives shadows, in metres
  c.left = c.bottom = -25;
  c.right = c.top = 25;
  c.far = 100;
  const sky = createSky(sunOffset.clone().normalize());
  scene.add(sun, sun.target, sky);

  // Keeps the shadow area and the sky centred on the car.
  const follow = (target: THREE.Vector3) => {
    sun.target.position.copy(target);
    sun.position.copy(target).add(sunOffset);
    sky.position.copy(target);
  };

  return { scene, follow };
}
