import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { VehicleSpec } from './specs';

const AXLE_Y = -0.42; // height of the wheel centres, relative to the body

const mat = (color: number, roughness = 0.4, metalness = 0.3) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });
const dark = mat(0x15181b, 0.6), rubber = mat(0x111111, 0.95, 0), metal = mat(0xc3c8ce, 0.25, 0.9);
const steel = mat(0x6a7076, 0.4, 0.7);
const liner = mat(0x24282c, 0.7, 0.1);
const caliperRed = mat(0xa3121c, 0.45, 0.3);
const glass = new THREE.MeshStandardMaterial({
  color: 0x152734, roughness: 0.105, metalness: 0.24,
  transparent: true, opacity: 0.76, depthWrite: true, side: THREE.DoubleSide,
});
const headlamp = new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xfff3c4, emissiveIntensity: 0.6 });
const taillamp = new THREE.MeshStandardMaterial({ color: 0xd8231c, emissive: 0xd8231c, emissiveIntensity: 0.5 });
export function brakeLights(on:boolean) {
  taillamp.emissiveIntensity=on?3.1:.28;
}
const amber = new THREE.MeshStandardMaterial({ color: 0xd88a1a, emissive: 0xd88a1a, emissiveIntensity: 0.4 });

function add(g: THREE.Object3D, geometry: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, tilt = 0) {
  const mesh = new THREE.Mesh(geometry, m);
  mesh.position.set(x, y, z);
  mesh.rotation.x = tilt;
  g.add(mesh);
  return mesh;
}
const rounded = (w: number, h: number, d: number, r = 0.06) =>
  new RoundedBoxGeometry(w, h, d, Math.min(w,h,d)<0.12?1:2, Math.min(r, w / 2, h / 2, d / 2));

function bar(g: THREE.Object3D, a: number[], b: number[], r: number, m: THREE.Material) {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), dir = to.clone().sub(from);
  const mesh = add(g, new THREE.CylinderGeometry(r,r,dir.length()+r*.8,8), m, 0, 0, 0);
  mesh.position.copy(from).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, dir.normalize());
}

function trapezoid(topW: number, bottomW: number, h: number, depth: number) {
  const s = new THREE.Shape();
  s.moveTo(-bottomW, -h / 2); s.lineTo(bottomW, -h / 2); s.lineTo(topW, h / 2); s.lineTo(-topW, h / 2); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2 });
  g.translate(0, 0, -depth / 2);
  return g;
}

// Body keys: [u (-1 tail, 1 nose), width, shoulder (beltline), crown]
const BODY: Record<string, number[][]> = {
  coupe: [[-1, .9, .22, .26], [-.8, 1.0, .26, .29], [-.55, 1.05, .24, .24], [-.15, .97, .16, .20],
    [.3, .97, .16, .21], [.62, 1.02, .18, .22], [.88, .97, .14, .18], [1, .86, .06, .10]],
  pickup: [[-1, .97, .35, .36], [-.6, .99, .35, .36], [-.35, .96, .35, .36], [0, .96, .35, .36],
    [.55, 1.0, .36, .38], [.9, .99, .33, .36], [1, .93, .26, .29]],
  offroad: [[-1, .94, .38, .40], [-.6, .96, .40, .42], [0, .95, .40, .42], [.45, .94, .40, .42], [.8, .9, .38, .40], [1, .85, .34, .37]],
};

