import {buildCrossings,spans} from './crossings';
import { packedTile } from './tiles';
import { streetLife } from './streetLife';
import type { Manifest, RouteData } from './chunkFormat';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { createTerrain } from './terrain';
import { buildRoad, roadPose } from './road';
import { loadWater, waterAt, shapeBanks } from './water';
import { buildProps } from './props';
import { buildSdfScenery } from './sdf/scenery';
import { bakeStatic } from './bake';
import { useTreeScan } from './scans';

type Point = Manifest['road'][number];
type Region = Manifest & {offset:Point};
type Sample = {m:Region, i:number, p:Point};
const key = (x:number,z:number) => x*10000+z;
const cell = (x:number) => Math.floor(x/256);
async function floats(file:string) {
  const response = await fetch('/data/network/'+file+'.bin');
  if (!response.ok || response.headers.get('content-type')?.includes('html')) throw Error(file);
  return new Float32Array(await response.arrayBuffer());
}

export async function createNetwork(world:RAPIER.World, scene:THREE.Scene, stage:string, wanted?:string) {
  const maps:Region[] = await (await fetch('/data/network/manifest.json')).json();
  const cells = new Map<number,Sample[]>();
  const chunks:Manifest['chunks'] = [];
  const points:Point[] = [];
  const owners = new Map<number,Region>();
  const [life]=await Promise.all([streetLife(scene,maps),loadWater()]);
  // Index all branches before building any rail or terrain tile.
  const segments=new Map<number,Sample[]>();
  for(const m of maps)m.road.forEach((p,i)=>{
    if(!i)return;
    const id=key(cell(p[0]),cell(p[2]));
    if(!segments.has(id))segments.set(id,[]);
    segments.get(id)!.push({m,i,p});
  });
  function blocked(m:Manifest,i:number,a:Point,b:Point){
    for(const t of [0,.5,1]){
      const x=a[0]+(b[0]-a[0])*t,z=a[2]+(b[2]-a[2])*t,y=a[1]+(b[1]-a[1])*t;
      for(let u=cell(x-10);u<=cell(x+10);u++)for(let v=cell(z-10);v<=cell(z+10);v++){
        for(const s of segments.get(key(u,v))??[]){
          if(s.m===m&&Math.abs(s.i-i)<=2)continue;
          if(Math.abs(s.p[1]-y)<3&&Math.hypot(x-s.p[0],z-s.p[2])<6)return true;
        }
      }
    }
    return false;
  }
  function grade(i:number,j:number,h:Float32Array){
    const best=new Float32Array(h.length).fill(Infinity),original=h.slice();
    for(let u=i-1;u<=i+1;u++)for(let v=j-1;v<=j+1;v++){
      for(const {m,i:k,p} of segments.get(key(u,v))??[]){
        const a=m.road[k-1],dx=p[0]-a[0],dz=p[2]-a[2];
        const cx=Math.round((p[0]-256*i)/4),cz=Math.round((p[2]-256*j)/4);
        if(cx< -4||cz< -4||cx>68||cz>68)continue;
        for(let r=Math.max(0,cz-4);r<=Math.min(64,cz+4);r++)
          for(let c=Math.max(0,cx-4);c<=Math.min(64,cx+4);c++){
            const x=i*256+c*4,z=j*256+r*4,n=r*65+c;
            const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[2])*dz)/(dx*dx+dz*dz)));
            const d=Math.hypot(x-a[0]-dx*t,z-a[2]-dz*t);
            if(d>=11||d>=best[n])continue;
            best[n]=d;
            const y=a[1]+t*(p[1]-a[1])-.33;
            if(waterAt(x,z)!==null||Math.abs(original[n]-y)>8){h[n]=original[n];continue;}
            h[n]=original[n]+(y-original[n])*Math.min(1,(11-d)/5);
          }
      }
    }
    return h;
  }
  const loadChunk = async (i:number,j:number) => grade(i,j,shapeBanks(i,j,import.meta.env.PROD ? await packedTile(i,j) : await floats('c_'+i+'_'+j)));
  const routes:RouteData[] = await Promise.all(maps.map(async m=>{
    chunks.push(...m.chunks);
    for (const [i,j] of m.chunks) owners.set(key(i,j),m);
    m.road.forEach((p,i)=>{
      const id = key(cell(p[0]),cell(p[2]));
      if (!cells.has(id)) cells.set(id,[]);
      cells.get(id)!.push({m,i,p});
      points.push(p);
    });
    buildCrossings(m,scene,world,blocked);
    buildRoad(world,scene,{...m,landmarks:m.landmarks.filter(l=>l.roadIndex>3 && l.roadIndex<m.road.length-4)});
    return {manifest:m,far:await floats(m.name),loadChunk};
  }));
  // A level asphalt apron closes the wedge between differently angled ribbons.
  const apron = new THREE.CircleGeometry(6,32).rotateX(-Math.PI/2);
  const asphalt = new THREE.MeshStandardMaterial({color:0x454546,roughness:0.9});
  const seen = new Set<string>();
  for (const m of maps.slice(1)) {
    const [x,y,z]=m.road[0];
    if (seen.has(m.road[0].join())) continue;
    seen.add(m.road[0].join());
    const mesh = new THREE.Mesh(apron,asphalt);
    mesh.position.set(x,y+.008,z);
    scene.add(mesh);
    world.createCollider(RAPIER.ColliderDesc.cylinder(.15,6).setTranslation(x,y-.15,z));
  }

  function nearest(pos:THREE.Vector3Like) {
    const a=cell(pos.x), b=cell(pos.z);
    let result:Sample|undefined, best=Infinity;
    function visit(s:Sample) {
      const d=(s.p[0]-pos.x)**2+(s.p[2]-pos.z)**2;
      if (d<best) {result=s;best=d;}
    }
    for(let i=a-1;i<=a+1;i++) for(let j=b-1;j<=b+1;j++) cells.get(key(i,j))?.forEach(visit);
    if(best>256**2) cells.forEach(bucket=>bucket.forEach(visit));
    return result!;
  }
  const startMap = maps.find(m=>m.name===stage) ??
    (stage==='lamayuru'?maps[5]:maps[0]);
  const search = wanted || (stage==='lamayuru'?'lamayuru':'');
  const mark = search && [startMap,...maps].flatMap(m=>[...m.landmarks,...spans(m).filter(f=>f.name).map(f=>({name:f.name,roadIndex:f.start}))].map(l=>({m,l})))
    .find(({l})=>l.name.toLowerCase().startsWith(search));
  const first = mark ? mark.m : startMap;
  const params=new URLSearchParams(location.search);
  const meet=Number(params.get('meet'));
  const invited=params.has('room')&&params.has('meet')&&Number.isInteger(meet)&&meet>=0&&meet<first.road.length;
  const start = roadPose(first.road,invited ? (meet>=3 ? meet-3 : meet+3) :
    Math.max(2,mark ? mark.l.roadIndex-15 : 2));
  const terrain = routes.map(r=>createTerrain(world,scene,r,points));
  const pending = new Set<Region>();
  const initial:Promise<void>[]=[];
  const unique = new Set<string>();
  const landmarks=maps.map(m=>m.landmarks.filter(l=>{
    if(unique.has(l.name)) return false;
    unique.add(l.name);
    return true;
  }));
  const scenery = new Map<Region,THREE.Scene>();
  const prepared=new Map<Manifest,RouteData>();
  async function prepare(m:Region) {
    pending.add(m);
    const group = new THREE.Scene();

    const route:RouteData = {manifest:{...m,chunks,landmarks:landmarks[maps.indexOf(m)]},loadChunk,far:new Float32Array(),
      nearby:(x,z,r)=>{
        const local:Point[]=[];
        for(let i=cell(x-r);i<=cell(x+r);i++) for(let j=cell(z-r);j<=cell(z+r);j++)
          cells.get(key(i,j))?.forEach(s=>local.push(s.p));
        return local;
      }};
    const existing = new Set(group.children);
    await buildProps(world,group,route);
    await life.populate(group,route);
    await buildSdfScenery(world,group,route);
    await useTreeScan(group).catch(console.warn);
    bakeStatic(group,group.children.filter(o=>!existing.has(o)));
    prepared.set(m,route);
    scenery.set(m,group);
    scene.add(group);
  }
  let last = Infinity;
  function stream(pos:THREE.Vector3Like, loading=false) {
    const a=cell(pos.x), b=cell(pos.z);
    if(last===key(a,b)) return;
    last=key(a,b);
    const visible=new Set<Region>();
    for(let i=a-9;i<=a+9;i++) for(let j=b-9;j<=b+9;j++) {
      const owner=owners.get(key(i,j));
      if(owner) visible.add(owner);
      cells.get(key(i,j))?.forEach(s=>visible.add(s.m));
    }
    for(const [m,g] of scenery) g.visible=visible.has(m);
    for(const m of visible) if(!pending.has(m)) {
      const work=prepare(m).catch(e=>{pending.delete(m);console.error(e)});
      if(loading) initial.push(work);
    }
  }
  stream(start,true);
  await Promise.all(terrain.map(t=>t.preload(start)));
  await Promise.all(initial);
  return {prepared,maps,start,nearest,terrain,stream,life};
}
