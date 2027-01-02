import * as THREE from 'three';
import { ladakhiHouse } from './architecture/ladakhi';
import { blend, box, cone, meshSdf, sphere, union, type Sdf } from './sdf/sdf';

const clay = new THREE.MeshStandardMaterial({ color: 0xcdb275, roughness: 1, flatShading: true });
const gold = new THREE.MeshStandardMaterial({ color: 0xd9a520, roughness: 0.35, metalness: 0.6, flatShading: true });
const red = new THREE.MeshStandardMaterial({ color: 0x7a2b22, roughness: 0.9, flatShading: true });
export const MONASTERY_SCALE = 1.8; // raise this to make every monastery grander
export const MONASTERY_RADIUS = 37 * MONASTERY_SCALE;

// A gilded hip roof with a finial, sitting on a flat roof at height y.
function goldRoof(group: THREE.Group, x: number, y: number, z: number, w: number, d: number) {
  const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4), gold);
  roof.scale.set(w, 2, d);
  roof.position.set(x, y + 1, z);
  const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.35, 1.8, 8), gold);
  finial.position.set(x, y + 2.7, z);
  group.add(roof, finial);
}

// A crag with three flat terraces, and buildings stepping up it. y = 0 is the highest ground around.
export function monastery(): THREE.Group {
  const group = new THREE.Group();
  const terrace = (x: number, z: number, top: number, r: number) => cone(x, z, -34, top, r + 7, r);
  const solid = union(terrace(0, 0, 1, 31), terrace(0, -3, 7, 19), terrace(1, -5, 13, 11));
  // Wobble the outline so it reads as a crag, not as stacked drums.
  const eroded: Sdf = (x, y, z) => {
    const a = Math.atan2(z, x);
    const wobble = Math.sin(a * 3 + y * 0.12) * 1.3 + Math.sin(a * 5 + 1) * 0.8;
    const gully = Math.max(0, Math.sin(a * 19 + y * 0.25)) * 0.9;
    return solid(x, y, z) + wobble + gully + Math.sin(y * 1.9) * 0.15;
  };
  const rock = new THREE.Mesh(
    meshSdf(eroded, new THREE.Vector3(-38, -35, -38), new THREE.Vector3(38, 15, 38), 1), clay);
  group.add(rock);

  // x, terrace height, z, width, wall height, depth, floors
  const blocks = [
    [1, 13, -5, 13, 8.5, 9, 3],                              // main temple
    [0, 7, 8, 14, 6, 6, 2], [-12, 7, -3, 7, 6, 12, 2], [13, 7, -4, 7, 6, 11, 2],
    [-19, 1, 12, 10, 6, 7, 2], [-6, 1, 20, 12, 4, 7, 1], [8, 1, 21, 10, 6, 7, 2],
    [20, 1, 10, 9, 5, 8, 2], [-23, 1, -6, 7, 6, 9, 2], [23, 1, -8, 7, 5, 9, 2],
  ];
  blocks.forEach(([x, y, z, w, h, d, floors], i) => {
    const house = ladakhiHouse(w, h, d, floors, { seed: 40 + i * 17, balcony: i === 0 || i === 1, temple: floors > 1 });
    house.position.set(x, y - 0.35, z); // slightly sunk, so no gap shows
    group.add(house);
  });

  // A red upper shrine on the main temple, crowned with the gilded roof.
  const deck = 13 - 0.35 + 8.5 + 0.7;
  const shrine = new THREE.Mesh(new THREE.BoxGeometry(7, 3, 5), red);
  shrine.position.set(1, deck + 1.5, -5);
  group.add(shrine);
  goldRoof(group, 1, deck + 3, -5, 9.5, 7);
  return group;
}

const white = new THREE.MeshStandardMaterial({ color: 0xeee8da, roughness: 0.9, flatShading: true });
const unit = new THREE.BoxGeometry(1, 1, 1);
type Block = [x: number, y: number, z: number, w: number, h: number, d: number, floors: number];

function slab(group: THREE.Group, m: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) {
  const mesh = new THREE.Mesh(unit, m);
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y + h / 2, z); // y is the bottom
  group.add(mesh);
}

function houses(group: THREE.Group, blocks: Block[], seed: number) {
  blocks.forEach(([x, y, z, w, h, d, floors], i) => {
    const house = ladakhiHouse(w, h, d, floors, { seed: seed + i * 13, temple: floors > 1 });
    house.position.set(x, y - 0.35, z);
    group.add(house);
  });
}

// An eroded hill made of stacked flat terraces: [x, z, top, radius].
function hill(group: THREE.Group, terraces: number[][]) {
  const solid = union(...terraces.map(([x, z, top, r]) => cone(x, z, -34, top, r + 7, r)));
  const eroded: Sdf = (x, y, z) => solid(x, y, z) + Math.sin(Math.atan2(z, x) * 5 + y * 0.12) * 0.9 + Math.sin(y * 1.9) * 0.12;
  group.add(new THREE.Mesh(meshSdf(eroded, new THREE.Vector3(-42, -35, -42), new THREE.Vector3(42, 18, 42), 1.1), clay));
}