function sample(keys: number[][], u: number, col: number) {
  let i = 0;
  while (i < keys.length - 2 && u > keys[i + 1][0]) i++;
  const at = (k: number) => keys[THREE.MathUtils.clamp(k, 0, keys.length - 1)][col];
  const t = (u - keys[i][0]) / (keys[i + 1][0] - keys[i][0]);
  const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

function loft(rings: THREE.Vector3[][], m: THREE.Material, caps = true) {
  const group = new THREE.Group();
  const mesh = (points: THREE.Vector3[], index: number[]) => {
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    group.add(new THREE.Mesh(geometry, m));
  };
  for (let j = 0; j < rings[0].length - 1; j++) {
    const points = rings.flatMap((r) => [r[j], r[j + 1]]), index: number[] = [];
    for (let i = 0; i < rings.length - 1; i++) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    mesh(points, index);
  }
  if (caps) for (const front of [false, true]) {
    const ring = rings[front ? rings.length - 1 : 0];
    const centre = ring.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(ring.length);
    const index: number[] = [];
    for (let j = 1; j < ring.length; j++) index.push(0, front ? j : j + 1, front ? j + 1 : j);
    mesh([centre, ...ring], index);
  }
  return group;
}

const ring = (half: number[][], z: number) => [
  ...half.map(([x, y]) => new THREE.Vector3(x, y, z)),
  ...half.slice(0, -1).reverse().map(([x, y]) => new THREE.Vector3(-x, y, z)),
];

function hull(spec: VehicleSpec, paint: THREE.Material, start=-1) {
  const { x, z } = spec.halfSize, keys = BODY[spec.style];
  const axle = spec.wheelbase / 2, arch = spec.wheelRadius + 0.09;
  const bottom = spec.style === 'coupe' ? -0.62 : -0.55;
  const pickup = spec.style === 'pickup';
  const rings = Array.from({ length: 101 }, (_, i) => {
    const u = start+(1-start)*i/100, at = u * z;
    const d = Math.abs(Math.abs(at) - axle);
    const low = d < arch ? Math.max(bottom, AXLE_Y + Math.sqrt(arch * arch - d * d)) : bottom;
    const w = x * sample(keys, u, 1);
    const shoulder = Math.max(sample(keys, u, 2), low + 0.05);
    const open = pickup && u < -0.4;
    const crown = open ? 0.02 : sample(keys, u, 3);
    return ring([
      [0, bottom], [w - 0.45, bottom], [w - 0.45, low], [w - 0.03, low],
      [w + 0.02, (low + shoulder) / 2],
      [open ? w * 0.99 : w * 0.95, shoulder],
      open ? [w * 0.87, shoulder] : [w * 0.68, shoulder + 0.015],
      open ? [w * 0.85, crown + 0.02] : [w * 0.34, crown],
      [0, crown],
    ], at);
  });
  return loft(rings, paint);
}

function canopy(keys: number[][], m: THREE.Material) {
  const first = keys[0][0], last = keys[keys.length - 1][0];
  return loft(Array.from({ length: 41 }, (_, i) => {
    const at = first + (last - first) * (i / 40);
    const w = sample(keys, at, 1), base = sample(keys, at, 2), top = sample(keys, at, 3);
    const r = ring([[w, base], [w * 0.9, base + (top - base) * 0.6], [w * 0.7, top - 0.025], [0, top]], at);
    return [...r, r[0].clone()];
  }), m);
}

// Roof plugs onto the greenhouse: vertical sides at 0.74w, H-0.06..H.
function roofCap(g: THREE.Group, keys: number[][], m: THREE.Material) {
  const first = keys[0][0], last = keys[keys.length - 1][0];
  g.add(loft(Array.from({ length: 33 }, (_, i) => {
    const at = first + (last - first) * (i / 32);
    const W = sample(keys, at, 1) * 0.74, H = sample(keys, at, 2);
    const r = ring([[W, H - 0.06], [W, H], [W * 0.8, H + 0.03], [0, H + 0.035]], at);
    return [...r, r[0].clone()];
  }), m));
}

// Solid A/B/C/D pillars: body-colour or black, beltline to roof edge,
// following the glass taper so the roof is structurally carried.
function pillars(g: THREE.Group, cab: number[][], stations: { at: number; lean?: number; m: THREE.Material }[]) {
  for (const s of [-1, 1]) for (const st of stations) {
    const at = st.at, lean = st.lean ?? 0;
    const w = sample(cab, at, 1), base = sample(cab, at, 2), top = sample(cab, at, 3);
    const h = top - base;
    const pts = [
      [s * w, base - 0.02, at + lean],
      [s * w * 0.9, base + h * 0.6, at + lean * 0.4],
      [s * w * 0.72, top - 0.03, at],
    ];
    for (let k = 0; k < 2; k++) bar(g, pts[k], pts[k + 1], st.m === dark ? 0.04 : 0.048, st.m);
  }
}

// Black drip rail along the roof edge, tying every pillar head together.
function dripRail(g: THREE.Group, keys: number[][], m: THREE.Material) {
  const first = keys[0][0], last = keys[keys.length - 1][0];
  for (const s of [-1, 1]) {
    let prev: number[] | null = null;
    for (let i = 0; i <= 12; i++) {
      const at = first + (last - first) * (i / 12);
      const p = [s * sample(keys, at, 1) * 0.74, sample(keys, at, 2) - 0.05, at];
      if (prev) bar(g, prev, p, 0.022, m);
      prev = p;
    }
  }
}

function flares(g: THREE.Group, spec: VehicleSpec, wide: number, m: THREE.Material) {
  for (const s of [-1, 1]) for (const end of [-1, 1]) {
    add(g, new THREE.TorusGeometry(spec.wheelRadius + 0.12, 0.05, 8, 28, Math.PI).rotateY(-Math.PI / 2),
      m, s * (spec.halfSize.x - 0.02), AXLE_Y, end * spec.wheelbase / 2).scale.x = wide;
  }
}

// ============================================================
// 2025 BMW M4 COMPETITION — Dart coupe
// ============================================================
function m4Details(g: THREE.Group, spec: VehicleSpec, paint: THREE.Material) {
  const { x, z } = spec.halfSize;
  const axle = spec.wheelbase / 2;
  const cab = [
    [-1.30, 0.60, 0.22, 0.30],
    [-0.92, 0.70, 0.20, 0.50],
    [-0.30, 0.75, 0.18, 0.56],
    [0.20, 0.74, 0.18, 0.54],
    [0.92, 0.66, 0.20, 0.26],
  ];
  g.add(canopy(cab, glass));
  const roofKeys = cab.slice(0, 4).map(([at, w, , h]) => [at, w, h]);
  roofCap(g, roofKeys, dark);
  pillars(g, cab, [
    { at: 0.20, lean: 0.72, m: paint },  // A
    { at: -0.30, m: dark },              // B
    { at: -0.92, m: paint },             // C (Hofmeister)
  ]);
  dripRail(g, roofKeys, dark);
  for (const s of [-1, 1]) {
    add(g, rounded(0.24, 0.28, 0.05, 0.05), dark, s * 0.16, -0.12, z - 0.02);
    add(g, rounded(0.18, 0.22, 0.04, 0.03), mat(0x0a0c0e, 0.8, 0.2), s * 0.16, -0.12, z + 0.005);
  }
  for (const s of [-1, 1]) {
    const lamp = add(g, rounded(0.4, 0.09, 0.12, 0.03), dark, s * (x - 0.34), 0.02, z - 0.03);
    lamp.rotation.y = -s * 0.25;
    for (let k = 0; k < 2; k++) {
      const drl = add(g, rounded(0.14, 0.02, 0.02, 0.006), headlamp, s * (x - 0.46 + k * 0.18), 0.02, z + 0.04);
      drl.rotation.y = -s * 0.25;
    }
    const intake = add(g, rounded(0.36, 0.22, 0.1, 0.04), dark, s * (x - 0.3), -0.30, z - 0.02);
    intake.rotation.y = -s * 0.18;
  }
  add(g, rounded(x * 1.7, 0.04, 0.18, 0.01), dark, 0, -0.50, z - 0.04);
  for (const s of [-1, 1]) add(g, rounded(0.26, 0.03, 0.85, 0.015), paint, s * 0.26, 0.22, 1.55);
  for (const s of [-1, 1]) {
    add(g, rounded(0.02, 0.06, 2.6, 0.01), dark, s * x * 0.92, 0.20, -0.2);
    add(g, rounded(0.03, 0.16, 0.14, 0.01), dark, s * x * 0.99, 0.0, axle - 0.62);
    add(g, rounded(0.09, 0.08, 1.7, 0.03), dark, s * (x - 0.05), -0.45, -0.1);
    add(g, rounded(0.03, 0.04, 0.22, 0.01), dark, s * x * 0.97, 0.06, -0.35);
    bar(g, [s * 0.68, 0.22, 0.62], [s * (x + 0.1), 0.30, 0.55], 0.024, dark);
    add(g, rounded(0.2, 0.12, 0.14, 0.04), dark, s * (x + 0.16), 0.32, 0.55);
  }
  for (const s of [-1, 1]) {
    add(g, rounded(0.5, 0.07, 0.07, 0.02), taillamp, s * (x - 0.36), 0.16, -z - 0.01).rotation.z = s * 0.06;
    for (const dx of [0.34, 0.5]) add(g, new THREE.CylinderGeometry(0.05, 0.055, 0.12, 16).rotateX(Math.PI / 2), metal, s * dx, -0.42, -z - 0.06);
  }
  for(const s of [-1,1]){
    add(g,rounded(.55,.107,.098,.028),liner,s*.521,.135,-z-.011).rotation.z=s*.07;
    add(g,rounded(.493,.027,.037,.01),taillamp,s*.521,.167,-z-.068).rotation.z=s*.07;
    add(g,rounded(.27,.024,.03,.009),taillamp,s*.627,.113,-z-.068).rotation.z=s*.06;
    for(const dx of [.34,.5])add(g,new THREE.CircleGeometry(.041,16).rotateY(Math.PI),dark,s*dx,-.42,-z-.123);
    for(const dx of [.1,.23,.64])add(g,rounded(.024,.147,.274,.008),liner,s*dx,-.426,-z+.024);
  }
  const plate=textDecal('DL 8C TK 4682',.53,.129,'#12151b');
  plate.rotation.y=Math.PI;plate.position.set(0,0,-z-.038);g.add(plate);
  add(g,rounded(.43,.023,.045,.01),taillamp,0,.314,-1.319);
  add(g, rounded(x * 1.5, 0.035, 0.12, 0.015), dark, 0, 0.26, -z + 0.06);
  add(g, rounded(x * 1.6, 0.2, 0.14, 0.04), dark, 0, -0.40, -z + 0.02);
  add(g, rounded(0.46, 0.12, 0.02, 0.01), metal, 0, 0.0, -z - 0.02);
}

// ============================================================
// 2022 TOYOTA HILUX — Porter pickup
// ============================================================
function hiluxDetails(g: THREE.Group, spec: VehicleSpec, paint: THREE.Material) {
  const { x, z } = spec.halfSize;
  const top = 0.36, floor = 0.02;
  const cabFront = 1.42, cabBack = -1.05;
  const bedFront = cabBack - 0.02, bedLen = bedFront + z, bedMid = (bedFront - z) / 2;
  const axle = spec.wheelbase / 2;

  const cab = [
    [cabBack - 0.12, 0.83, top, 0.84],
    [cabBack + 0.05, 0.87, top, 0.95],
    [0.05,           0.88, top, 0.97],
    [0.70,           0.87, top, 0.95],
    [1.05,           0.84, top, 0.86],
    [cabFront,       0.78, top, 0.42],
  ];
  g.add(canopy(cab, glass));
  const roofKeys = cab.slice(0, 5).map(([at, w, , h]) => [at, w, h]);
  roofCap(g, roofKeys, paint);
  pillars(g, cab, [
    { at: 1.05, lean: 0.37, m: paint }, // A
    { at: 0.15, m: dark },              // B
    { at: -1.02, m: paint },            // C
  ]);
  dripRail(g, roofKeys, dark);
  for (const s of [-1, 1]) {
    for (const at of [1.02, 0.28, -0.98]) add(g, rounded(0.015, 0.46, 0.015, 0.004), dark, s * x * 0.99, 0.06, at);
    add(g, rounded(0.035, 0.05, 0.2, 0.012), paint, s * x * 0.99, 0.22, 0.62);
    add(g, rounded(0.035, 0.05, 0.2, 0.012), paint, s * x * 0.99, 0.22, -0.30);
    bar(g, [s * x * 0.86, 0.40, 1.40], [s * (x + 0.16), 0.47, 1.38], 0.026, dark);
    add(g, rounded(0.16, 0.18, 0.12, 0.04), paint, s * (x + 0.22), 0.49, 1.38);
  }
  for (const s of [-1, 1]) add(g, rounded(0.02, 0.07, 2.5, 0.01), dark, s * x * 0.9, top + 0.01, 0.18);
  add(g, rounded(0.02, 0.16, 0.16, 0.006), paint, x * 0.995, 0.12, -0.8);
  bar(g, [0, 0.95, -0.85], [0, 1.14, -0.97], 0.01, dark);
  add(g, rounded(0.6, 0.04, 1.0, 0.02), paint, 0, 0.41, 2.05);
  add(g, rounded(1.5, 0.03, 0.12, 0.01), dark, 0, 0.41, 1.46);

  add(g, trapezoid(0.66, 0.54, 0.38, 0.05), steel, 0, 0.1, z - 0.055);
  add(g, trapezoid(0.62, 0.5, 0.34, 0.08), mat(0x23262a, 0.5, 0.4), 0, 0.1, z - 0.03);
  for (let k = 0; k < 2; k++) add(g, rounded(1.05, 0.05, 0.04, 0.015), metal, 0, 0.04 + k * 0.11, z + 0.02);
  const oval = add(g, new THREE.TorusGeometry(0.075, 0.014, 10, 28), metal, 0, 0.1, z + 0.04);
  oval.scale.x = 1.35;
  add(g, new THREE.TorusGeometry(0.05, 0.011, 10, 24), metal, 0, 0.1, z + 0.04).scale.set(0.7, 1, 1);
  add(g, new THREE.TorusGeometry(0.05, 0.011, 10, 24), metal, 0, 0.1, z + 0.04).scale.set(1.3, 0.45, 1);
  for (const s of [-1, 1]) {
    const lamp = add(g, rounded(0.5, 0.14, 0.16, 0.03), dark, s * (x - 0.32), 0.17, z - 0.03);
    lamp.rotation.y = -s * 0.22;
    const lens = add(g, rounded(0.46, 0.1, 0.04, 0.015), glass, s * (x - 0.33), 0.17, z + 0.05);
    lens.rotation.y = -s * 0.22;
    const brow = add(g, rounded(0.5, 0.02, 0.06, 0.008), metal, s * (x - 0.32), 0.25, z + 0.01);
    brow.rotation.y = -s * 0.22;
    const drl = add(g, rounded(0.4, 0.02, 0.02, 0.006), headlamp, s * (x - 0.34), 0.12, z + 0.07);
    drl.rotation.y = -s * 0.22;
    add(g, rounded(0.16, 0.16, 0.08, 0.03), dark, s * (x - 0.3), -0.40, z - 0.02);
    add(g, new THREE.SphereGeometry(0.055, 16, 10), headlamp, s * (x - 0.3), -0.40, z + 0.02).scale.z = 0.5;
  }
  add(g, trapezoid(0.5, 0.6, 0.16, 0.06), dark, 0, -0.42, z + 0.02);
  add(g, rounded(x * 1.9, 0.2, 0.18, 0.06), paint, 0, -0.25, z - 0.02);
  add(g, rounded(x * 1.86, 0.24, 0.16, 0.05), dark, 0, -0.45, z - 0.04);
  add(g, rounded(x * 1.1, 0.12, 0.08, 0.03), steel, 0, -0.55, z - 0.02);

  flares(g, spec, 1.7, dark);
  for (const s of [-1, 1]) {
    add(g, rounded(0.16, 0.05, 1.9, 0.02), steel, s * (x + 0.03), -0.50, -0.1);
    add(g, rounded(0.24, 0.3, 0.02, 0.008), dark, s * x * 0.75, -0.62, -axle - 0.5);
  }

  add(g, rounded(x * 1.55, 0.02, bedLen - 0.12, 0.01), dark, 0, floor + 0.015, bedMid);
  for (let k = -3; k <= 3; k++) add(g, rounded(0.05, 0.02, bedLen - 0.24, 0.005), liner, k * 0.22, floor + 0.035, bedMid);
  add(g, rounded(x * 1.5, 0.4, 0.05, 0.02), dark, 0, 0.20, bedFront + 0.05);
  add(g, rounded(x * 1.5, 0.4, 0.04, 0.02), dark, 0, 0.20, -z + 0.06);
  for (const s of [-1, 1]) {
    add(g, rounded(0.05, 0.34, bedLen - 0.1, 0.02), dark, s * x * 0.80, 0.20, bedMid);
    add(g, rounded(0.16, 0.26, 0.95, 0.08), dark, s * x * 0.70, 0.14, -axle);
    add(g, rounded(0.12, 0.035, bedLen, 0.012), dark, s * x * 0.93, top + 0.015, bedMid);
    for (const e of [bedFront + 0.16, -z + 0.16]) add(g, rounded(0.06, 0.05, 0.06, 0.015), metal, s * x * 0.78, floor + 0.03, e);
  }

  add(g, rounded(x * 1.7, 0.55, 0.06, 0.02), paint, 0, 0.08, -z - 0.02);
  // Stamped tailgate with recessed handle and wraparound lamp clusters.
  add(g,rounded(1.56,.048,.06,.012),liner,0,.378,-z-.025);
  add(g,rounded(1.39,.042,.032,.012),steel,0,-.174,-z-.062);
  add(g,rounded(1.39,.029,.026,.01),dark,0,-.206,-z-.068);
  add(g,rounded(.4,.032,.056,.012),taillamp,0,.812,cabBack-.142);
  for(const s of [-1,1]){
    add(g,rounded(.053,.27,.078,.019),steel,s*.756,.172,-z-.038);
    add(g,rounded(.213,.502,.169,.054),dark,s*.829,.1,-z+.004);
    add(g,rounded(.16,.429,.106,.036),mat(0x7a0812,.26,.13),s*.829,.11,-z-.053);
    add(g,rounded(.133,.057,.026,.013),headlamp,s*.829,.073,-z-.114);
    add(g,rounded(.128,.042,.026,.01),amber,s*.829,.135,-z-.115);
    add(g,rounded(.135,.091,.036,.016),taillamp,s*.829,.235,-z-.115);
    add(g,rounded(.135,.074,.03,.012),taillamp,s*.829,-.023,-z-.115);
    add(g,rounded(.022,.397,.028,.01),taillamp,s*.903,.11,-z-.111);
    add(g,rounded(.25,.043,.028,.01),taillamp,s*.716,-.411,-z-.156);
    bar(g,[s*.713,.39,-1.74],[s*.713,.779,-1.324],.048,steel);
    bar(g,[s*.713,.39,-1.296],[s*.713,.779,-1.324],.048,steel);
    add(g,rounded(.211,.057,.565,.022),liner,s*.709,.399,-1.509);
    add(g,rounded(.092,.054,1.65,.021),dark,s*.519,.983,-.132);
    for(const b of [-.45,.22])add(g,rounded(.063,.042,.191,.018),metal,s*.936,.205,b);
  }
  bar(g,[-.723,.781,-1.324],[.723,.781,-1.324],.047,steel);
  add(g,rounded(.48,.048,.042,.015),metal,0,.312,-z-.085);
  const stamp = textDecal('TOYOTA', 1.08, .234, '#d1dae1');
  stamp.rotation.y = Math.PI;
  stamp.position.set(0, 0.06, -z - 0.06);
  g.add(stamp);
  add(g, rounded(0.45, 0.07, 0.04, 0.015), dark, 0, 0.32, -z - 0.04);
  for (const s of [-1, 1]) {
    add(g, rounded(0.15, 0.32, 0.1, 0.03), taillamp, s * (x - 0.08), 0.20, -z - 0.01);
    add(g, rounded(0.15, 0.1, 0.1, 0.03), mat(0xe8e8e8, 0.3, 0.1), s * (x - 0.08), 0.0, -z - 0.01);
  }
  add(g, rounded(x * 1.8, 0.24, 0.18, 0.05), steel, 0, -0.40, -z - 0.05);
  for (const s of [-1, 1]) {
    add(g, rounded(0.2, 0.24, 0.3, 0.04), dark, s * (x - 0.02), -0.40, -z + 0.05);
    add(g, rounded(0.3, 0.03, 0.12, 0.01), dark, s * (x - 0.55), -0.27, -z - 0.08);
  }
  add(g, rounded(0.5, 0.16, 0.03, 0.01), dark, 0, -0.38, -z - 0.14);
  const plate = textDecal('DL 3C AB 2147', 0.59, 0.15, '#171d24');
  plate.rotation.y = Math.PI;
  plate.position.set(0, -0.38, -z - 0.16);
  g.add(plate);
  bar(g, [-0.5, -0.50, -z + 0.1], [-0.5, -0.52, -z - 0.12], 0.035, metal);
}

// ============================================================
// JEEP WRANGLER RUBICON — Ibex 4x4
// ============================================================
function wranglerDetails(g: THREE.Group, spec: VehicleSpec, paint: THREE.Material) {
  const { x, z } = spec.halfSize;
  const axle = spec.wheelbase / 2, top = 0.40;
  // Hill taxi with a steel roof basket, strapped bags and yellow commercial plate.
  for(const side of [-1,1]) {
    add(g,rounded(.045,.14,2.12,.01),dark,.68*side,1.13,-.67);
    add(g,rounded(.035,.05,2.12,.01),steel,.68*side,1.29,-.67);
    add(g,rounded(.024,.058,3.9,.01),amber,side*.94,.18,0);
  }
  for(let i=0;i<6;i++) add(g,rounded(1.4,.05,.045,.01),dark,0,1.14,-1.7+i*.41);
  add(g,rounded(1.21,.35,1.28,.14),mat(0x2e566c,.97,0),0,1.34,-.9);
  for(const x of [-.4,.4]) add(g,rounded(.04,.02,1.18,.01),dark,x,1.516,-.9);
  for(const side of [-1,1]){
    add(g,rounded(.118,.625,.125,.026),paint,side*.778,.67,-1.817);
    add(g,rounded(.213,.31,.067,.034),liner,side*.831,.137,-z-.037);
    add(g,rounded(.158,.117,.061,.022),taillamp,side*.831,.204,-z-.076);
    add(g,rounded(.158,.065,.058,.011),headlamp,side*.831,.095,-z-.077);
    add(g,rounded(.166,.045,.057,.011),amber,side*.831,.036,-z-.077);
  }
  add(g,rounded(.35,.046,.064,.012),taillamp,0,.89,-1.883);
  for(let j=0;j<36;j++){
    const a=j*Math.PI/18;
    add(g,new THREE.BoxGeometry(.06,.052,.204),liner,Math.sin(a)*.461,.25+Math.cos(a)*.461,-z-.157).rotation.z=-a;
  }
  add(g,new THREE.TorusGeometry(.196,.017,6,32),steel,0,.25,-z-.255);
  const taxiPlate=textDecal('HP 01 4826',.54,.14,'#171d24');
  taxiPlate.position.set(.49,-.34,-z-.17);
  taxiPlate.rotation.y=Math.PI;
  g.add(taxiPlate);
  const cab = [
    [-1.86, 0.86, top, 0.92],
    [-1.68, 0.88, top, 1.00],
    [0.34, 0.88, top, 1.01],
    [0.56, 0.86, top, 0.96],
    [0.84, 0.84, top, 0.44],
  ];
  g.add(canopy(cab, glass));
  const roofKeys = cab.slice(0, 4).map(([at, w, , h]) => [at, w, h]);
  roofCap(g, roofKeys, paint);
  pillars(g, cab, [
    { at: 0.56, lean: 0.28, m: paint }, // A
    { at: -0.20, m: dark },             // B
    { at: -0.95, m: paint },            // C
    { at: -1.68, m: paint },            // D
  ]);
  dripRail(g, roofKeys, dark);
  for (let k = 0; k < 4; k++) add(g, rounded(1.3, 0.02, 0.06, 0.01), paint, 0, 1.05, -1.4 + k * 0.55);
  for (let k = -3; k <= 3; k++) add(g, rounded(0.09, 0.3, 0.05, 0.02), dark, k * 0.13, 0.06, z - 0.01);
  for (const s of [-1, 1]) {
    add(g, new THREE.TorusGeometry(0.11, 0.02, 10, 28), metal, s * 0.52, 0.10, z + 0.01);
    add(g, new THREE.SphereGeometry(0.09, 20, 12), headlamp, s * 0.52, 0.10, z - 0.01).scale.z = 0.5;
  }
  add(g, rounded(x * 1.9, 0.22, 0.22, 0.05), dark, 0, -0.35, z + 0.02);
  for (const s of [-1, 1]) {
    add(g, new THREE.SphereGeometry(0.06, 16, 10), headlamp, s * 0.5, -0.32, z + 0.1).scale.z = 0.4;
    add(g, rounded(0.05, 0.12, 0.06, 0.01), mat(0xc01818, 0.5, 0.3), s * 0.3, -0.25, z + 0.08);
  }
  flares(g, spec, 2.2, dark);
  for (const s of [-1, 1]) for (const e of [-1, 1]) {
    add(g, rounded(0.34, 0.06, 0.8, 0.02), dark, s * (x - 0.02), 0.22, e * axle);
    add(g, rounded(0.26, 0.03, 0.14, 0.01), amber, s * (x - 0.02), 0.24, e * axle + e * 0.42);
  }
  add(g, rounded(0.9, 0.04, 1.1, 0.02), paint, 0, 0.41, 1.6);
  for (const s of [-1, 1]) add(g, rounded(0.06, 0.05, 0.12, 0.01), dark, s * 0.55, 0.4, 2.1);
  for (const s of [-1, 1]) add(g, rounded(0.12, 0.1, 2.2, 0.04), dark, s * (x + 0.02), -0.50, -0.2);
  for (const s of [-1, 1]) {
    add(g, rounded(0.02, 0.06, 3.4, 0.01), dark, s * x * 0.92, top + 0.01, -0.5);
    for (const at of [0.5, -0.2, -0.95]) add(g, rounded(0.015, 0.55, 0.015, 0.004), dark, s * x * 0.99, 0.1, at);
    for (const at of [0.15, -0.6]) add(g, rounded(0.04, 0.05, 0.16, 0.01), dark, s * x, 0.26, at);
    for (const at of [0.62, -0.05, -0.8]) add(g, rounded(0.03, 0.08, 0.03, 0.01), dark, s * x * 0.99, 0.3, at);
    bar(g, [s * x * 0.86, 0.55, 0.8], [s * (x + 0.18), 0.61, 0.78], 0.026, dark);
    add(g, rounded(0.16, 0.22, 0.12, 0.03), dark, s * (x + 0.24), 0.63, 0.78);
  }
  for (const s of [-1, 1]) add(g, rounded(0.16, 0.26, 0.08, 0.02), taillamp, s * (x - 0.1), 0.16, -z - 0.02);
  add(g, new THREE.TorusGeometry(0.34, 0.14, 16, 36), rubber, 0, 0.25, -z - 0.16);
  add(g, new THREE.CylinderGeometry(0.2, 0.2, 0.1, 24).rotateX(Math.PI / 2), metal, 0, 0.25, -z - 0.17);
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3;
    bar(g, [0, 0.25, -z - 0.24], [Math.cos(a) * 0.17, 0.25 + Math.sin(a) * 0.17, -z - 0.24], 0.02, dark);
  }
  add(g, rounded(x * 1.9, 0.2, 0.18, 0.05), dark, 0, -0.40, -z - 0.04);
  for (const s of [-1, 1]) add(g, rounded(0.12, 0.05, 0.03, 0.01), taillamp, s * 0.4, -0.32, -z - 0.12);
}

