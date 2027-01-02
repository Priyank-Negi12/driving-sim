import * as THREE from 'three';
import { child, repeat, scope, split, walls, type Scope } from './grammar';

// Monuments as shape grammars. Each colour gets its texture from surfaces.ts.
const mat = (color: number, roughness = 0.9) => new THREE.MeshStandardMaterial({ color, roughness, flatShading: true });
const STONE = mat(0xc9a879), TRIM = mat(0xd8bd91), CARVED = mat(0xb8965f), PINK = mat(0xb5705a);
const MUD = mat(0xb99a70), WHITE = mat(0xeee8da), RED = mat(0x7a2b22), WOOD = mat(0x65432c);
const DARK = mat(0x2d2420), GOLD = mat(0xd9a520, 0.35), FLAME = mat(0xff8c1a);
const unit = new THREE.BoxGeometry(1, 1, 1);

// Terminals: the only places where the grammar draws something.
function kit(g: THREE.Group) {
  const solid = (m: THREE.Material, s: Scope, grow = 0) => {
    const mesh = new THREE.Mesh(unit, m);
    mesh.position.copy(s.center);
    mesh.rotation.y = s.yaw;
    mesh.scale.set(s.size.x + grow * 2, s.size.y, s.size.z + grow * 2);
    g.add(mesh);
  };
  const box = (m: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) =>
    solid(m, child(scope(0, 0, 0, 0), x, y + h / 2, z, w, h, d)); // y is the bottom
  const on = (wall: Scope, m: THREE.Material, x: number, y: number, w: number, h: number, out: number) =>
    solid(m, child(wall, x, y, out / 2, w, h, out));
  const shape = (geometry: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, m);
    mesh.position.set(x, y, z);
    g.add(mesh);
    return mesh;
  };
  // A profile [radius, height] spun around the upright axis: domes, urns, spires.
  const turned = (m: THREE.Material, y: number, profile: number[][], x = 0, z = 0) =>
    shape(new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 28), m, x, y, z);
  // Stacked mouldings, each given as [height, how far it sticks out, material].
  const mouldings = (s: Scope, list: [number, number, THREE.Material][]) =>
    split(s, 'y', list.map(([h, grow, m]) => [h, (band: Scope) => solid(m, band, grow)]));
  // Steps climbing toward -z.
  const stairs = (m: THREE.Material, x: number, y: number, z: number, w: number, rise: number, run: number) => {
    const n = Math.ceil(rise / 0.4);
    for (let i = 0; i < n; i++) box(m, x, y, z - (i + 0.5) * (run / n), w, ((i + 1) * rise) / n, run / n);
  };
  return { g, solid, box, on, shape, turned, mouldings, stairs };
}

export function indiaGate(): THREE.Group {
  const k = kit(new THREE.Group());
  k.mouldings(scope(34, 7, 18, -2.5), [[5.6, 0, STONE], [0.5, 0.5, TRIM], [0.9, -0.8, STONE]]);
  k.stairs(TRIM, 0, -6, 13, 14, 7, 4);

  // PIER: base mouldings, a shaft with carved panels on each wall, then a capital.
  const pier = (x: number) => split(child(scope(0, 0, 0, 0), x, 10.5, 0, 8, 19, 9), 'y', [
    [1.8, (s) => k.mouldings(s, [[0.6, 0.7, TRIM], [0.8, 0.45, STONE], [0.4, 0.6, TRIM]])],
    ['*', (s) => {
      k.solid(STONE, s);
      walls(s, (wall) => split(wall, 'y', [
        [6.5, (niche) => { // recessed doorway with a frame
          k.on(niche, TRIM, 0, 0, 3.8, 6, 0.18);
          k.on(niche, DARK, 0, -0.3, 2.6, 5, 0.22);
          k.on(niche, TRIM, 0, 3.1, 4.6, 0.45, 0.6);
        }],
        ['*', (upper) => repeat(upper, 'x', 3.4, (panel) => {
          k.on(panel, CARVED, 0, 0, panel.size.x - 0.9, panel.size.y - 2, 0.15);
        })],
      ]));
    }],
    [1.2, (s) => k.mouldings(s, [[0.4, 0.3, TRIM], [0.4, 0.1, CARVED], [0.4, 0.55, TRIM]])],
  ]);
  pier(-8);
  pier(8);

  // ARCH: one slab with a half circle cut out, ringed by wedge stones on both faces.
  const wall = new THREE.Shape();
  wall.moveTo(-4.2, 0).lineTo(-4.2, 7).lineTo(4.2, 7).lineTo(4.2, 0).absarc(0, 0, 4, 0, Math.PI, false);
  k.shape(new THREE.ExtrudeGeometry(wall, { depth: 8.4, bevelEnabled: false, curveSegments: 36 }), STONE, 0, 13, -4.2);
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * Math.PI;
    for (const z of [-4.4, 4.4]) {
      const stone = k.shape(unit, i % 2 ? TRIM : CARVED, Math.cos(a) * 4.45, 13 + Math.sin(a) * 4.45, z);
      stone.scale.set(1, i === 8 ? 1.5 : 0.8, 0.5);
      stone.rotation.z = a - Math.PI / 2;
    }
  }

  // ENTABLATURE: frieze, dentils, cornice, attic with panels, crowning bowl.
  split(scope(24, 13, 9, 26.5), 'y', [
    [2.2, (s) => { k.solid(STONE, s); walls(s, (w) => repeat(w, 'x', 1.6, (t) => k.on(t, CARVED, 0, 0, 1, 1.3, 0.16))); }],
    [0.6, (s) => { k.solid(TRIM, s, 0.2); walls(s, (w) => repeat(w, 'x', 0.9, (t) => k.on(t, TRIM, 0, -0.45, 0.4, 0.45, 0.55))); }],
    [0.9, (s) => k.mouldings(s, [[0.4, 0.9, TRIM], [0.5, 1.3, STONE]])],
    ['*', (s) => split(s, 'x', [[2.4, () => {}], ['*', (attic) => {
      const face = child(attic, 0, 0, 0, attic.size.x - 0.8, attic.size.y, attic.size.z - 0.8);
      k.solid(STONE, face);
      walls(face, (w) => repeat(w, 'x', 3, (p) => {
        k.on(p, CARVED, 0, 0, p.size.x - 0.7, p.size.y - 1.6, 0.14);
        k.on(p, TRIM, 0, 0, p.size.x - 1.4, p.size.y - 2.4, 0.22);
      }));
    }], [2.4, () => {}]])],
    [0.8, (s) => k.mouldings(s, [[0.4, -2.8, TRIM], [0.4, -2.4, STONE]])],
  ]);
  k.turned(TRIM, 32.9, [[0, 0], [4.5, 0.1], [4, 0.9], [2.4, 1.5], [0, 1.8]]);
  return k.g;
}

