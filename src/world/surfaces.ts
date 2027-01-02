import * as THREE from 'three';

// Building textures drawn in code. They are light grey, so each material's own colour tints them.
export type Surface = 'ashlar' | 'carved' | 'mud' | 'plaster' | 'stone' | 'wood' | 'brush' | 'earth' | 'leaf';

// Which texture goes on which colour used in props.ts.
export const SURFACE_BY_COLOR: Record<number, Surface> = {
  0xeee8da: 'plaster',
  0xa4553c: 'mud', // brick
  0xe8a5a0: 'plaster', 0xf0d58a: 'plaster', 0x9fc1d9: 'plaster', 0xf2f0ea: 'plaster', 0xd9b38c: 'plaster', 0xbdbbb4: 'plaster',
  0x4a5058: 'stone', 0x9c3b2e: 'wood', 0x3f6b52: 'wood', // slate and ribbed tin roofs
  0xc9a879: 'ashlar', 0xd8bd91: 'ashlar', 0xb5705a: 'ashlar', // dressed stone
  0xb8965f: 'carved', 0xb99a70: 'mud',
  0x777064: 'stone', 0xa69a83: 'stone',
  0x65432c: 'wood', 0x493020: 'wood',
  0x7a2b22: 'brush', // the twig parapet on Tibetan-style roofs
  0xcdb275: 'earth', 0xa58a66: 'earth', 0xb6a184: 'earth', 0x8b3c2e: 'earth', 0x39342f: 'earth',
  0x5f7f2f: 'leaf', 0x718b43: 'leaf',
};

// Metres covered by one copy of each texture.
export const TEXTURE_METRES: Record<Surface, number> = { ashlar: 6, carved: 2, mud: 5, plaster: 4, stone: 4, wood: 2, brush: 1.6, earth: 9, leaf: 2.5 };

const SIZE = 256;
const cache = new Map<Surface, THREE.CanvasTexture>();

export function surfaceTexture(kind: Surface): THREE.CanvasTexture {
  const found = cache.get(kind);
  if (found) return found;

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext('2d')!;
  let seed = 5;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const fill = (v: number, x: number, y: number, w: number, h: number) => {
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(x, y, w, h);
  };
  // Random marks. Marks crossing an edge are repeated opposite, so the tile has no seam.
  const scatter = (count: number, w: number, h: number, low: number, high: number) => {
    for (let k = 0; k < count; k++) {
      const x = random() * SIZE, y = random() * SIZE, v = Math.round(low + random() * (high - low));
      for (const dx of [0, -SIZE]) for (const dy of [0, -SIZE]) fill(v, x + dx, y + dy, w, h);
    }
  };

  fill(225, 0, 0, SIZE, SIZE);
  if (kind === 'ashlar') { // big, finely jointed blocks
    scatter(3000, 3, 3, 200, 248);
    for (let row = 0; row < 6; row++) {
      fill(150, 0, row * 43, SIZE, 2);
      for (let x = (row % 2) * 42; x < SIZE; x += 85) fill(150, x, row * 43, 2, 43);
    }
  }
  if (kind === 'carved') { // rows of rosettes and borders
    for (let y = 0; y < SIZE; y += 64) {
      fill(130, 0, y, SIZE, 5);
      for (let x = 0; x < SIZE; x += 32) {
        fill(150, x + 6, y + 18, 20, 30);
        fill(245, x + 11, y + 25, 10, 16);
        fill(120, x + 14, y + 30, 4, 6);
      }
    }
  }
  if (kind === 'mud') { // sun-dried bricks under worn plaster
    scatter(5000, 4, 3, 185, 250);
    for (let row = 0; row < 16; row++) {
      fill(175, 0, row * 16, SIZE, 1);
      for (let x = (row % 2) * 16; x < SIZE; x += 32) fill(175, x, row * 16, 1, 16);
    }
  }
  if (kind === 'plaster') { scatter(5000, 3, 3, 212, 245); scatter(60, 2, 22, 195, 215); }
  if (kind === 'earth') scatter(6000, 5, 4, 170, 250);
  if (kind === 'leaf') scatter(2500, 7, 5, 130, 255);
  if (kind === 'brush') scatter(3500, 3, 9, 110, 245);
  if (kind === 'wood') { scatter(900, 2, 45, 170, 245); for (let x = 0; x < SIZE; x += 64) fill(120, x, 0, 3, SIZE); }
  if (kind === 'stone') {
    fill(130, 0, 0, SIZE, SIZE); // mortar
    for (let row = 0; row < 8; row++) {
      for (let x = -(row % 2) * 32; x < SIZE; x += 64) {
        const v = Math.round(185 + random() * 60);
        fill(v, x + 2, row * 32 + 2, 60, 28);
        if (x < 0) fill(v, x + SIZE + 2, row * 32 + 2, 60, 28);
      }
    }
    scatter(1500, 3, 3, 150, 235);
  }

  // Large soft patches and streaks stay visible from the road, where fine grain blurs away.
  const stain = (count: number, w: number, h: number, alpha: number) => {
    for (let k = 0; k < count; k++) {
      const x = random() * SIZE, y = random() * SIZE;
      g.fillStyle = `rgba(70,45,25,${random() * alpha})`;
      for (const dx of [0, -SIZE]) for (const dy of [0, -SIZE]) g.fillRect(x + dx, y + dy, w, h);
    }
  };
  if (kind === 'plaster') { stain(25, 70, 45, 0.09); stain(30, 5, 90, 0.11); fill(150, 0, SIZE - 10, SIZE, 10); }
  if (kind === 'earth') { stain(30, 90, 14, 0.35); stain(40, 30, 30, 0.25); stain(30, 6, 70, 0.3); }
  if (kind === 'stone') stain(25, 60, 40, 0.25);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  cache.set(kind, texture);
  return texture;
}