function textDecal(text: string, w: number, h: number, color: string): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 1024, 256);
  if(/^(DL|HP) /.test(text)){ctx.fillStyle=text.startsWith('HP')?'#ffc326':'#f9f9ed';ctx.fillRect(0,0,1024,256);ctx.fillStyle='#235585';ctx.fillRect(0,0,58,256);}
  ctx.fillStyle = color;
  ctx.font = 'bold 150px Arial, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(/^(DL|HP) /.test(text)?text:text.split('').join(' '), 532, 140,910);
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8;
  return new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.35, metalness: 0.25 }),
  );
}

const CAB: Record<string, { dash: number; seats: number; bench: number | null; roof: number; floor: number; seatY: number; dashY: number }> = {
  pickup:  { dash: 1.16, seats: 0.38, bench: -0.78, roof: 0.95, floor: -0.50, seatY: 0.0, dashY: 0.0 },
  offroad: { dash: 0.62, seats: -0.15, bench: -1.25, roof: 1.00, floor: -0.50, seatY: 0.0, dashY: 0.0 },
  coupe:   { dash: 0.66, seats: -0.25, bench: null, roof: 0.56, floor: -0.56, seatY: -0.26, dashY: -0.18 },
};

function carInterior(g: THREE.Group, spec: VehicleSpec,driverWheel?:THREE.Group) {
  const lay = CAB[spec.style];
  if (!lay) return;
  const { x } = spec.halfSize;
  const trim = mat(0x1c1e22, 0.85, 0.05);
  const fabric = mat(spec.style === 'offroad' ? 0x5f1414 : 0x26282c, 0.95, 0);
  const screen = new THREE.MeshStandardMaterial({
    color: 0x05070a, roughness: 0.15, metalness: 0.4,
    emissive: 0x1a2c3f, emissiveIntensity: 0.5,
  });
  const steerX = -0.42;
  const rearZ = lay.bench ?? lay.seats - 0.9;
  const sy = lay.seatY, dy = lay.dashY;

  add(g, rounded(x * 1.6, 0.04, lay.dash - rearZ + 0.6, 0.02), fabric, 0, lay.floor, (lay.dash + rearZ) / 2);
  add(g, rounded(0.3, 0.22, 1.4, 0.06), trim, 0, lay.floor + 0.12, lay.seats + 0.1);

  add(g, rounded(x * 1.7, 0.24, 0.42, 0.08), trim, 0, 0.16 + dy, lay.dash + 0.12, -0.12);
  add(g, rounded(x * 1.6, 0.07, 0.4, 0.03), trim, 0, 0.30 + dy, lay.dash + 0.06, -0.18);
  add(g, rounded(0.52, 0.1, 0.22, 0.04), trim, steerX, 0.30 + dy, lay.dash - 0.06);
  add(g, rounded(0.44, 0.14, 0.02, 0.01), screen, steerX, 0.28 + dy, lay.dash - 0.15, -0.3);
  add(g, rounded(0.38, 0.24, 0.03, 0.01), screen, 0, 0.22 + dy, lay.dash - 0.1, -0.25);
  for (const s of [-1, 1]) {
    add(g, rounded(0.16, 0.09, 0.03, 0.01), trim, s * 0.26, 0.30 + dy, lay.dash - 0.08, -0.2);
    add(g, rounded(0.12, 0.14, 0.03, 0.01), trim, s * (x - 0.12), 0.24 + dy, lay.dash - 0.02, -0.2);
  }
  add(g, rounded(0.4, 0.06, 0.03, 0.01), metal, 0, 0.08 + dy, lay.dash - 0.12, -0.3);

  bar(g, [steerX, 0.16 + dy, lay.dash - 0.02], [steerX, 0.24 + dy, lay.dash - 0.24], 0.035, trim);
  const pivot = new THREE.Group();
  pivot.position.set(steerX, 0.26 + dy, lay.dash - 0.28);
  pivot.rotation.x = -0.42;
  (driverWheel??g).add(pivot);
  add(pivot, new THREE.TorusGeometry(0.185, 0.026, 12, 32), trim, 0, 0, 0);
  add(pivot, new THREE.CylinderGeometry(0.05, 0.06, 0.05, 16).rotateX(Math.PI / 2), trim, 0, 0, 0.02);
  for (const a of [0, Math.PI, -Math.PI / 2])
    bar(pivot, [0, 0, 0], [Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0], 0.02, trim);
  add(pivot, rounded(0.16, 0.09, 0.03, 0.01), metal, 0, -0.03, 0.01);

  add(g, rounded(0.3, 0.26, 0.9, 0.06), trim, 0, 0.02 + sy, lay.seats + 0.45);
  bar(g, [0, 0.14 + sy, lay.seats + 0.35], [0, 0.26 + sy, lay.seats + 0.28], 0.02, metal);
  add(g, new THREE.SphereGeometry(0.035, 12, 10), trim, 0, 0.27 + sy, lay.seats + 0.27);
  add(g, rounded(0.24, 0.08, 0.3, 0.03), fabric, 0, 0.16 + sy, lay.seats + 0.72);

  const seat = (sx: number, sz: number) => {
    add(g, rounded(0.5, 0.14, 0.52, 0.05), fabric, sx, 0.02 + sy, sz);
    for (const s of [-1, 1]) add(g, rounded(0.08, 0.1, 0.5, 0.03), fabric, sx + s * 0.24, 0.1 + sy, sz);
    add(g, rounded(0.5, 0.5, 0.16, 0.06), fabric, sx, 0.3 + sy, sz - 0.28, -0.22);
    for (const s of [-1, 1]) add(g, rounded(0.08, 0.4, 0.12, 0.04), fabric, sx + s * 0.24, 0.3 + sy, sz - 0.26, -0.22);
    add(g, rounded(0.24, 0.12, 0.12, 0.05), fabric, sx, 0.56 + sy, sz - 0.38, -0.22);
  };
  seat(steerX, lay.seats);
  seat(-steerX, lay.seats);

  if (lay.bench !== null) {
    add(g, rounded(x * 1.55, 0.14, 0.5, 0.05), fabric, 0, 0.02 + sy, lay.bench);
    add(g, rounded(x * 1.55, 0.44, 0.14, 0.06), fabric, 0, 0.28 + sy, lay.bench - 0.26, -0.18);
    for (const hx of [-0.55, 0, 0.55]) add(g, rounded(0.2, 0.1, 0.1, 0.04), fabric, hx, 0.52 + sy, lay.bench - 0.32, -0.18);
  }

  for (const s of [-1, 1]) {
    add(g, rounded(0.05, 0.34, lay.dash - rearZ + 0.3, 0.02), trim, s * x * 0.9, 0.14, (lay.dash + rearZ) / 2);
    add(g, rounded(0.09, 0.07, 0.55, 0.03), trim, s * x * 0.84, 0.24, lay.seats + 0.1);
    add(g, rounded(0.04, 0.05, 0.16, 0.01), metal, s * x * 0.84, 0.28, lay.seats + 0.42);
  }

  if(driverWheel)return;
  add(g, rounded(0.22, 0.07, 0.03, 0.01), glass, 0, lay.roof - 0.18, lay.dash - 0.35);
  bar(g, [0, lay.roof - 0.14, lay.dash - 0.35], [0, lay.roof - 0.08, lay.dash - 0.3], 0.012, trim);
  add(g, rounded(0.08, 0.12, 0.02, 0.005), metal, steerX - 0.12, lay.floor + 0.12, lay.dash - 0.05, -0.3);
  add(g, rounded(0.06, 0.1, 0.02, 0.005), metal, steerX - 0.12, lay.floor + 0.11, lay.dash - 0.16, -0.3);
  add(g, rounded(0.07, 0.14, 0.02, 0.005), metal, steerX + 0.14, lay.floor + 0.12, lay.dash - 0.05, -0.3);
}

