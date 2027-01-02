import * as THREE from 'three';
import { ladakhiHouse } from './architecture/ladakhi';
import { indiaGate, lehPalace, shantiStupa, warMemorial } from './architecture/monuments';
import type { RouteData } from './chunkFormat';
import { siteFor } from './placement';
import { roadPose } from './road';
import { waterAt } from './water';

// Simplified, recognisable versions of famous places. Edit sizes and shapes freely.
const mat = (color: number, roughness = 0.9) => new THREE.MeshStandardMaterial({ color, roughness, flatShading: true });
const SANDSTONE = mat(0xc9a879), WHITE = mat(0xeee8da), OCHRE = mat(0xb6a184), RED = mat(0x7a2b22);
const GOLD = mat(0xd9a520, 0.4), WOOD = mat(0x65432c), DARK = mat(0x2d2420), SAND = mat(0xd9c38c), CAMEL = mat(0x9a7248);
const unit = new THREE.BoxGeometry(1, 1, 1);
const ball = new THREE.SphereGeometry(1, 16, 12);
const tube = new THREE.CylinderGeometry(1, 1, 1, 20);

function add(g: THREE.Object3D, geometry: THREE.BufferGeometry, m: THREE.Material,
  x: number, y: number, z: number, sx: number, sy: number, sz: number) {
  const mesh = new THREE.Mesh(geometry, m);
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  g.add(mesh);
  return mesh;
}
// A box whose y is its bottom.
const block = (g: THREE.Object3D, m: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) =>
  add(g, unit, m, x, y + h / 2, z, w, h, d);

// A kashmiri houseboat.
function houseboat(seed: number): THREE.Group {
  const g = new THREE.Group();
  block(g, WOOD, 0, -0.4, 0, 4.5, 1.2, 14);
  for (const end of [-1, 1]) block(g, WOOD, 0, 0.1, end * 7.6, 2.4, 0.9, 1.6);
  const cabin = ladakhiHouse(4, 2.4, 10, 1, { seed });
  cabin.scale.y = 0.75;
  cabin.position.y = 0.4;
  g.add(cabin);
  return g;
}

// A two-humped Bactrian camel, as found at Hunder.
function camel(): THREE.Group {
  const g = new THREE.Group();
  add(g, ball, CAMEL, 0, 1.6, 0, 0.55, 0.65, 1.15);
  for (const z of [-0.45, 0.4]) add(g, ball, CAMEL, 0, 2.3, z, 0.3, 0.5, 0.35);
  add(g, tube, CAMEL, 0, 2.2, 1.2, 0.17, 1.3, 0.17).rotation.x = 0.6;
  add(g, ball, CAMEL, 0, 2.85, 1.65, 0.2, 0.22, 0.45);
  for (const x of [-0.3, 0.3]) for (const z of [-0.65, 0.65]) add(g, tube, CAMEL, x, 0.65, z, 0.11, 1.4, 0.11);
  return g;
}

// The yellow road sign at a pass, with its real height.
function passSign(name: string, metres: number): THREE.Group {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#f2c230';
  c.fillRect(0, 0, 512, 256);
  c.fillStyle = '#141414';
  c.textAlign = 'center';
  c.font = 'bold 76px system-ui, sans-serif';
  c.fillText(name.toUpperCase(), 256, 110, 480);
  c.font = 'bold 54px system-ui, sans-serif';
  c.fillText(`${metres} m`, 256, 195);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const g = new THREE.Group();
  const face = new THREE.Mesh(new THREE.PlaneGeometry(5, 2.5), new THREE.MeshBasicMaterial({ map: texture }));
  face.position.set(0, 3, 0.12);
  g.add(face);
  block(g, DARK, 0, 1.7, 0, 5.3, 2.7, 0.2);
  for (const x of [-2, 2]) block(g, DARK, x, -2, 0, 0.3, 4, 0.3);
  return g;
}

// Exported so you can preview the models on their own.
export const MODELS = () => [indiaGate(), lehPalace(), shantiStupa(), warMemorial(), houseboat(3), camel()];

// place name, model, radius it needs, most uneven ground it can hide, height to keep in view
const MONUMENTS = [
  { match: /India Gate/, build: indiaGate, radius: 17, maxSlope: 4, lookHeight: 14 },
  { match: /^Leh$/, build: lehPalace, radius: 30, maxSlope: 10, lookHeight: 25 },
  { match: /^Leh$/, build: shantiStupa, radius: 17, maxSlope: 8, lookHeight: 14 },
  { match: /War Memorial/, build: warMemorial, radius: 20, maxSlope: 4, lookHeight: 10 },
];

