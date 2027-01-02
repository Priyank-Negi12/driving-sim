import { distantBanks, waterTile } from './water';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { CONFIG } from '../config';
import { FAR_SIDE, type RouteData } from './chunkFormat';
import { addSurface } from './grid';
import { createRocks } from './rocks';
import { createMeadow } from './vegetation';
import { createTerrainMaterial } from './terrainMaterial';

interface Chunk {
  i: number;
  j: number;
  far: THREE.Mesh;
  water?: THREE.Mesh;
  curtain: THREE.Mesh; // the coarse mesh's edge skirt

  state: 'far' | 'loading' | 'near';
  unload?: () => void;
  detail?: THREE.Mesh;
  skirt?: THREE.Mesh;
  stones?: THREE.InstancedMesh;
  grass?: THREE.LOD|null;
}

export function createTerrain(world: RAPIER.World, scene: THREE.Scene, { manifest, far, loadChunk }: RouteData, allRoads: RouteData['manifest']['road']) {
  const { chunkSize, cellSize } = manifest;
  const n = chunkSize / cellSize + 1; // detailed samples per side
  const lamayuru = manifest.landmarks.find((m) => m.name.startsWith('Lamayuru'));
  const [mx, , mz] = lamayuru ? manifest.road[lamayuru.roadIndex] : [1e7, 0, 1e7]; // no moonland elsewhere
  const snowY = (4900 - (manifest.baseAltitude ?? 2943)) / 10; // snow line at about 4900 m
  const material = createTerrainMaterial({ x: mx, z: mz }, THREE.FrontSide, manifest.biome, snowY);
  const skirtMaterial = createTerrainMaterial({ x: mx, z: mz }, THREE.DoubleSide, manifest.biome, snowY);
  if (far.length !== manifest.chunks.length * FAR_SIDE * FAR_SIDE) {
    throw new Error('far.bin is out of date: run pipeline/src/build.py again.');
  }
  const outlines = new THREE.Group(); // debug view of loaded chunks
  outlines.visible = false;
  scene.add(outlines);

  function surface(i: number, j: number, heights: Float32Array, side: number, solid: boolean) {
    const step = chunkSize / (side - 1);
    const positions = new Float32Array(side * side * 3);
    for (let r = 0; r < side; r++) {
      for (let c = 0; c < side; c++) {
        positions.set([i * chunkSize + c * step, heights[r * side + c], j * chunkSize + r * step], (r * side + c) * 3);
      }
    }
    const made = addSurface(world, scene, positions, side, side, material, solid);
    // Away from the shoreline, a 4x4 patch of the upsampled grid is flat
    // within each original triangle. Collapse those cells for distant tiles.
    if(!solid && side===65) {
      const index:number[]=[];
      for(let r=0;r<64;r+=4) for(let c=0;c<64;c+=4) {
        const k=r*65+c;
        let detail=false;
        for(let y=0;y<=4 && !detail;y++) for(let x=0;x<=4;x++) {
          const a=x/4,b=y/4;
          const v=a+b<=1 ? heights[k]*(1-a-b)+heights[k+4]*a+heights[k+260]*b :
            heights[k+264]*(a+b-1)+heights[k+4]*(1-b)+heights[k+260]*(1-a);
          if(Math.abs(v-heights[k+y*65+x])>.05){detail=true;break;}
        }
        if(!detail) index.push(k,k+260,k+4,k+4,k+260,k+264);
        else for(let y=0;y<4;y++) for(let x=0;x<4;x++) {
          const q=k+y*65+x;
          index.push(q,q+65,q+1,q+1,q+65,q+66);
        }
      }
      made.mesh.geometry.setIndex(index);
    }
    return { ...made, positions };
  }

  // A curtain hanging from the chunk's edge hides gaps next to coarse neighbours.
  function skirt(top: THREE.BufferGeometry, positions: Float32Array, n: number): THREE.Mesh {
    const edge: number[] = [];
    for (let c = 0; c < n; c++) edge.push(c);
    for (let r = 1; r < n; r++) edge.push(r * n + n - 1);
    for (let c = n - 2; c >= 0; c--) edge.push((n - 1) * n + c);
    for (let r = n - 2; r >= 0; r--) edge.push(r * n);
    const points = new Float32Array(edge.length * 6);
    edge.forEach((v, k) => {
      const [x, y, z] = positions.subarray(v * 3, v * 3 + 3);
      // Reaches below the lowest road, so no edge of the world appears to float.
      points.set([x, y, z, x, Math.min(y - 40, -60), z], k * 6);
    });
    const mesh = addSurface(world, scene, points, edge.length, 2, skirtMaterial, false).mesh;
    // Borrow the ground's slope values, so the curtain gets the same colour.
    const from = top.getAttribute('normal');
    const to = mesh.geometry.getAttribute('normal');
    edge.forEach((v, k) => {
      for (const end of [0, 1]) to.setXYZ(k * 2 + end, from.getX(v), from.getY(v), from.getZ(v));
    });
    return mesh;
  }

  const detail = {...manifest,road:allRoads};
  const buckets = new Map<number,{i:number,j:number,k:number}>();
  manifest.chunks.forEach(([i,j],k)=>buckets.set(i*10000+j,{i,j,k}));
  const active = new Map<number,Chunk>();
  let lastX=Infinity,lastZ=Infinity;
  function refresh(pos:THREE.Vector3Like) {
    if ((pos.x-lastX)**2+(pos.z-lastZ)**2 < 32**2) return;
    lastX=pos.x; lastZ=pos.z;
    for(const [id,c] of active) {
      const d=distance(c,pos);
      if (c.state==='near' && d>CONFIG.unloadRadius) c.unload!();
      if (d>1380 && c.state==='far') {
        if(c.water) {scene.remove(c.water);c.water.geometry.dispose();}
        scene.remove(c.far);
        c.far.geometry.dispose();
        c.curtain.geometry.dispose();
        active.delete(id);
      }
      c.curtain.visible=d<CONFIG.loadRadius+200;
    }
    const a=Math.floor(pos.x/chunkSize), b=Math.floor(pos.z/chunkSize);
    for(let x=a-8;x<=a+8;x++) for(let z=b-8;z<=b+8;z++) {
      const id=x*10000+z;
      const tile=buckets.get(id);
      if(!tile) continue;
      const {i,j,k}=tile;
      const d=Math.hypot((i+.5)*chunkSize-pos.x,(j+.5)*chunkSize-pos.z);
      if(d>1260) continue;
      if(!active.has(id)) {
        const size=FAR_SIDE*FAR_SIDE;
        const heights=distantBanks(i,j,far.subarray(k*size,(k+1)*size));
        const side=Math.sqrt(heights.length);
        const {mesh,positions}=surface(i,j,heights,side,false);
        const water=waterTile(i,j);
        if(water) scene.add(water);
        const curtain=skirt(mesh.geometry,positions,side);
        mesh.add(curtain);
        curtain.visible=d<CONFIG.loadRadius+300;
        active.set(id,{i,j,water,far:mesh,curtain,state:'far'});
      }
    }
  }

  function show(chunk: Chunk, heights: Float32Array): void {
    const { mesh, collider, positions } = surface(chunk.i, chunk.j, heights, n, true);
    const edge = skirt(mesh.geometry, positions, n);
    const local={...detail,road:allRoads.filter(p=>Math.abs(p[0]-(chunk.i+.5)*256)<256 && Math.abs(p[2]-(chunk.j+.5)*256)<256)};
    const rocks = createRocks(local, chunk.i, chunk.j, heights);
    scene.add(rocks);
    const meadow = createMeadow(local, chunk.i, chunk.j, heights);
    if (meadow) scene.add(meadow);
    const box = new THREE.Box3().setFromObject(mesh);
    const outline = new THREE.Box3Helper(box, 0xff00ff);
    outlines.add(outline);
    chunk.detail=mesh;
    chunk.stones=rocks;
    chunk.skirt=edge;
    chunk.grass=meadow;
    chunk.far.visible = false;
    chunk.state = 'near';
    chunk.unload = () => {
      scene.remove(mesh, edge, rocks);
      rocks.dispose();
      if (meadow) {
        scene.remove(meadow);
        (meadow.levels[0].object as THREE.InstancedMesh).dispose();
      }
      mesh.geometry.dispose(); // frees graphics memory
      edge.geometry.dispose();
      outlines.remove(outline);
      outline.dispose();
      world.removeCollider(collider!, false);
      chunk.far.visible = true;
      chunk.detail=chunk.skirt=chunk.stones=chunk.grass=undefined;
      chunk.state = 'far';
    };
  }

  const distance = (c: Chunk, p: THREE.Vector3Like) =>
    Math.hypot((c.i + 0.5) * chunkSize - p.x, (c.j + 0.5) * chunkSize - p.z);
  const ready: [Chunk, Float32Array][] = []; // downloaded, waiting to be built

  async function request(chunk: Chunk): Promise<void> {
    chunk.state = 'loading';
    try {
      ready.push([chunk, await loadChunk(chunk.i, chunk.j)]);
    } catch (error) {
      console.error(error);
      chunk.state = 'far'; // try again later
    }
  }

  return {
    outlines,
    loadedCount: () => [...active.values()].filter((c) => c.state === 'near').length,

    // Before driving: load everything around the start.
    async preload(pos: THREE.Vector3Like): Promise<void> {
      refresh(pos);
      await Promise.all([...active.values()].filter((c) => distance(c, pos) < CONFIG.loadRadius).map(request));
      ready.splice(0).forEach(([c, h]) => show(c, h));
    },

    // Every frame: request, unload, and build at most one chunk to avoid stutter.
    update(pos: THREE.Vector3Like,compact=false): void {
      refresh(pos);
      for (const c of active.values()) {
        const d=distance(c,pos);
        if (c.state==='far' && d<CONFIG.loadRadius) void request(c);
        if(c.state==='near' && c.detail){
          const full=!compact||d<335;
          c.detail.visible=full;
          c.skirt!.visible=full;
          c.far.visible=!full;
          c.stones!.visible=full&&(!compact||d<215);
          if(c.grass)c.grass.visible=full&&(!compact||d<165);
        }
      }
      const next = ready.shift();
      if (next) show(...next);
    },
  };
}