function carModel(spec: VehicleSpec, paint: THREE.Material, interior:boolean): THREE.Group {
  const g = new THREE.Group();
  g.add(hull(spec, paint));
  if (spec.style === 'coupe') m4Details(g, spec, paint);
  else if (spec.style === 'pickup') hiluxDetails(g, spec, paint);
  else wranglerDetails(g, spec, paint);
  if (interior && !spec.bike) carInterior(g, spec);
  return g;
}

function limb(g: THREE.Object3D, a: number[], b: number[], ra: number, rb: number, m: THREE.Material, wide = 1) {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), dir = to.clone().sub(from);
  const mesh = add(g, new THREE.CylinderGeometry(rb, ra, dir.length(), 20), m, 0, 0, 0);
  mesh.position.copy(from).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, dir.normalize());
  mesh.scale.x = wide;
  add(g, new THREE.SphereGeometry(ra, 20, 14), m, a[0], a[1], a[2]).scale.x = wide;
  add(g, new THREE.SphereGeometry(rb, 20, 14), m, b[0], b[1], b[2]).scale.x = wide;
}

function shell(g: THREE.Object3D, keys: number[][], m: THREE.Material) {
  const first = keys[0][0], last = keys[keys.length - 1][0];
  g.add(loft(Array.from({ length: 33 }, (_, i) => {
    const at = first + (last - first) * (i / 32);
    const w = sample(keys, at, 1) * 1.25, low = sample(keys, at, 2), high = sample(keys, at, 3), mid = (low + high) / 2;
    return ring([[0, low], [w * 0.7, low + 0.01], [w, mid], [w * 0.75, high - (high - mid) * 0.25], [0, high]], at);
  }), m));
}

