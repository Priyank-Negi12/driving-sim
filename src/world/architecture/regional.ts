import * as THREE from 'three';
import { child, repeat, scope, split, walls, type Scope } from './grammar';
import { ladakhiHouse } from './ladakhi';

// One shape grammar, several regional styles. Colours pick textures in surfaces.ts.
export type Region = 'ladakh' | 'delhi' | 'chandigarh' | 'punjab' | 'himachal' | 'kashmir';

export function regionFor(place: string, stage: string, biome: string): Region {
  if (place.startsWith('Delhi')) return 'delhi';
  if (place.startsWith('Chandigarh')) return 'chandigarh';
  if (/Rupnagar|Ambala|Murthal|Panipat|Kurukshetra/.test(place)) return 'punjab';
  if (/Keylong|Jispa|Darcha|Sissu|Manali|Bilaspur|Kullu|Mandi/.test(place)) return 'himachal';
  if (/Drass|Zoji La|Kargil/.test(place)) return 'ladakh';
  if (biome === 'plains') return 'punjab';
  if (stage === 'kargil_srinagar') return place.startsWith('Kargil') ? 'ladakh' : 'kashmir';
  return biome === 'forest' ? 'himachal' : 'ladakh';
}

interface Style {
  walls: number[];          // paint choices
  trim: number;
  floors: [number, number]; // fewest, most
  floorHeight: number;
  width: [number, number];
  roof: 'flat' | 'gable';
  roofColors: number[];
  window: 'grille' | 'ribbon' | 'shuttered' | 'arched';
  balcony?: boolean;
  veranda?: boolean;
}

export const STYLES: Record<Exclude<Region, 'ladakh'>, Style> = {
  // Tall, narrow, brightly painted, with balconies and water tanks on the roof.
  delhi: { walls: [0xe8a5a0, 0xf0d58a, 0x9fc1d9, 0xd9b38c], trim: 0xf2f0ea, floors: [3, 5], floorHeight: 3,
    width: [5, 7], roof: 'flat', roofColors: [0xbdbbb4], window: 'grille', balcony: true },
  // Plain white and concrete, long window strips and deep sun shades.
  chandigarh: { walls: [0xf2f0ea, 0xbdbbb4], trim: 0xa4553c, floors: [2, 4], floorHeight: 3.2,
    width: [8, 12], roof: 'flat', roofColors: [0xbdbbb4], window: 'ribbon' },
  // Brick village houses and roadside dhabas with open verandas.
  punjab: { walls: [0xa4553c, 0xd9b38c, 0xf2f0ea], trim: 0xf2f0ea, floors: [1, 2], floorHeight: 3.2,
    width: [7, 10], roof: 'flat', roofColors: [0xa4553c], window: 'arched', veranda: true },
  // Hill houses: stone and timber under sloping slate or tin.
  himachal: { walls: [0x777064, 0xf2f0ea, 0xd9b38c], trim: 0x65432c, floors: [1, 2], floorHeight: 2.9,
    width: [6, 8.5], roof: 'gable', roofColors: [0x4a5058, 0x9c3b2e, 0x3f6b52], window: 'shuttered', balcony: true },
  // Brick with carved wood and steep tin roofs.
  kashmir: { walls: [0xa4553c, 0xd9b38c], trim: 0x493020, floors: [2, 3], floorHeight: 2.9,
    width: [6.5, 9], roof: 'gable', roofColors: [0x9c3b2e, 0x3f6b52, 0xbdbbb4], window: 'arched', balcony: true },
};

const cache = new Map<number, THREE.MeshStandardMaterial>();
const mat = (color: number) => {
  if (!cache.has(color)) cache.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true }));
  return cache.get(color)!;
};
const unit = new THREE.BoxGeometry(1, 1, 1);

export interface Building { model: THREE.Group; width: number; height: number; depth: number }