export function lehPalace(): THREE.Group {
  const k = kit(new THREE.Group());
  k.turned(MUD, -20, [[36, 0], [31, 12], [27, 24], [25, 30], [0, 30]]).scale.z = 0.7;

  // WINDOW: tapered black surround, wooden frame and lintel. Some become oriels.
  const window = (bay: Scope, level: number, n: number) => {
    const w = Math.min(1.5, bay.size.x * 0.5);
    if (level > 1 && n % 3 === 1) { // projecting wooden bay
      k.on(bay, WOOD, 0, -0.1, w + 1, 2.8, 1);
      k.on(bay, DARK, 0, 0.1, w + 0.4, 1.7, 1.08);
      for (const x of [-0.5, 0.5]) k.on(bay, WOOD, x, 0.1, 0.14, 1.7, 1.14);
      k.on(bay, RED, 0, 1.5, w + 1.4, 0.25, 1.35);
      return;
    }
    k.on(bay, DARK, 0, -0.1, w + 0.3, 2.1, 0.1);
    k.on(bay, DARK, 0, -1.1, w + 0.7, 0.3, 0.14);
    k.on(bay, WOOD, 0, 0, 0.12, 1.8, 0.16);
    k.on(bay, WOOD, 0, 1.15, w + 0.8, 0.28, 0.5);
  };

  // WING: a stack of floors, each a little narrower (the walls lean inward).
  const wing = (x: number, width: number, depth: number, floors: number, base: number) => {
    for (let level = 0; level < floors; level++) {
      const s = child(scope(0, 0, 0, 0), x, base + level * 3.6 + 1.8, 0, width - level * 0.8, 3.6, depth - level * 0.8);
      split(s, 'y', [
        ['*', (storey) => {
          k.solid(MUD, storey);
          walls(storey, (w) => repeat(w, 'x', 2.8, (bay, i) => window(bay, level, i)));
        }],
        [0.35, (band) => { k.solid(WOOD, band, 0.2); walls(band, (w) => repeat(w, 'x', 0.8, (t) => k.on(t, DARK, 0, 0, 0.25, 0.2, 0.4))); }],
      ]);
    }
    const roof = child(scope(0, 0, 0, 0), x, base + floors * 3.6 + 0.5, 0, width - floors * 0.8, 1, depth - floors * 0.8);
    walls(roof, (w) => k.on(w, RED, 0, 0, w.size.x, 1, 0.5));
  };
  wing(-13, 12, 13, 5, 10);
  wing(0, 17, 16, 8, 10);
  wing(13.5, 11, 12, 4, 10);
  walls(child(scope(0, 0, 0, 0), 0, 8, 0, 40, 4, 18), (w) => {
    k.on(w, MUD, 0, 0, w.size.x, 4, 0.01);
    repeat(w, 'x', 5, (b) => k.on(b, MUD, 0, -1, 1.4, 6, 1.6)); // buttresses
  });
  return k.g;
}