// ============================================================
// MOTORCYCLES — GS adventure / Z900 streetfighter / GT650 cruiser
// ============================================================
function bikeModel(spec: VehicleSpec, paint: THREE.Material,controls?:THREE.Group): THREE.Group {
  const g = new THREE.Group();
  const retro = spec.style === 'cruiser', adventure = spec.style === 'adventure', naked = spec.style === 'naked';
  const axle = spec.wheelbase / 2;
  const seatY = adventure ? 0.24 : retro ? 0.14 : 0.2;
  const barY = adventure ? 0.6 : retro ? 0.44 : 0.5;
  const barZ = axle - (retro ? 0.34 : 0.42);
  const bronze = mat(0x8a6a4a, 0.45, 0.8);
  const gold = mat(0xb08d57, 0.5, 0.6);
  const cream = mat(0xe8e0d0, 0.6, 0.1);

  for (const s of [-1, 1]) {
    bar(g, [s * 0.11, AXLE_Y, axle], [s * 0.11, 0.02, axle - 0.18], 0.048, adventure ? metal : dark);
    bar(g, [s * 0.11, 0.02, axle - 0.18], [s * 0.11, 0.46, axle - 0.36], 0.06, dark);
    bar(g, [s * 0.12, AXLE_Y, -axle], [s * 0.1, -0.2, -0.12], 0.068, dark);
    if (naked) {
      bar(g, [s * 0.1, -0.2, -0.12], [s * 0.1, 0.34, axle - 0.34], 0.04, paint);
      bar(g, [s * 0.1, -0.2, -0.12], [s * 0.1, seatY, -0.28], 0.04, paint);
      bar(g, [s * 0.1, seatY, -0.28], [s * 0.1, 0.34, axle - 0.34], 0.036, paint);
    } else {
      bar(g, [s * 0.1, -0.2, -0.12], [s * 0.1, 0.34, axle - 0.34], 0.042, dark);
      bar(g, [s * 0.1, -0.2, -0.12], [s * 0.1, seatY, -0.3], 0.042, dark);
      bar(g, [s * 0.1, seatY, -0.3], [s * 0.1, 0.34, axle - 0.34], 0.038, dark);
    }
    bar(g, [s * 0.14, seatY, -axle + 0.25], [s * 0.14, AXLE_Y, -axle], 0.034, metal);
    if (retro) for (let k = 0; k < 7; k++) {
      const t = 0.15 + k * 0.08;
      add(g, new THREE.TorusGeometry(0.05, 0.012, 6, 16), cream, s * 0.14,
        THREE.MathUtils.lerp(seatY, AXLE_Y, t), THREE.MathUtils.lerp(-axle + 0.25, -axle, t), 1.2);
    }
  }

  if (retro) {
    add(g, rounded(0.26, 0.24, 0.44, 0.1), metal, 0, -0.24, 0.04);
    for (let k = 0; k < 8; k++) add(g, rounded(0.3 - k * 0.006, 0.016, 0.2, 0.008), metal, 0, -0.12 + k * 0.03, 0.14 + k * 0.006, -0.2);
    for (const s of [-1, 1]) add(g, new THREE.CylinderGeometry(0.11, 0.11, 0.04, 24).rotateZ(Math.PI / 2), metal, s * 0.15, -0.25, -0.02);
  } else if (adventure) {
    add(g, rounded(0.24, 0.26, 0.42, 0.1), dark, 0, -0.22, 0.06);
    for (const s of [-1, 1]) {
      add(g, rounded(0.16, 0.18, 0.22, 0.05), dark, s * 0.3, -0.18, 0.06);
      for (let k = 0; k < 4; k++) add(g, rounded(0.02, 0.16, 0.2, 0.008), dark, s * 0.38, -0.14 + k * 0.04, 0.06);
    }
  } else {
    add(g, rounded(0.28, 0.28, 0.48, 0.1), dark, 0, -0.24, 0.08);
    for (let k = 0; k < 6; k++) add(g, rounded(0.3, 0.015, 0.16, 0.007), dark, 0, -0.1 + k * 0.03, 0.24, -0.25);
    for (const s of [-1, 1]) add(g, new THREE.CylinderGeometry(0.12, 0.12, 0.05, 24).rotateZ(Math.PI / 2), dark, s * 0.15, -0.26, 0.0);
  }

  const ride = seatY + 0.04;
  if (retro) {
    shell(g, [[-0.12, 0.1, 0.08, 0.24], [0.1, 0.18, 0.06, 0.38], [0.3, 0.18, 0.12, 0.4], [0.46, 0.09, 0.22, 0.34]], paint);
    shell(g, [[-axle - 0.06, 0.04, 0.16, 0.22], [-axle + 0.1, 0.11, 0.12, 0.3], [-0.42, 0.12, 0.12, 0.2]], paint);
    shell(g, [[-0.46, 0.11, 0.12, ride], [-0.26, 0.13, 0.11, ride], [-0.08, 0.1, 0.1, 0.19]], rubber);
    for (const s of [-1, 1]) {
      add(g, rounded(0.03, 0.16, 0.24, 0.01), paint, s * 0.13, 0.0, -0.26, 0.15);
      add(g, new THREE.SphereGeometry(0.05, 16, 10), metal, s * 0.16, 0.28, 0.16).scale.set(0.3, 1, 1);
    }
  } else if (adventure) {
    shell(g, [[-0.14, 0.12, 0.06, 0.26], [0.1, 0.22, 0.04, 0.42], [0.32, 0.21, 0.08, 0.45], [0.52, 0.1, 0.2, 0.36]], paint);
    shell(g, [[-axle - 0.14, 0.02, 0.32, 0.36], [-axle + 0.06, 0.12, 0.24, 0.36], [-0.52, 0.16, 0.13, 0.25], [-0.36, 0.12, 0.11, 0.2]], paint);
    shell(g, [[-0.56, 0.1, 0.18, ride + 0.04], [-0.3, 0.14, 0.13, ride], [-0.1, 0.1, 0.1, 0.22]], rubber);
    shell(g, [[axle - 0.14, 0.11, 0.17, 0.27], [axle + 0.08, 0.09, 0.17, 0.23], [axle + 0.27, 0.015, 0.14, 0.16]], paint);
    add(g, rounded(0.3, 0.025, 0.28, 0.01), dark, 0, 0.4, -axle - 0.02);
    add(g, rounded(0.08, 0.12, 0.5, 0.03), dark, 0.14, -0.12, -axle + 0.25);
  } else {
    shell(g, [[-0.13, 0.11, 0.06, 0.26], [0.1, 0.2, 0.03, 0.42], [0.3, 0.19, 0.08, 0.44], [0.5, 0.1, 0.2, 0.35]], paint);
    add(g, rounded(0.24, 0.03, 0.5, 0.01), dark, 0, 0.42, 0.16);
    shell(g, [[-axle - 0.12, 0.02, 0.32, 0.36], [-axle + 0.06, 0.12, 0.24, 0.36], [-0.5, 0.15, 0.13, 0.24], [-0.34, 0.11, 0.11, 0.19]], paint);
    shell(g, [[-0.54, 0.09, 0.17, ride + 0.03], [-0.3, 0.13, 0.12, ride], [-0.1, 0.09, 0.1, 0.21]], rubber);
    for (const s of [-1, 1]) add(g, rounded(0.05, 0.16, 0.3, 0.02), paint, s * 0.18, 0.18, 0.36, 0.5);
  }
  add(g, new THREE.CylinderGeometry(0.045, 0.045, 0.02, 20), metal, 0, retro ? 0.4 : 0.44, 0.2);

  const headZ = axle - 0.16;
  if (retro) {
    add(g, new THREE.SphereGeometry(0.12, 24, 16), metal, 0, 0.34, headZ);
    add(g, new THREE.SphereGeometry(0.095, 24, 16), headlamp, 0, 0.34, headZ + 0.07).scale.z = 0.5;
    add(g, new THREE.TorusGeometry(0.1, 0.014, 8, 28), metal, 0, 0.34, headZ + 0.075);
  } else if (adventure) {
    shell(g, [[headZ - 0.16, 0.12, 0.26, 0.5], [headZ, 0.15, 0.25, 0.48], [headZ + 0.12, 0.07, 0.3, 0.4]], paint);
    for (const s of [-1, 1]) add(g, rounded(0.1, 0.06, 0.04, 0.015), headlamp, s * 0.07, 0.4, headZ + 0.1).rotation.z = s * 0.3;
    add(g, rounded(0.34, 0.38, 0.02, 0.01), glass, 0, 0.66, headZ - 0.1, -0.35);
  } else {
    shell(g, [[headZ - 0.12, 0.11, 0.26, 0.46], [headZ, 0.14, 0.25, 0.44], [headZ + 0.1, 0.06, 0.3, 0.38]], dark);
    for (const s of [-1, 1]) add(g, rounded(0.11, 0.07, 0.05, 0.02), headlamp, s * 0.08, 0.36, headZ + 0.08).rotation.z = s * 0.35;
    add(g, rounded(0.22, 0.12, 0.02, 0.01), dark, 0, 0.5, headZ - 0.06, -0.5);
  }

  const handle=controls??g;
  if(controls){
    for(const side of [-1,1]){
      bar(handle,[side*.08,.39,barZ+.06],[side*.08,barY,barZ],.024,metal);
      bar(handle,[side*.235,barY,barZ],[side*.31,barY+.025,barZ+.088],.009,metal);
      bar(handle,[side*.31,barY+.025,barZ+.088],[side*.41,barY+.044,barZ+.073],.008,metal);
      add(handle,rounded(.055,.067,.063,.012),liner,side*.25,barY+.018,barZ);
      add(handle,rounded(.022,.018,.016,.004),side<0?taillamp:amber,side*.25,barY+.026,barZ-.035);
      add(handle,new THREE.SphereGeometry(.054,16,10),steel,side*.4,barY+.24,barZ-.003).scale.set(1.21,.8,.22);
    }
  }
  bar(handle, [-0.36, barY, barZ], [0.36, barY, barZ], 0.02, retro ? metal : dark);
  for (const s of [-1, 1]) {
    bar(handle, [s * 0.28, barY, barZ], [s * 0.4, barY + (retro ? 0.02 : 0.06), barZ + 0.02], 0.032, rubber);
    if (adventure) add(handle, rounded(0.1, 0.06, 0.14, 0.02), dark, s * 0.42, barY + 0.08, barZ + 0.04);
    bar(handle, [s * 0.26, barY, barZ], [s * 0.38, barY + 0.22, barZ + 0.02], 0.01, dark);
    add(handle, new THREE.SphereGeometry(retro ? 0.07 : 0.06, 16, 10), retro ? metal : dark, s * 0.4, barY + 0.24, barZ + 0.02).scale.set(1.2, 0.8, 0.35);
    add(handle, new THREE.SphereGeometry(0.028, 10, 8), headlamp, s * 0.16, 0.28, axle - 0.22);
  }

  const guard = (z: number, from: number, sweep: number, m: THREE.Material) =>
    add(g, new THREE.TorusGeometry(spec.wheelRadius + 0.05, 0.028, 8, 28, sweep).rotateZ(from).rotateY(-Math.PI / 2),
      m, 0, AXLE_Y, z).scale.set(2.6, 1, 1);
  guard(axle, 0.65, 1.5, retro ? metal : naked ? paint : dark);
  guard(-axle, 1.2, retro ? 1.5 : 0.9, retro ? metal : dark);

  const pipe = (points: number[][], r: number, m: THREE.Material = metal) => add(g, new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 32, r, 12), m, 0, 0, 0);
  if (retro) {
    for (const s of [-1, 1]) {
      pipe([[s * 0.09, -0.06, 0.22], [s * 0.16, -0.3, 0.3], [s * 0.2, -0.36, 0.0], [s * 0.22, -0.32, -0.35]], 0.03);
      add(g, new THREE.CylinderGeometry(0.05, 0.065, 0.42, 16).rotateX(Math.PI / 2), metal, s * 0.22, -0.3, -axle - 0.02);
    }
  } else if (naked) {
    pipe([[0.08, -0.1, 0.3], [0.14, -0.34, 0.28], [0.16, -0.42, 0.05], [0.18, -0.38, -0.3]], 0.03, bronze);
    pipe([[-0.08, -0.1, 0.3], [-0.02, -0.4, 0.2], [0.1, -0.44, -0.05], [0.18, -0.4, -0.3]], 0.03, bronze);
    add(g, rounded(0.12, 0.14, 0.5, 0.05), dark, 0.2, -0.36, -axle + 0.05);
  } else {
    pipe([[0.08, -0.12, 0.28], [0.16, -0.34, 0.2], [0.2, -0.3, -0.15], [0.22, -0.22, -0.4]], 0.032);
    add(g, new THREE.CylinderGeometry(0.06, 0.07, 0.5, 16).rotateX(Math.PI / 2), dark, 0.22, -0.2, -axle - 0.05);
  }

  if (adventure) for (const s of [-1, 1]) {
    bar(g, [s * 0.18, 0.22, 0.46], [s * 0.36, 0.0, 0.38], 0.02, gold);
    bar(g, [s * 0.36, 0.0, 0.38], [s * 0.2, -0.28, 0.26], 0.02, gold);
    bar(g, [s * 0.36, 0.0, 0.38], [s * 0.34, 0.02, -0.05], 0.02, gold);
  }

  add(g, rounded(0.13, 0.05, 0.05, 0.015), taillamp, 0, retro ? 0.2 : adventure ? 0.34 : 0.36, -axle - (retro ? 0.08 : 0.12));
  add(g, rounded(0.16, 0.11, 0.015, 0.005), metal, 0, retro ? 0.04 : 0.16, -axle - 0.2, 0.25);
  bar(g, [0, retro ? 0.16 : 0.3, -axle - 0.06], [0, retro ? 0.07 : 0.17, -axle - 0.19], 0.02, dark);

  const jacket = mat(0x2b2f36, 0.8, 0), jeans = mat(0x2d3e57, 0.9, 0);
  const hip = [0, seatY + 0.17, -0.32], chest = [0, seatY + (adventure ? 0.6 : 0.54), adventure ? -0.14 : -0.04];
  limb(g, hip, chest, 0.125, 0.155, jacket, 1.35);
  limb(g, chest, [0, chest[1] + 0.2, chest[2] + 0.04], 0.07, 0.06, dark);
  for (const s of [-1, 1]) {
    const shoulder = [s * 0.19, chest[1] + 0.02, chest[2]];
    const elbow = [s * 0.29, (chest[1] + barY) / 2 - 0.04, (chest[2] + barZ) / 2 - 0.02];
    const hand = [s * 0.33, barY + 0.025, barZ - 0.01];
    limb(g, shoulder, elbow, 0.085, 0.062, jacket);
    limb(controls??g, elbow, hand, 0.062, 0.043, jacket);
    add(controls??g, rounded(0.1, 0.08, 0.11, 0.035), rubber, hand[0], hand[1], hand[2]);
    const knee = [s * 0.22, seatY + 0.07, 0.11], foot = [s * 0.23, -0.33, -0.08];
    limb(g, [s * 0.1, hip[1] - 0.02, hip[2]], knee, 0.11, 0.08, jeans);
    limb(g, knee, foot, 0.078, 0.052, jeans);
    add(g, rounded(0.12, 0.11, 0.25, 0.05), rubber, foot[0], foot[1] - 0.02, foot[2] + 0.06);
  }
  if(controls)return g;
  const head = chest[1] + 0.3, face = chest[2] + 0.07;
  add(g, new THREE.SphereGeometry(0.155, 32, 24), paint, 0, head, face).scale.set(1, 1, 1.12);
  add(g, new THREE.SphereGeometry(0.158, 32, 12, Math.PI * 0.15, Math.PI * 0.7, Math.PI * 0.36, Math.PI * 0.26), glass, 0, head, face).scale.set(1.01, 1, 1.13);
  add(g, rounded(0.17, 0.07, 0.1, 0.03), dark, 0, head - 0.09, face + 0.1);
  return g;
}