export async function buildLandmarks(scene: THREE.Scene, route: RouteData): Promise<void> {
  const { road, landmarks, baseAltitude = 0 } = route.manifest;
  const site = siteFor(route);
  const clamp = (i: number) => THREE.MathUtils.clamp(Math.round(i), 1, road.length - 2);
  const beside = (i: number, side: number) => {
    const { x, y, z, yaw } = roadPose(road, clamp(i));
    return { x: x + Math.cos(yaw) * side, y, z: z - Math.sin(yaw) * side, yaw };
  };
  for (const { match, build, radius, maxSlope, lookHeight } of MONUMENTS) {
    const mark = landmarks.find((m) => match.test(m.name));
    if (!mark) continue;
    let best: { x: number; z: number; high: number; slope: number } | null =
      await site.ahead(mark.roadIndex, radius, maxSlope, lookHeight);
    // No room with a clear view ahead: the flattest spot beside the road.
    for (const offset of best ? [] : [12, 30, -12, -30, 55, -55, 80, -80]) {
      for (const side of [1.4, -1.4, 2.4, -2.4, 4, -4].map((k) => k * radius + (k > 0 ? 8 : -8))) {
        const at = beside(mark.roadIndex + offset, side);
        if (!site.free(at.x, at.z, radius)) continue;
        const f = await site.footprint(at.x, at.z, radius);
        if (!f || (best && f.high - f.low >= best.slope)) continue;
        best = { x: at.x, z: at.z, high: f.high, slope: f.high - f.low };
      }
    }
    if (!best) {
      console.warn(`No room for the landmark at ${mark.name}`);
      continue;
    }
    const model = build();
    model.position.set(best.x, best.high, best.z);
    model.rotation.y = site.faceDriver(best.x, best.z, mark.roadIndex);
    scene.add(model);
    site.settle(best.x, best.z, radius, mark.roadIndex);
  }

  for (const { name, roadIndex } of landmarks) {
    if (/ La$/.test(name)) { // pass signboard, on the left as you arrive
      const at = beside(roadIndex, 7.5);
      const sign = passSign(name, Math.round((baseAltitude + at.y * 10) / 10) * 10);
      sign.position.set(at.x, (await site.ground(at.x, at.z)) ?? at.y, at.z);
      sign.rotation.y = at.yaw + Math.PI; // face oncoming drivers
      scene.add(sign);
    }

    if (/Dal Lake/.test(name)) { // houseboats wherever there is open water nearby
      let boats = 0;
      for (let ring = 20; ring < 260 && boats < 9; ring += 14) {
        for (let a = 0; a < Math.PI * 2 && boats < 9; a += 12 / ring) {
          const p = roadPose(road, clamp(roadIndex));
          const x = p.x + Math.cos(a) * ring, z = p.z + Math.sin(a) * ring;
          const level = waterAt(x, z);
          const open = level !== null && [[9, 0], [-9, 0], [0, 9], [0, -9]].every(([dx, dz]) => waterAt(x + dx, z + dz) !== null);
          if (!open || !site.free(x, z, 9, 8)) continue;
          const boat = houseboat(70 + boats * 7);
          boat.position.set(x, level!, z);
          boat.rotation.y = boats * 0.4;
          scene.add(boat);
          site.claim(x, z, 11);
          boats++;
        }
      }
    }

    if (/sand dunes/i.test(name)) {
      for (let k = 0; k < 40; k++) {
        const at = beside(roadIndex - 60 + k * 3, (k % 2 ? 1 : -1) * (16 + ((k * 37) % 45)));
        const big = k % 5 !== 0;
        const radius = big ? 7 + (k % 4) * 2 : 2;
        if (!site.free(at.x, at.z, radius, 4)) continue;
        const y = await site.ground(at.x, at.z);
        if (y === null) continue;
        if (big) add(scene, ball, SAND, at.x, y - 0.4, at.z, radius, 1.2 + (k % 3) * 0.7, radius * 0.55).rotation.y = 0.7;
        else {
          const animal = camel();
          animal.position.set(at.x, y, at.z);
          animal.rotation.y = k;
          scene.add(animal);
        }
        site.claim(at.x, at.z, radius * 0.6);
      }
    }
  }
}
