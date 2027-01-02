// Must match what pipeline/src/build.py writes.
export interface Manifest {
  name: string;
  biome?: 'plains' | 'forest' | 'desert';
  water?: boolean;       // is there a water.bin?
  next?: string;         // the stage that follows
  baseAltitude?: number; // real height in metres at y = 0
  chunkSize: number;
  cellSize: number;
  chunks: [number, number][];       // chunk grid positions (i along x, j along z)
  roadWidth: number;
  road: [number, number, number][]; // x, y, z
  landmarks: { name: string; roadIndex: number }[];
}

export const FAR_SIDE = 17; // samples per chunk side in far.bin

export interface RouteData {
  nearby?: (x:number,z:number,r:number) => Manifest['road'];
  manifest: Manifest;
  far: Float32Array; // coarse heights of every chunk, in manifest order
  loadChunk: (i: number, j: number) => Promise<Float32Array>;
}

export async function loadRoute(name: string): Promise<RouteData> {
  const get = async (file: string) => {
    const res = await fetch(`/data/${name}/${file}`);
    // Vite answers a missing file with the HTML page, so check the type too.
    if (!res.ok || res.headers.get('content-type')?.includes('text/html')) {
      throw new Error(`Missing data file: ${file}`);
    }
    return res;
  };
  const floats = async (file: string) => new Float32Array(await (await get(file)).arrayBuffer());
  const manifest: Manifest = await (await get('manifest.json')).json();
  return {
    manifest,
    far: await floats('far.bin'),
    loadChunk: (i, j) => floats(`c_${i}_${j}.bin`),
  };
}