export function regionalHouse(region: Region, seed: number, shop = false): Building {
  let s = (seed % 2147483646) + 1;
  const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)];

  if (region === 'ladakh') {
    const floors = random() > 0.6 ? 2 : 1, width = 5.5 + random() * 2.5, depth = 5 + random();
    const height = floors * 3 + 0.2;
    return { model: ladakhiHouse(width, height, depth, floors, { seed, shop, balcony: floors > 1, chimney: random() > 0.5 }), width, height, depth };
  }

  const st = STYLES[region];
  const floors = st.floors[0] + Math.floor(random() * (st.floors[1] - st.floors[0] + 1));
  const width = st.width[0] + random() * (st.width[1] - st.width[0]), depth = 5 + random() * 1.5;
  const height = floors * st.floorHeight;
  const paint = mat(pick(st.walls)), trim = mat(st.trim), roof = mat(pick(st.roofColors));
  const glass = mat(0x34495a), dark = mat(0x2d2420), wood = mat(0x65432c);
  const model = new THREE.Group();

  const solid = (m: THREE.Material, at: Scope, grow = 0) => {
    const mesh = new THREE.Mesh(unit, m);
    mesh.position.copy(at.center);
    mesh.rotation.y = at.yaw;
    mesh.scale.set(at.size.x + grow * 2, at.size.y, at.size.z + grow * 2);
    model.add(mesh);
  };
  const on = (wall: Scope, m: THREE.Material, x: number, y: number, w: number, h: number, out: number) =>
    solid(m, child(wall, x, y, out / 2, w, h, out));

  // WINDOW rules, one per style.
  const window = (bay: Scope) => {
    const w = bay.size.x * (st.window === 'ribbon' ? 0.96 : 0.5), h = st.window === 'ribbon' ? 1.2 : 1.45;
    on(bay, trim, 0, 0, w + 0.2, h + 0.2, 0.06);
    on(bay, glass, 0, 0, w, h, 0.09);
    if (st.window === 'grille') for (const x of [-w / 4, 0, w / 4]) on(bay, dark, x, 0, 0.05, h, 0.14);
    if (st.window === 'ribbon') {
      on(bay, paint, 0, h / 2 + 0.2, bay.size.x, 0.14, 0.7); // sun shade
      on(bay, trim, bay.size.x / 2 - 0.08, 0, 0.14, h + 0.6, 0.45);
    }
    if (st.window === 'shuttered') for (const x of [-1, 1]) on(bay, wood, x * (w / 2 + 0.28), 0, 0.42, h, 0.12);
    if (st.window === 'arched') {
      on(bay, trim, 0, h / 2 + 0.22, w * 0.72, 0.24, 0.1);
      on(bay, trim, 0, h / 2 + 0.42, w * 0.4, 0.18, 0.1);
      on(bay, dark, 0, 0, 0.07, h, 0.13);
    }
  };

  // HOUSE -> floors -> walls -> bays.
  split(scope(width, height, depth), 'y', Array.from({ length: floors }, (_, level) => ['*', (storey: Scope) => {
    split(storey, 'y', [
      ['*', (body) => {
        solid(paint, body);
        walls(body, (wall, side) => repeat(wall, 'x', st.window === 'ribbon' ? 3.6 : 2.3, (bay, i, n) => {
          const front = side === 'front';
          if (level === 0 && front && (shop || i === Math.floor(n / 2))) {
            on(bay, shop ? dark : wood, 0, -0.25, shop ? bay.size.x - 0.25 : 1.1, bay.size.y - 0.5, 0.1);
          } else window(bay);
          if (front && level > 0 && st.balcony && i % 2 === 0) {
            on(bay, trim, 0, -bay.size.y / 2 + 0.08, bay.size.x, 0.16, 1);
            on(child(bay, 0, 0, 0.95, bay.size.x, bay.size.y, 0.01), dark, 0, -0.35, bay.size.x, 0.07, 0.06);
            for (let x = -bay.size.x / 2 + 0.1; x < bay.size.x / 2; x += 0.4)
              on(child(bay, 0, 0, 0.95, bay.size.x, bay.size.y, 0.01), dark, x, -0.85, 0.05, 1, 0.05);
          }
        }));
      }],
      [0.16, (band) => solid(trim, band, 0.1)],
    ]);
  }]));

  if (st.roof === 'gable') {
    const half = depth / 2 + 0.6, rise = depth * (region === 'kashmir' ? 0.55 : 0.38);
    const end = new THREE.Shape([new THREE.Vector2(-half, 0), new THREE.Vector2(half, 0), new THREE.Vector2(0, rise)]);
    const geometry = new THREE.ExtrudeGeometry(end, { depth: width + 0.9, bevelEnabled: false });
    geometry.translate(0, 0, -(width + 0.9) / 2).rotateY(Math.PI / 2);
    const top = new THREE.Mesh(geometry, roof);
    top.position.y = height;
    model.add(top);
    if (region === 'kashmir') { // dormer window in the roof
      const at = child(scope(1, 1, 1, 0), 0, height + rise * 0.4, half * 0.55, 1.4, 1.3, 1);
      solid(paint, at);
      solid(glass, child(at, 0, 0, 0.52, 0.8, 0.7, 0.04));
      solid(roof, child(at, 0, 0.75, 0, 1.7, 0.2, 1.3));
    }
  } else {
    const deck = child(scope(1, 1, 1, 0), 0, height + 0.08, 0, width, 0.16, depth);
    solid(roof, deck, 0.15);
    walls(child(scope(1, 1, 1, 0), 0, height + 0.55, 0, width, 0.8, depth), (w) => on(w, paint, 0, 0, w.size.x, 0.8, 0.18));
    if (region === 'delhi') { // water tanks and a stair hut
      const tank = new THREE.CylinderGeometry(0.75, 0.75, 1.3, 14);
      for (const x of [-width / 4, width / 4]) {
        const mesh = new THREE.Mesh(tank, mat(x < 0 ? 0x1d2023 : 0xbdbbb4));
        mesh.position.set(x, height + 1.35, -depth / 4);
        model.add(mesh);
      }
    }
    if (region === 'chandigarh') { // roof canopy on thin columns
      for (const x of [-width * 0.3, width * 0.3]) solid(trim, child(scope(1, 1, 1, 0), x, height + 1.2, 0, 0.18, 2.2, 0.18));
      solid(paint, child(scope(1, 1, 1, 0), 0, height + 2.4, 0, width * 0.75, 0.18, depth * 0.8));
    }
  }

  const front = child(scope(1, 1, 1, 0), 0, 0, depth / 2, width, 1, 0.01);
  if (st.veranda) {
    on(front, trim, 0, 2.9, width, 0.22, 2.4);
    for (let x = -width / 2 + 0.2; x <= width / 2; x += (width - 0.4) / 3)
      solid(trim, child(front, x, 1.45, 2.2, 0.22, 2.9, 0.22));
  }
  if (shop) {
    on(front, mat(pick([0xd63a2f, 0x2b6fd6, 0x2f9e4f, 0xf2c230])), 0, 2.75, width * 0.95, 0.75, st.veranda ? 2.45 : 0.2);
    if (!st.veranda) on(front, trim, 0, 2.2, width * 0.95, 0.1, 1.3); // awning
  }
  return { model, width, height, depth };
}