// Merges static child meshes that share the same material into one draw call per material.
// Animated sub-trees (like the brake caliper with onBeforeRender) are left untouched.
function mergeByMaterial(root: THREE.Group): THREE.Group {
  root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const rel = new THREE.Matrix4();
  const groups = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const keep: THREE.Object3D[] = [];

  const isStatic = (obj: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur && cur !== root) {
      if (cur.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return false;
      cur = cur.parent;
    }
    return true;
  };

  root.traverse((obj) => {
    if (obj === root) return;
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (!isStatic(mesh)) {
      keep.push(mesh);
      return;
    }
    const mat = mesh.material as THREE.Material;
    if (Array.isArray(mat)) {
      keep.push(mesh);
      return;
    }
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    rel.multiplyMatrices(invRoot, mesh.matrixWorld);
    g.applyMatrix4(rel);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    // Untextured parts (e.g. lofted hull strips) may lack UVs; drop extra attrs so merge succeeds.
    const textured = Boolean((mat as THREE.MeshStandardMaterial).map);
    if (!textured) {
      for (const name of Object.keys(g.attributes)) {
        if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
      }
    }
    if (!groups.has(mat)) groups.set(mat, []);
    groups.get(mat)!.push(g);
  });

  const out = new THREE.Group();
  for (const [mat, parts] of groups) {
    const merged = mergeGeometries(parts, false);
    if (merged) {
      out.add(new THREE.Mesh(merged, mat));
      parts.forEach((p) => p.dispose());
    } else {
      parts.forEach((p) => out.add(new THREE.Mesh(p, mat)));
    }
  }
  for (const obj of keep) {
    const parent = obj.parent;
    if (parent && parent !== root) {
      out.attach(parent);
    } else {
      out.attach(obj);
    }
  }
  return out;
}

