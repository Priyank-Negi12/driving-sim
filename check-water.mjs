import assert from 'node:assert/strict';
import fs from 'node:fs';
const root = new URL('./public/data/network/',import.meta.url);
const maps=JSON.parse(fs.readFileSync(new URL('manifest.json',root)));
const structures=JSON.parse(fs.readFileSync(new URL('./src/world/crossings.json',import.meta.url)));
let tunnels=0,bridgesOnRoute=0;
for(const m of maps)for(const feature of structures[m.name]){
 assert(feature.start>=0&&feature.start<feature.end&&feature.end<m.road.length);
 assert(feature.ways.length&&feature.ways.every(Number.isInteger));
 if(feature.kind==='tunnel')tunnels++;else bridgesOnRoute++;
}
console.log(tunnels,'mapped tunnel sections and',bridgesOnRoute,'bridge sections');
const known=new Set(), tiles=new Set();
let count=0;
for (const m of maps) {
 for(const pair of m.chunks) {
  assert(!tiles.has(pair.join()));
  tiles.add(pair.join());
 }
 if(count) assert(known.has(m.road[0].join()),m.name);
 for(const p of m.road) known.add(p.join());
 count++;
}
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true,hmr:false,watch:null},appType:'custom',optimizeDeps:{noDiscovery:true}});
const {loadWater,shapeBanks,waterAt}=await server.ssrLoadModule('/src/world/water.ts');
globalThis.fetch=async ()=>new Response(fs.readFileSync(new URL('water-grid.bin',root)));
await loadWater();
// Detect the cliffs at shared tile edges and near-vertical water triangles
// that used to appear on the approaches to Manali.
const water=fs.readFileSync(new URL('water-grid.bin',root));
const levels=new Map();
let steepest=0;
for(let i=0;i<water.length;i+=10){
 const key=water.readInt16LE(i)*100000+water.readInt16LE(i+2);
 const y=water.readFloatLE(i+4);
 assert(Number.isFinite(y));
 for(const d of [1,99999,100000,100001]){
   const prev=levels.get(key-d);
   if(prev!==undefined)steepest=Math.max(steepest,Math.abs(y-prev));
 }
 levels.set(key,y);
}
const survey=fs.readFileSync('river-centres.bin'),links=fs.readFileSync('river-links.bin');
const keyAt=(buf,i)=>buf.readInt16LE(i)*100000+buf.readInt16LE(i+2);
assert.equal(survey.length,86559*4);
for(let i=0;i<survey.length;i+=4)assert(levels.has(keyAt(survey,i)));
let flat=0;
for(let i=0;i<links.length;i+=8){
 const a=levels.get(keyAt(links,i)),b=levels.get(keyAt(links,i+4));
 assert(a>=b,'River rises downstream');if(a===b)flat++;
}
console.log(survey.length/4,'centres covered,',links.length/8-flat,'descending and',flat,'flat segments');
assert(steepest<.72,'Steep water triangle '+steepest);
const far=new Map();
for(const m of maps){
 const buf=fs.readFileSync(new URL(m.name+'.bin',root));
 m.chunks.forEach(([i,j],n)=>far.set(i*10000+j,new Float32Array(buf.buffer,buf.byteOffset+4*n*289,289)));
}
for(const [id,h] of far){
 const east=far.get(id+10000),south=far.get(id+1);
 for(let i=0;i<17;i++){
   if(east)assert.equal(h[i*17+16],east[i*17]);
   if(south)assert.equal(h[272+i],south[i]);
 }
}
console.log(far.size,'terrain tiles checked, max adjacent water height difference',steepest);

await server.close();
const cache=new Map();
let clearance=Infinity,bridges=0;
for(const m of maps) for(const [x,y,z] of m.road) {
 const i=Math.floor(x/256),j=Math.floor(z/256);
 assert(tiles.has([i,j].join()));
 const path='c_'+i+'_'+j+'.bin';
 if(!cache.has(path)) {
  const buf=fs.readFileSync(new URL(path,root));
  assert.equal(buf.byteLength,65*65*4);
  shapeBanks(i,j,new Float32Array(buf.buffer,buf.byteOffset,4225));
  cache.set(path,buf);
 }
 const h=cache.get(path),u=x/4-i*64,v=z/4-j*64;
 const k=Math.floor(v)*65+Math.floor(u),a=u%1,b=v%1;
 const at=n=>h.readFloatLE((k+n)*4);
 const ground=a+b<=1?at(0)*(1-a-b)+at(1)*a+at(65)*b:at(66)*(a+b-1)+at(65)*(1-a)+at(1)*(1-b);
 const water=waterAt(x,z);
 if(water!==null){assert(y-water>1.15,"Water reaches road deck at "+[x,y,z]);bridges++;}
 if(ground>=y && clearance>0) console.log(m.name,x,z,y,ground);
 clearance=Math.min(clearance,y-ground);
}
console.log(maps.length-1,'junctions, minimum road clearance',clearance);
assert(clearance>0);
assert(bridges>0);
console.log(bridges,'road samples cross above flowing water');