export function shantiStupa(): THREE.Group {
  const k = kit(new THREE.Group());
  const ring = (n: number, r: number, place: (x: number, z: number, a: number) => void) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      place(Math.sin(a) * r, Math.cos(a) * r, a);
    }
  };
  // TERRACE: a drum with mouldings and a railing of posts.
  const terrace = (y: number, h: number, r: number) => {
    k.turned(WHITE, y, [[r + 0.6, 0], [r + 0.6, 0.5], [r, 0.8], [r, h - 0.6], [r + 0.5, h - 0.3], [r + 0.5, h], [0, h]]);
    ring(Math.round(r * 3.5), r + 0.2, (x, z) => k.box(RED, x, y + h, z, 0.25, 1.1, 0.25));
    k.turned(TRIM, y + h + 1.1, [[r + 0.05, 0], [r + 0.4, 0], [r + 0.4, 0.2], [r + 0.05, 0.2]]);
  };
  terrace(-12, 13, 16);
  terrace(1, 4.5, 11.5);
  ring(16, 11.55, (x, z, a) => { // gilded medallions round the drum
    const disc = k.shape(new THREE.TorusGeometry(0.75, 0.22, 8, 20), GOLD, x, 3.2, z);
    disc.rotation.y = a;
  });
  k.turned(WHITE, 5.5, [[8, 0], [8, 0.8], [7, 1.2], [7.4, 4], [6.6, 6.6], [4.6, 8.6], [2, 9.6], [0, 9.8]]);
  k.box(GOLD, 0, 6.8, 7, 3.4, 4.6, 1.2); // shrine facing the road
  k.box(DARK, 0, 7.2, 7.65, 2.2, 3.2, 0.1);
  k.turned(GOLD, 7.4, [[0, 0], [0.8, 0], [0.9, 0.5], [0.5, 1.3], [0, 2.4]], 0, 7.9); // seated figure
  k.box(WHITE, 0, 15, 0, 4.2, 2.4, 4.2);
  k.box(RED, 0, 17.4, 0, 4.8, 0.4, 4.8);
  for (let i = 0; i < 11; i++) k.turned(GOLD, 17.8 + i * 0.65, [[0, 0], [1.9 - i * 0.13, 0.05], [1.7 - i * 0.13, 0.4], [0, 0.5]]);
  k.turned(GOLD, 25, [[0, 0], [1.6, 0], [1.5, 0.3], [0.3, 0.8], [0.6, 1.6], [0, 2.8]]);
  k.stairs(TRIM, 0, -12, 24, 6, 13, 7);
  return k.g;
}

export function warMemorial(): THREE.Group {
  const k = kit(new THREE.Group());
  k.mouldings(scope(36, 6.5, 24, -2.75), [[5.6, 0, STONE], [0.5, 0.4, TRIM], [0.4, -0.5, STONE]]);
  k.stairs(TRIM, 0, -6, 16, 12, 6.5, 4);
  // WALL: base, a row of framed plaques, coping.
  split(child(scope(0, 0, 0, 0), 0, 5, -7, 26, 9, 1.6), 'y', [
    [1.4, (s) => k.solid(TRIM, s, 0.3)],
    ['*', (s) => {
      k.solid(PINK, s);
      walls(s, (w, side) => {
        if (side === 'front') repeat(w, 'x', 4, (p) => {
          k.on(p, TRIM, 0, 0, p.size.x - 0.6, p.size.y - 1, 0.15);
          k.on(p, DARK, 0, 0, p.size.x - 1.2, p.size.y - 1.8, 0.22);
          for (let row = -3; row <= 3; row++) k.on(p, CARVED, 0, row * 0.55, p.size.x - 1.8, 0.14, 0.26);
        });
      });
    }],
    [0.9, (s) => k.mouldings(s, [[0.4, 0.3, TRIM], [0.5, 0.6, STONE]])],
  ]);
  for (const x of [-14.5, 14.5]) {
    k.mouldings(child(scope(0, 0, 0, 0), x, 7, -7, 2, 13, 2), [[1, 0.4, TRIM], [10.5, 0, WHITE], [0.5, 0.3, TRIM], [1, 0.5, STONE]]);
    k.turned(GOLD, 13.5, [[0, 0], [0.8, 0], [0.5, 0.6], [0, 1.6]], x, -7);
  }
  for (let row = 0; row < 3; row++) // memorial stones
    for (let x = -13; x <= 13; x += 2.6) if (Math.abs(x) > 3) k.box(WHITE, x, 0.5, 1 + row * 3, 0.9, 1.1, 0.3);
  k.turned(DARK, 0.5, [[0, 0], [2.2, 0], [1.6, 0.6], [1, 1.4], [0, 1.4]], 0, 1);
  k.turned(FLAME, 1.9, [[0, 0], [0.6, 0.5], [0.3, 1.4], [0, 2.4]], 0, 1);
  k.turned(WHITE, 0.5, [[0.35, 0], [0.18, 24], [0, 24]], 0, 9);
  [0xff9933, 0xffffff, 0x138808].forEach((c, i) => k.box(mat(c), 3.8, 23 - i * 1.5, 9, 7.2, 1.5, 0.12));
  return k.g;
}