function commercial(spec:VehicleSpec,paint:THREE.Material){
  const g=new THREE.Group(),bus=spec.style==='bus',l=spec.halfSize.z,w=spec.halfSize.x;
  const ivory=mat(0xffefd0),ochre=mat(0xf6aa26),cargo=mat(0xae4427),window=mat(0x183140),canvas=mat(0x224563);
  const box=(m:THREE.Material,x:number,y:number,z:number,b:number,h:number,d:number,r=0)=>{
    add(g,r?rounded(b,h,d,r):new THREE.BoxGeometry(b,h,d),m,x,y,z);
  };
  const sign=(text:string,y:number,z:number,width:number,color:string)=>{
    const panel=textDecal(text,width,.26,color);
    panel.position.set(0,y,z);if(z<0)panel.rotation.y=Math.PI;g.add(panel);
  };
  box(dark,0,-.16,0,1.7,.48,2*l-.12);
  box(paint,0,.43,0,2*w,.66,2*l,.06);
  const depth=bus?2*l:2.27,cz=l-depth/2;
  box(bus?ivory:paint,0,1.51,cz,2*w,1.61,depth,.075);
  box(bus?paint:ivory,0,2.34,cz,2*w+.03,.14,depth+.04,.055);
  box(window,0,1.51,l,2.25,1.08,.05,.02);
  box(dark,0,2.18,l+.025,2.12,.29,.05);
  sign(bus?'MANALI EXPRESS':'ALL INDIA PERMIT',2.18,l+.06,1.94,'#ffe594');
  box(metal,0,-.19,l,2.46,.24,.18,.04);
  for(let k=0;k<6;k++)box(k%2?dark:steel,0,.19+k*.076,l+.032,1.36,.073,.07);
  box(ivory,0,1.5,l+.04,.04,1.1,.04);
  for(const side of [-1,1]){
    box(dark,side*1.34,1.79,l-.22,.38,.05,.06);
    box(dark,side*1.48,1.58,l-.22,.16,.46,.15,.05);
    box(headlamp,side*.96,.3,l+.04,.36,.19,.085,.03);
    box(amber,side*.96,.49,l+.04,.36,.075,.085);
    box(taillamp,side*1.04,.31,-l-.045,.24,.27,.1);
    box(ochre,side*w,.74,0,.03,.09,2*l);
    for(const end of [-1,1]){
      const z=end*spec.wheelbase/2;
      box(dark,side*1.1,.115,z,.35,.09,1.32);
      box(rubber,side*1.06,-.43,z-.65,.35,.86,.055);
    }
    const count=bus?10:2;
    for(let i=0;i<count;i++){
      const z=l-(i+.5)*depth/count;
      box(window,side*w,1.53,z,.04,1.04,depth/count-.073);
      box(steel,side*(w+.025),1.68,z,.025,.034,depth/count-.07);
      if(bus)box(ivory,side*w,.39,z,.024,.036,depth/count-.05);
    }
    if(bus){
      for(const z of [l-1.76,-l+1.76]){
        box(dark,side*w,.35,z,.037,1.05,.73);
        box(steel,side*(w+.024),.35,z,.03,1,.04);
      }
    }else{
      for(let i=0;i<9;i++)box(ochre,side*w,1.45,-l+.12+i*.69,.065,1.44,.073);
    }
  }
  if(bus){
    box(window,0,1.52,-l,2.23,1.04,.06,.025);
    box(paint,0,.79,-l,2.38,.32,.04);
    sign('HILL SERVICE',.79,-l-.025,1.84,'#fff6cf');
    for(let i=0;i<4;i++)box(steel,0,2.44,-3+i*2,1.15,.105,.75,.04);
  }else{
    box(cargo,0,1.44,-1.19,2.46,1.53,2*l-2.38);
    box(canvas,0,2.37,-1.19,2.47,.47,2*l-2.38,.14);
    for(let i=0;i<5;i++)box(ochre,0,.85+i*.31,-l,2.43,.048,.05);
    box(paint,0,1.48,-l-.05,2.35,.4,.065);
    sign('HORN PLEASE',1.48,-l-.09,2.06,'#fff4b9');
    for(const side of [-1,1])box(ivory,side*.99,1.48,-l-.055,.062,1.35,.06);
  }
  box(steel,0,-.22,-l,2.44,.2,.16);
  sign(bus?'HP 66 2184':'HP 03 7421',-.2,-l-.086,.65,'#151823');
  return mergeByMaterial(g);
}

export function createModel(spec: VehicleSpec,interior=true): THREE.Group {
  const paint = new THREE.MeshPhysicalMaterial({ color: spec.color, roughness: 0.29, metalness: 0.42, clearcoat: 0.88, clearcoatRoughness: 0.15 });
  if(spec.heavy)return commercial(spec,paint);
  const model=mergeByMaterial(spec.bike ? bikeModel(spec, paint) : carModel(spec, paint, interior));
  if(interior)model.traverse(o=>{if(o instanceof THREE.Mesh&&o.material===glass)o.material=driverGlass});
  return model;
}

export function createWheel(radius: number, bike: boolean,remote=false): THREE.Group {
  if(bike)return detailedWheel(radius,bike);
  const simple=new THREE.Group();
  const profile=[[.64,-.13],[.9,-.15],[1,-.09],[1,.09],[.9,.15],[.64,.13]];
  add(simple,new THREE.LatheGeometry(profile.map(([r,w])=>new THREE.Vector2(radius*r,w)),24).rotateZ(Math.PI/2),rubber,0,0,0);
  add(simple,new THREE.CylinderGeometry(radius*.66,radius*.66,.22,24).rotateZ(Math.PI/2),dark,0,0,0);
  for(const side of [-1,1]){
    add(simple,new THREE.TorusGeometry(radius*.63,.021,4,24).rotateY(Math.PI/2),metal,side*.132,0,0);
    for(let i=0;i<5;i++)add(simple,new THREE.BoxGeometry(.034,.043,radius*1.22),metal,side*.13,0,0).rotation.x=i*Math.PI/5;
  }
  const low=mergeByMaterial(simple);
  if(remote)return low;
  const group=new THREE.Group(),lod=new THREE.LOD();
  lod.layers.enableAll();
  lod.addLevel(detailedWheel(radius,false),0);
  lod.addLevel(low,3.6,.1);
  group.add(lod);
  return group;
}

