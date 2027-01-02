import * as THREE from 'three';
import { noiseTexture } from './textures';

// The standard lit material, with our own colouring computed for every pixel.
export function createTerrainMaterial(moon: { x: number; z: number }, side: THREE.Side = THREE.FrontSide,
  biome: 'plains' | 'forest' | 'desert' = 'desert', snowY = 215) {
  const material = new THREE.MeshStandardMaterial({ roughness: 1, side });
  const color = (hex: number) => ({ value: new THREE.Color(hex) });
  // ground, ground 2, rock, rock 2 for each kind of country
  const [a, b, c, d] = {
    desert: [0x967449, 0xbd9764, 0x66503f, 0x9a7a5e],
    plains: [0x55702c, 0x93994a, 0x7a6244, 0x9c8156],
    forest: [0x2f4d24, 0x5b7436, 0x4d4a42, 0x7d776a],
  }[biome];
  const uniforms = {
    uSnowY: { value: snowY },
    uNoise: { value: noiseTexture() },
    uMoon: { value: new THREE.Vector2(moon.x, moon.z) }, // Lamayuru's pale "moonland"
    uSandA: color(a), uSandB: color(b),
    uRockA: color(c), uRockB: color(d),
    uClay: color(0xcdb275), uSnow: color(0xf4f7fb),
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    // Chunks are never moved or rotated, so local coordinates are world coordinates.
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPlace; varying vec3 vSlope;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = position; vSlope = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vPlace; varying vec3 vSlope;
        uniform sampler2D uNoise; uniform vec2 uMoon; uniform float uSnowY;
        uniform vec3 uSandA, uSandB, uRockA, uRockB, uClay, uSnow;`)
      // Light both faces of the edge curtains like the ground they hang from.
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        #ifdef DOUBLE_SIDED
          normal *= faceDirection;
        #endif`)
      .replace('#include <color_fragment>', `
        float broad = texture2D(uNoise, vPlace.xz / 700.0).r;
        float mid = texture2D(uNoise, vPlace.xz / 60.0).r;
        float grain = texture2D(uNoise, vPlace.xz / 6.0).r;
        float steep = smoothstep(0.07, 0.28, 1.0 - normalize(vSlope).y + (mid - 0.5) * 0.15);
        // Layered rock: noise read mostly by height gives tilted bands.
        float layer = texture2D(uNoise, vec2((vPlace.x + vPlace.z) / 1100.0, vPlace.y / 55.0 + mid * 0.15)).r;
        vec3 ground = mix(uSandA, uSandB, smoothstep(0.35, 0.65, broad));
        ground = mix(ground, mix(uRockA, uRockB, smoothstep(0.4, 0.6, layer)), steep);
        float clay = 1.0 - smoothstep(120.0, 320.0, distance(vPlace.xz, uMoon) + (mid - 0.5) * 200.0);
        ground = mix(ground, uClay * (0.85 + 0.3 * layer), clay);
        float snow = smoothstep(uSnowY - 30.0, uSnowY + 35.0, vPlace.y + (mid - 0.5) * 90.0);
        ground = mix(ground, uSnow, snow * (1.0 - 0.6 * steep));
        // Gravel patches and dark pebbles give a sense of scale and speed.
        float gravel = smoothstep(0.52, 0.66, texture2D(uNoise, vPlace.xz / 23.0).r);
        float pebble = smoothstep(0.64, 0.74, texture2D(uNoise, vPlace.xz / 9.0).r);
        ground *= 1.0 - (0.22 * gravel + 0.3 * pebble) * (1.0 - snow);
        diffuseColor.rgb = ground * (0.3 + 0.8 * grain + 0.6 * mid);`);
  };
  return material;
}