// Thiksey: many white blocks climbing a hill, with red temples at the top.
function thiksey(): THREE.Group {
  const g = new THREE.Group();
  hill(g, [[0, 0, 1, 31], [0, -4, 5, 23], [0, -8, 10, 15], [0, -10, 15, 8]]);
  houses(g, [
    [-18, 1, 16, 8, 4, 6, 1], [-7, 1, 22, 9, 4, 6, 1], [5, 1, 22, 9, 4, 6, 1], [17, 1, 15, 8, 4, 6, 1],
    [-22, 1, 3, 6, 4, 8, 1], [22, 1, 1, 6, 4, 8, 1],
    [-12, 5, 10, 8, 4, 6, 1], [0, 5, 14, 10, 4, 6, 1], [13, 5, 8, 8, 4, 6, 1],
    [-8, 10, 0, 7, 5, 7, 2], [6, 10, 1, 9, 5, 6, 2], [0, 15, -10, 10, 7, 8, 2],
  ], 200);
  slab(g, red, 0, 15, -3.5, 7, 6, 4);
  goldRoof(g, 0, 15 - 0.35 + 7 + 1.35, -10, 8, 6);
  return g;
}

// Hemis: a walled courtyard with the great assembly hall at the back.
function hemis(): THREE.Group {
  const g = new THREE.Group();
  hill(g, [[0, 0, 0.4, 33]]); // a level rocky shelf, not a block
  houses(g, [
    [0, 0.4, -13, 24, 9, 9, 3], [-18, 0.4, 0, 6, 6, 22, 2], [18, 0.4, 0, 6, 6, 22, 2],
    [-13, 0.4, 16, 12, 4, 5, 1], [13, 0.4, 16, 12, 4, 5, 1],
  ], 300);
  slab(g, red, 0, 0.4, -8.2, 11, 8, 0.8); // painted porch of the hall
  for (const x of [-4.5, -1.5, 1.5, 4.5]) slab(g, white, x, 0.4, -7.5, 0.7, 6, 0.7);
  goldRoof(g, 0, 0.05 + 9 + 1.35, -13, 9, 5);
  slab(g, red, 0, 0.4, 2, 0.4, 11, 0.4); // tall flag mast in the courtyard
  return g;
}

// A large seated, gilded Buddha on a throne, shaped with distance fields.
function buddha(): THREE.Mesh {
  const body = blend(0.7,
    sphere(-2, 1.4, 0.6, 1.5), sphere(2, 1.4, 0.6, 1.5), sphere(0, 1.5, 0.8, 1.9), // crossed legs
    cone(0, 0, 1.5, 6, 2.1, 1.5), sphere(0, 6, 0, 1.7),                            // body and shoulders
    sphere(-1.8, 4, 0.5, 0.7), sphere(1.8, 4, 0.5, 0.7), sphere(0, 3, 1.8, 0.8),   // arms and hands
    sphere(0, 8.3, 0.1, 1.15), cone(0, 0, 9, 10.6, 0.8, 0.15));                    // head and crown
  const all = union(body, box(-0.3, 3.8, 0.6, 2.8));
  return new THREE.Mesh(meshSdf(all, new THREE.Vector3(-5, -1.2, -4), new THREE.Vector3(5, 11.5, 4), 0.3), gold);
}

// Diskit: a gompa stepped on a crag, with the big Maitreya statue beside it.
function diskit(): THREE.Group {
  const g = new THREE.Group();
  hill(g, [[-8, -6, 9, 15], [-10, -9, 14, 8], [0, 0, 1, 30]]);
  houses(g, [[-10, 14, -9, 10, 6, 7, 2], [-13, 9, 3, 7, 4, 6, 1], [-1, 9, -4, 7, 5, 6, 2], [-6, 1, 16, 10, 4, 6, 1]], 400);
  goldRoof(g, -10, 14 - 0.35 + 6 + 1.35, -9, 6, 4);
  slab(g, white, 16, 1, 4, 11, 3, 9); // statue plinth
  const statue = buddha();
  statue.position.set(16, 4.6, 4);
  g.add(statue);
  return g;
}

// Shey: the old palace along a ridge, with its gilded stupa.
function shey(): THREE.Group {
  const g = new THREE.Group();
  hill(g, [[-14, -2, 7, 11], [0, -2, 9, 12], [14, -2, 6, 10], [0, 0, 1, 28]]);
  houses(g, [[-14, 7, -2, 9, 5, 7, 2], [0, 9, -3, 13, 8, 8, 3], [13, 6, -2, 8, 5, 6, 2]], 500);
  slab(g, white, -5, 1, 17, 7, 2.5, 7);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2.6, 16, 12), white);
  dome.position.set(-5, 5, 17);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(1.1, 5, 10), gold);
  spire.position.set(-5, 9.8, 17);
  g.add(dome, spire);
  return g;
}

// A processional stairway up the front, lined with small chortens.
function approach(build: () => THREE.Group): () => THREE.Group {
  return () => {
    const g = build();
    for (let i = 0; i < 24; i++) {
      slab(g, white, 0, -12, 44 - i * 0.7, 5, 12.4 + i * 0.05, 0.75);
      if (i % 6 === 0) {
        for (const x of [-4, 4]) {
          slab(g, white, x, -6, 44 - i * 0.7, 1.6, 7.5, 1.6);
          const tip = new THREE.Mesh(new THREE.ConeGeometry(0.6, 2.2, 8), gold);
          tip.position.set(x, 2.6, 44 - i * 0.7);
          g.add(tip);
        }
      }
    }
    return g;
  };
}

// Which model belongs to which place name.
export const MONASTERIES = [
  { match: /^Lamayuru/, build: approach(monastery) },
  { match: /^Thiksey/, build: approach(thiksey) },
  { match: /^Hemis/, build: approach(hemis) },
  { match: /^Diskit/, build: approach(diskit) },
  { match: /^Shey/, build: approach(shey) },
];
