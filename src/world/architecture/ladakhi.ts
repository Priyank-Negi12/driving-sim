import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { child, repeat, scope, split, walls, type Scope } from './grammar';

// Colours match surfaces.ts, so bake.ts gives each one its texture.
const mat = (color: number, roughness = 0.9) =>
  new THREE.MeshStandardMaterial({ color, roughness, flatShading: true });
const WHITE = mat(0xeee8da), MAROON = mat(0x7a2b22), DARK = mat(0x2d2420);
const WOOD = mat(0x65432c), TIMBER = mat(0x493020), STONE = mat(0x777064);
const ROOF = mat(0x8b3c2e), GLASS = mat(0x526b72, 0.25), SIGN = mat(0xe3c17c);
const FLAG = [0x2b6fd6, 0xd63a2f, 0xf2c230, 0x2f9e4f].map((c) => mat(c));
const unitBox = new THREE.BoxGeometry(1, 1, 1);

export interface HouseStyle {
  seed: number;
  balcony?: boolean; // wooden bay window upstairs
  chimney?: boolean;
  shop?: boolean;
  temple?: boolean; // gilded frieze and rooftop banners
}

// The grammar for one Ladakhi house. Read it from the bottom: house -> floors -> walls -> bays.
export function ladakhiHouse(width: number, height: number, depth: number, floors: number, style: HouseStyle): THREE.Group {
  const group = new THREE.Group();
  let seed = (Math.floor(Math.abs(style.seed)) % 2147483646) + 1;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const bayWidth = 2.1 + random() * 0.8; // one rhythm per house

  // TERMINAL: fill a scope with a box. "grow" makes it stick out on each side.
  const solid = (material: THREE.Material, s: Scope, grow = 0) => {
    const mesh = new THREE.Mesh(unitBox, material);
    mesh.position.copy(s.center);
    mesh.rotation.y = s.yaw;
    mesh.scale.set(s.size.x + grow * 2, s.size.y, s.size.z + grow * 2);
    group.add(mesh);
  };
  // A box on a wall: x, y from the wall scope's middle, z = how far it sticks out.
  const onWall = (s: Scope, m: THREE.Material, x: number, y: number, w: number, h: number, out: number) =>
    solid(m, child(s, x, y, out / 2, w, h, out));
  const nothing = () => {};

  const windowRule = (s: Scope) => {
    const w = Math.min(1.1, s.size.x * 0.55), h = s.size.y;
    onWall(s, DARK, 0, -h * 0.05, w + 0.36, h + 0.1, 0.05); // black surround,
    onWall(s, DARK, 0, -h / 2, w + 0.55, 0.18, 0.07);       // flared at the foot
    onWall(s, GLASS, 0, 0, w, h - 0.15, 0.09);
    onWall(s, TIMBER, 0, 0, 0.08, h - 0.15, 0.12);
    onWall(s, TIMBER, 0, 0.05, w, 0.08, 0.12);
    onWall(s, WOOD, 0, h / 2 + 0.06, w + 0.5, 0.16, 0.28);  // wooden lintel
  };
  const doorRule = (s: Scope) => {
    const h = s.size.y;
    onWall(s, DARK, 0, 0, 1.6, h, 0.06);
    onWall(s, WOOD, 0, -0.05, 1.15, h - 0.1, 0.12);
    onWall(s, TIMBER, 0, h / 2, 1.9, 0.22, 0.35);
    onWall(s, SIGN, 0.35, 0, 0.1, 0.1, 0.18);
  };

  // Each bay is cut vertically into: wall below, opening, wall above.
  const windowBay = (s: Scope) => split(s, 'y', [[0.9, nothing], ['*', windowRule], [0.55, nothing]]);
  const doorBay = (s: Scope) => split(s, 'y', [['*', doorRule], [0.35, nothing]]);

  const facade = (wall: Scope, level: number, front: boolean) =>
    repeat(wall, 'x', bayWidth, (bay, i, n) => {
      if (level === 0 && front && i === Math.floor(n / 2)) doorBay(bay);
      else if (level > 0 || random() > 0.35) windowBay(bay); // fewer windows downstairs
    });

  const balconyRule = (wall: Scope) => {
    const w = wall.size.x * 0.5, h = wall.size.y * 0.75;
    onWall(wall, WOOD, 0, 0, w, h, 0.7);
    onWall(wall, TIMBER, 0, h / 2 + 0.1, w + 0.4, 0.2, 1);
    onWall(wall, TIMBER, 0, -h / 2, w + 0.2, 0.18, 0.85);
    repeat(child(wall, 0, 0.05, 0.7, w - 0.2, h * 0.55, 0.01), 'x', 0.8,
      (pane) => onWall(pane, GLASS, 0, 0, pane.size.x - 0.18, pane.size.y, 0.06));
  };

  const floor = (s: Scope, level: number) =>
    split(s, 'y', [
      ['*', (storey) => {
        solid(WHITE, storey);
        walls(storey, (wall, side) => {
          if (side === 'front' && level > 0 && style.balcony) balconyRule(wall);
          else facade(wall, level, side === 'front');
        });
      }],
      [0.18, (band) => solid(TIMBER, band, 0.12)],
    ]);

  const parapet = (s: Scope) =>
    walls(s, (wall) => split(wall, 'y', [
      [0.45, (brush) => solid(MAROON, child(brush, 0, 0, 0, brush.size.x + 0.3, brush.size.y, 0.3))],
      [0.12, (cap) => solid(WHITE, child(cap, 0, 0, 0, cap.size.x + 0.45, cap.size.y, 0.45))],
    ]));

  const flagPole = (roof: Scope, x: number, z: number) => {
    solid(TIMBER, child(roof, x, 1.2, z, 0.09, 2.4, 0.09));
    FLAG.forEach((m, i) => solid(m, child(roof, x + 0.22, 2.3 - i * 0.28, z, 0.36, 0.25, 0.03)));
  };

  const roof = (s: Scope) => {
    split(s, 'y', [[0.15, (deck) => solid(ROOF, deck, 0.15)], ['*', parapet]]);
    for (const x of [-1, 1]) if (random() > 0.3) flagPole(s, x * (width / 2 - 0.25), depth / 2 - 0.25);
    // Firewood stored along the back edge, a common sight.
    repeat(child(s, 0, 0.05, -depth / 2 + 0.45, width * 0.7, 0.01, 0.01), 'x', 0.35, (log) => {
      if (random() > 0.25) solid(WOOD, child(log, 0, 0.15 + random() * 0.15, 0, 0.28, 0.4 + random() * 0.4, 0.5));
    });
    if (style.chimney) solid(STONE, child(s, width * (random() * 0.5 - 0.25), 0.7, 0, 0.6, 1.4, 0.6));
  };

  // START rule: the whole house, from the ground up.
  split(scope(width, height + 1.35, depth), 'y', [
    [0.55, (base) => solid(STONE, base, 0.25)],
    ['*', (body) => split(body, 'y', Array.from({ length: floors }, (_, level) =>
      ['*', (s: Scope) => floor(s, level)]))],
    [0.8, roof],
  ]);

  if (style.temple) {
    const gilt = mat(0xd9a520, 0.35);
    const banner = new THREE.CylinderGeometry(0.3, 0.3, 1.5, 10);
    const top = height + 1.45;
    walls(scope(width, 0.5, depth, top - 1.1), (wall) =>
      repeat(wall, 'x', 1.1, (tile) => onWall(tile, gilt, 0, 0, 0.35, 0.35, 0.3)));
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      const mesh = new THREE.Mesh(banner, gilt); // victory banners on the corners
      mesh.position.set(x * (width / 2 - 0.3), top + 0.7, z * (depth / 2 - 0.3));
      group.add(mesh);
    }
  }
  if (style.shop) {
    const front = child(scope(width, height, depth), 0, 0, depth / 2, width, height, 0.01);
    onWall(front, ROOF, 0, 2.7 - height / 2, width * 0.85, 0.12, 1.3);
    onWall(front, SIGN, 0, 3.1 - height / 2, width * 0.6, 0.4, 0.15);
  }
  return group;
}

// Same options as the builder it replaces in props.ts: places a house and makes it solid.
export function buildGrammarHouse(o: HouseStyle & {
  width: number; height: number; depth: number; floors: number;
  position: THREE.Vector3; yaw: number; world: RAPIER.World; scene: THREE.Scene;
}): THREE.Group {
  const house = ladakhiHouse(o.width, o.height, o.depth, o.floors, o);
  house.position.copy(o.position);
  house.rotation.y = o.yaw;
  o.scene.add(house);
  o.world.createCollider(RAPIER.ColliderDesc.cuboid(o.width / 2, o.height / 2, o.depth / 2)
    .setTranslation(o.position.x, o.position.y + 0.55 + o.height / 2, o.position.z)
    .setRotation(house.quaternion));
  return house;
}