function detailedWheel(radius: number, bike: boolean): THREE.Group {
  const g = new THREE.Group();
  if (!bike) {
    const profile = [[0.66, -0.13], [0.84, -0.16], [0.95, -0.14], [1, -0.09], [1, 0.09], [0.95, 0.14], [0.84, 0.16], [0.66, 0.13]];
    add(g, new THREE.LatheGeometry(profile.map(([r, w]) => new THREE.Vector2(r * radius, w)), 48).rotateZ(Math.PI / 2), rubber, 0, 0, 0);
    for (const w of [-0.05, 0, 0.05]) add(g, new THREE.TorusGeometry(radius, 0.007, 6, 48).rotateY(Math.PI / 2), dark, w, 0, 0);
    add(g, new THREE.CylinderGeometry(radius * 0.66, radius * 0.66, 0.2, 40, 1, true).rotateZ(Math.PI / 2), dark, 0, 0, 0);
    add(g, new THREE.CylinderGeometry(radius * 0.5, radius * 0.5, 0.04, 40).rotateZ(Math.PI / 2), metal, 0, 0, 0);
    for (const s of [-1, 1]) {
      add(g, new THREE.TorusGeometry(radius * 0.64, 0.022, 10, 48).rotateY(Math.PI / 2), metal, s * 0.135, 0, 0);
      add(g, new THREE.SphereGeometry(radius * 0.14, 20, 12), metal, s * 0.13, 0, 0).scale.x = 0.5;
      for (let k = 0; k < 10; k++) {
        const a = (Math.floor(k / 2) / 5) * Math.PI * 2, end = a + (k % 2 ? 0.17 : -0.17), r = radius * 0.62;
        bar(g, [s * 0.13, Math.cos(a) * radius * 0.1, Math.sin(a) * radius * 0.1], [s * 0.135, Math.cos(end) * r, Math.sin(end) * r], 0.022, metal);
      }
    }
    const spinCancel = new THREE.Group();
    g.add(spinCancel);
    const caliper = add(spinCancel, rounded(0.1, 0.16, 0.2, 0.03), caliperRed, 0, 0.04, -radius * 0.5);
    let merged: THREE.Group;
    caliper.onBeforeRender = () => { spinCancel.rotation.x = -(merged.parent?.parent?.rotation.x??0); };
    merged = mergeByMaterial(g);
    return merged;
  }
  const tube = radius * (bike ? 0.22 : 0.3), width = bike ? 0.17 : 0.3;
  const tyre = add(g, new THREE.TorusGeometry(radius - tube, tube, 14, 36).rotateY(Math.PI / 2), rubber, 0, 0, 0);
  tyre.scale.x = width / (tube * 2);
  const rim = radius - tube * 2;
  add(g, new THREE.TorusGeometry(rim, 0.022, 8, 36).rotateY(Math.PI / 2), metal, 0, 0, 0);
  if (!bike) add(g, new THREE.CylinderGeometry(rim, rim, width * 0.5, 28).rotateZ(Math.PI / 2), dark, 0, 0, 0);
  add(g, new THREE.CylinderGeometry(radius * 0.14, radius * 0.14, bike ? 0.16 : width + 0.02, 16).rotateZ(Math.PI / 2), metal, 0, 0, 0);
  if (bike) add(g, new THREE.TorusGeometry(rim * 0.55, 0.025, 4, 32).rotateY(Math.PI / 2), metal, 0.07, 0, 0);
  const spokes = 10;
  for (let k = 0; k < spokes; k++) {
    const a = bike ? (k / spokes) * Math.PI * 2 : (Math.floor(k / 2) / 5) * Math.PI * 2 + (k % 2 ? 0.16 : -0.16);
    for (const s of bike ? [0] : [-1, 1]) {
      bar(g, [s * width * 0.45, 0, 0], [s * width * 0.45, Math.cos(a) * rim, Math.sin(a) * rim], bike ? 0.012 : 0.025, metal);
    }
  }
  return mergeByMaterial(g);
}
const driverGlass=glass.clone();
export function cockpitGlass(active:boolean){driverGlass.opacity=active ? .075 : .76}


// First-person models share the exterior profiles, seats and running gear.
// Omit the helmet and the closed hull through the passenger compartment.
export function driverModel(spec:VehicleSpec){
  const paint=mat(spec.color,.32,.22),g=new THREE.Group(),moving=new THREE.Group();
  const style=spec.style;
  const instrument=new THREE.Group();
  if(spec.bike){
    const bike=bikeModel(spec,paint,moving);
    const z=spec.wheelbase/2-(style==='cruiser'?.34:.42);
    const height=style==='adventure'?.6:style==='cruiser'?.44:.5;
    const pivot=new THREE.Group();pivot.position.set(0,height,z);
    const bars=mergeByMaterial(moving);bars.position.copy(pivot.position).negate();pivot.add(bars);
    const retro=style==='cruiser';
    instrument.position.set(0,height+.102,z+.136);
    instrument.rotation.set(-.63,Math.PI,0,'YXZ');
    instrument.scale.setScalar(style==='adventure'?1:.8);
    bar(bike,[0,.36,z+.04],[0,height+.08,z+.16],.046,dark);
    if(retro){
      add(instrument,new THREE.CylinderGeometry(.112,.109,.084,40).rotateX(Math.PI/2),metal,0,0,-.043);
      add(instrument,new THREE.CircleGeometry(.101,40),dark,0,0,.002);
    }else add(instrument,rounded(.256,.12,.067,.024),liner,0,0,-.034);
    const root=mergeByMaterial(bike);
    root.traverse(o=>{if(o instanceof THREE.Mesh&&o.material===glass)o.material=new THREE.MeshPhongMaterial({transparent:true,opacity:.14,color:0x95bfdb,depthWrite:false})});
    root.add(instrument,pivot);
    return {root,instrument,control:pivot};
  }
  const heavy=!!spec.heavy,coupe=style==='coupe',taxi=style==='offroad';
  const w=spec.halfSize.x,front=heavy?spec.halfSize.z:coupe?.92:taxi?.84:1.42;
  const top=heavy?2.15:CAB[style].roof;
  const belt=heavy?.94:coupe?.2:taxi?.4:.36;
  const rake=heavy?.11:coupe?.58:taxi?.28:.42;
  const header=front-rake;
  const x=heavy?(style==='bus'?-.68:-.65):-.42;
  const y=heavy?(style==='bus'?.98:1.08):.26+CAB[style].dashY;
  const z=heavy?front- .22:CAB[style].dash;
  const wood=mat(style==='bus'?0x446e59:style==='truck'?0x804329:coupe?0x354250:0x343539);
  if(!heavy){
    g.add(hull(spec,paint,front/spec.halfSize.z));
    carInterior(g,spec,moving);
  }else{
    const wheel=new THREE.Group();moving.add(wheel);
    wheel.position.set(x,y,z-.29);wheel.rotation.x=-.65;
    add(wheel,new THREE.TorusGeometry(.216,.022,10,48),rubber,0,0,0);
    add(wheel,rounded(.43,.058,.05,.016),dark,0,0,0);
    add(wheel,rounded(.16,.106,.075,.024),liner,0,0,-.02);
    bar(g,[x,y-.32,z],[x,y,z-.29],.045,dark);
    for(let j=0;j<6;j++)add(g,rounded(.042,.082,.032,.006),j===2?amber:steel,x+.34+j*.06,y,z-.209);
    if(style==='bus')bar(g,[0,belt,front],[0,top,header],.024,dark);
  }
  const wheel=moving.children[0];
  const ledge=front-z+.04;
  add(g,rounded(w*2,.65,.55,.055),wood,0,y-.3,z+.09);
  add(g,rounded(w*2,.09,ledge,.018),liner,0,belt-.036,z+ledge/2);
  if(!heavy)for(const side of [-1,1]){
    const wiperX=side*w*.42;
    bar(g,[wiperX-.27,belt+.03,front],[wiperX+.25,belt+.054,front-.02],.012,dark);
  }
  add(g,rounded(w*2,.076,.57,.028),liner,0,y+.062,z+.09);
  add(g,rounded(w*2,.016,.02,.005),coupe?paint:metal,0,y-.09,z-.19);
  add(g,rounded(2*w,1.1,.19,.04),dark,0,y-.59,z+.2);
  add(g,rounded(2*w,.07,header+2,.025),liner,0,top+.024,(header-2)/2);
  add(g,rounded(2*w,.1,front+2,.02),dark,0,-.49,(front-2)/2);
  for(const side of [-1,1]){
    const sx=side*(w-.045);
    bar(g,[sx,belt-.065,front],[sx,top,header],heavy?.06:.042,liner);
    add(g,rounded(.13,belt+.55,front+2,.035),wood,sx,(belt-.55)/2,(front-2)/2);
    add(g,rounded(.145,.06,front+2,.018),dark,sx,belt,(front-2)/2);
    add(g,rounded(.09,.046,.31,.014),metal,sx*.894,belt-.132,z-.63);
    add(g,rounded(.14,.1,header+2,.025),liner,sx,top,(header-2)/2);
    bar(g,[sx,belt,front-.1],[side*(w+.14),belt+.12,front-.12],.022,dark);
    add(g,rounded(.215,heavy?.43:.14,.105,.037),paint,side*(w+.17),belt+.16,front-.105);
    add(g,rounded(.19,heavy?.39:.116,.02,.009),steel,side*(w+.17),belt+.16,front-.163);
    if(!heavy){
      bar(g,[sx,belt,header-1],[sx,top,header-1],.048,liner);
      add(g,rounded(.068,.014,spec.halfSize.z-front,.005),paint,side*.49,belt+.032,(front+spec.halfSize.z)/2);
    }
    for(let j=0;j<4;j++)add(g,rounded(.16,.009,.028,.003),dark,side*(w-.16),y+.023-j*.022,z-.193);
  }
  instrument.position.set(x,y+.093,z-.2);
  instrument.rotation.set(-.22,Math.PI,0,'YXZ');
  instrument.scale.setScalar(heavy?1.26:coupe?.88:1);
  add(instrument,rounded(.42,.138,.094,.035),dark,0,0,-.047);
  const root=mergeByMaterial(g);root.add(moving,instrument);
  return {root,instrument,control:wheel};
}
