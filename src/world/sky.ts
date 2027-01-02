import * as THREE from 'three';
import { CONFIG } from '../config';

// A big dome around the camera: deep blue overhead, pale haze at the horizon, and the sun.
export function createSky(sunDirection: THREE.Vector3): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new THREE.Color(0x1656b8) },
      horizon: { value: new THREE.Color(CONFIG.hazeColor) },
      sun: { value: sunDirection },
    },
    vertexShader: `
      varying vec3 dir;
      void main() {
        dir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 top, horizon, sun;
      varying vec3 dir;
      void main() {
        vec3 d = normalize(dir);
        vec3 c = mix(horizon, top, pow(clamp(d.y, 0.0, 1.0), 0.5));
        float s = max(dot(d, sun), 0.0);
        c += vec3(1.0, 0.85, 0.6) * (pow(s, 1200.0) * 6.0 + pow(s, 24.0) * 0.12);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(3000, 32, 16), material);
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  return sky;
}
