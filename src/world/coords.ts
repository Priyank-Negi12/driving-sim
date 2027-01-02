// Shared global coordinate system for the seamless Ladakh Drive world.
// Must match pipeline/src/world_coords.py exactly.
// Conventions (matching Three.js and build.py):
//   x = east (game metres)
//   y = up   (game metres above WORLD_BASE_ALT)
//   z = south (game metres)

export const WORLD_LAT0 = 31.5;
export const WORLD_LON0 = 76.5;
export const WORLD_BASE_ALT = 200.0; // real metres above sea level at y = 0
export const WORLD_SCALE = 10.0;     // 10 real metres = 1 game metre
export const CHUNK_SIZE = 256.0;     // game metres per chunk side

export const M_LAT = 111_132.0 / WORLD_SCALE;
export const M_LON = (111_320.0 * Math.cos((WORLD_LAT0 * Math.PI) / 180)) / WORLD_SCALE;

export function altToY(altM: number): number {
  return (altM - WORLD_BASE_ALT) / WORLD_SCALE;
}

export function yToAlt(y: number): number {
  return WORLD_BASE_ALT + y * WORLD_SCALE;
}

export function toWorldXZ(lat: number, lon: number): [number, number] {
  return [(lon - WORLD_LON0) * M_LON, (WORLD_LAT0 - lat) * M_LAT];
}

export function toWorld(lat: number, lon: number, altM = WORLD_BASE_ALT): [number, number, number] {
  const [x, z] = toWorldXZ(lat, lon);
  return [x, altToY(altM), z];
}

export function toLatLon(x: number, z: number): [number, number] {
  return [WORLD_LAT0 - z / M_LAT, WORLD_LON0 + x / M_LON];
}

export function chunkOf(x: number, z: number): [number, number] {
  return [Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)];
}
