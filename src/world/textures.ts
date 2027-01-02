import * as THREE from 'three';

// Tiling noise generated in code: several grids of random values added together.
export function noiseTexture(size = 256): THREE.DataTexture {
  const sum = new Float32Array(size * size);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let cells = 4, amp = 0.5; cells <= 128; cells *= 2, amp *= 0.6) {
    const grid = Array.from({ length: cells * cells }, random);
    const at = (x: number, y: number) => grid[(y % cells) * cells + (x % cells)];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const gx = (x * cells) / size, gy = (y * cells) / size;
        const x0 = Math.floor(gx), y0 = Math.floor(gy);
        const fx = THREE.MathUtils.smoothstep(gx - x0, 0, 1), fy = THREE.MathUtils.smoothstep(gy - y0, 0, 1);
        const top = THREE.MathUtils.lerp(at(x0, y0), at(x0 + 1, y0), fx);
        const low = THREE.MathUtils.lerp(at(x0, y0 + 1), at(x0 + 1, y0 + 1), fx);
        sum[y * size + x] += amp * (THREE.MathUtils.lerp(top, low, fy) - 0.5);
      }
    }
  }
  const data = new Uint8Array(size * size * 4);
  sum.forEach((v, i) => data.fill(THREE.MathUtils.clamp((v + 0.5) * 255, 0, 255), i * 4, i * 4 + 4));
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true; // smaller copies stop distant shimmer
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// Asphalt with gravel shoulders and painted lines, drawn on a 2D canvas.
export function roadTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512; // 12 metres of road
  const g = canvas.getContext('2d')!;
  const speckle = (x: number, w: number, base: number, spread: number) => {
    for (let px = x; px < x + w; px += 2) {
      for (let py = 0; py < 512; py += 2) {
        const v = base + Math.random() * spread;
        g.fillStyle = `rgb(${v + (base > 80 ? 22 : 0)},${v + (base > 80 ? 8 : 0)},${v})`;
        g.fillRect(px, py, 2, 2);
      }
    }
  };
  speckle(0, 256, 100, 50); // shoulders
  speckle(38, 180, 48, 22); // asphalt
  g.fillStyle = '#d8d6cc';
  g.fillRect(46, 0, 4, 512);
  g.fillRect(206, 0, 4, 512);
  g.fillStyle = '#e8b530';
  g.fillRect(126, 0, 4, 220); // dashed centre line
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8; // stays sharp when seen at a low angle
  return texture;
}
