import {contact,resolveRoom} from './contacts.mjs';
import {createServer} from 'vite';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const pose=(x,z,speed,yaw=0,style=0,y=0)=>[style,x,y,z,0,Math.sin(yaw/2),0,Math.cos(yaw/2),speed,0,0,'manali_keylong',7];
const a={state:pose(0,0,14)};
const b={state:pose(0,4,0)};
const impact=contact(a,b);
assert(impact[0][1]<-7&&impact[1][1]>7);
assert(impact[0][3]<0&&impact[1][3]>0);
assert.equal(contact(a,{state:pose(2,0,1)}),undefined);
assert.equal(contact(a,{state:pose(0,0,1,0,2,5)}),undefined);
const cross=contact({state:pose(-1,0,9,Math.PI/2)},{state:pose(1,0,0)});
assert(cross[0][0]<0&&cross[1][0]>0);
const pass=contact({state:pose(0,3,42,0,4),previous:pose(0,-3,42,0,4)},
  {state:pose(0,0,0,0,3)});
assert(pass[0][1]<0);
const crash=contact({state:pose(0,0,42)},{state:pose(0,4,-10)});
assert(crash.every(hit=>hit[5]>6));
assert.equal(impact[0][5],0);
const server=await createServer({server:{middlewareMode:true,hmr:false,watch:null},appType:'custom',optimizeDeps:{noDiscovery:true}});
const {trafficSchedule}=await server.ssrLoadModule('/src/world/traffic.ts');
const {trafficContact,trafficMotion}=await server.ssrLoadModule('/src/world/trafficContact.ts');
const {coachwork}=await server.ssrLoadModule('/src/world/coachwork.ts');
const {Car}=await server.ssrLoadModule('/src/vehicles/car.ts');
const {VEHICLES,vehicleIndex}=await server.ssrLoadModule('/src/vehicles/specs.ts');
const {garage,vehicleSpec}=await server.ssrLoadModule('/src/vehicles/garage.ts');
const {parking}=await import('./explore.mjs');
const saves=new Map();
const storage={getItem:key=>saves.get(key),setItem:(key,value)=>saves.set(key,value)};
const collection=garage(storage);
for(const {vehicle,kind,color} of parking){
  const stock=VEHICLES[vehicle];
  assert.equal(collection.select(vehicle),stock);
  collection.unlock(vehicle);
  collection.unlock(vehicle);
  const restored=garage(storage).select(vehicle);
  assert.equal(restored,vehicleSpec(vehicle,true));
  assert.equal(vehicleIndex(restored),vehicle);
  assert.equal(restored.color,color);
  assert.notEqual(stock.color,color);
  assert.equal(restored.engineForce,stock.engineForce*(kind===4?1.35:1.45));
  assert.equal(restored.grip,stock.grip*(kind===4?1.15:1));
}
assert.equal(garage(storage).select(3),VEHICLES[3]);
console.log('Saved vehicle paint, permanent tuning, stable IDs and duplicate repairs passed.');
const {createPhysics}=await server.ssrLoadModule('/src/physics/world.ts');
await server.close();
globalThis.fetch=async()=>new Response(null,{status:404});
const world=await createPhysics();
const bike=new Car(world,VEHICLES[4]);
bike.placeAt({x:0,y:0,z:0,yaw:0});
bike.receiveImpact(impact[1],[0,0,0]);
assert(bike.body.linvel().z>7 && bike.body.translation().z>0);
const local=trafficMotion(),remote=trafficMotion();
local.broadcast(remote.receive);
const traffic=trafficContact([coachwork('sedan')],local);
const test={mesh:{position:{x:0,y:.6,z:0},quaternion:{x:0,y:0,z:0,w:1}},spec:VEHICLES[0],speed:14,
  receiveImpact(hit){this.hits.push(hit)},hits:[]};
function drive(time,z,x=0,y=0){
  traffic.begin(test,time);
  return traffic.sample('a',0,x,y,z,0,0);
}
drive(1,4.4);drive(1.05,3.6);
assert(test.hits.length===1&&test.hits[0][1]<-6&&test.hits[0][1]>-13);
assert(Math.abs(drive(1.1,3.2))>0);
assert(local.offset('a',1.3).along>1);
assert.deepEqual(local.offset('a',1.3),remote.offset('a',1.3));
assert.equal(local.offset('a',6).along,0);
const graze=contact({state:pose(.92,0,16)},{state:pose(0,4,2,0,1)});
assert(Math.abs(graze[0][4])>.1&&Math.abs(graze[1][4])>.1);
for(let axis=0;axis<2;axis++)assert(Math.abs(graze[0][axis]*2100+graze[1][axis]*1730)<.001);
drive(1.15,2.9);drive(3,0);drive(3.05,0,0,5);
drive(4,4,3);drive(4.05,3,3);
assert.equal(test.hits.length,1);
const stale=[0,1].map(i=>({received:i?0:999,state:pose(0,i,10),cooldown:new WeakMap(),
  ws:{readyState:1,send:()=>assert.fail('stale player collision')}}));
resolveRoom(stale,1000);
console.log('Traffic impact, recovery, stale peer, reset, lane and height separation passed.');
bike.dispose();
// Decals need a canvas in the browser. Headless physics has no DOM.
globalThis.document={createElement:()=>({getContext:()=>({fillText(){},fillRect(){},clearRect(){}})})};
const truck=new Car(world,VEHICLES[0]);
delete globalThis.document;
truck.placeAt({x:0,y:0,z:0,yaw:0});
for(let step=0;step<32;step++)truck.afterStep();
truck.receiveImpact(crash[0],[0,0,0]);
assert(truck.body.linvel().y>6);
for(let step=0;step<28;step++){world.step();truck.afterStep();}
assert(truck.body.translation().y>2&&truck.stunt.air>.3);
truck.dispose();world.free();
const jam=trafficMotion();
jam.receive(['1:1:10',0,0,0,0,0,0,9]);
assert(jam.offset('1:1:10',.5).lift>3);
const location=(n,t)=>28*n+9.4*t+(jam.offset('1:1:'+n,t)?.along??0);
for(const n of [10,9,8]){
 assert(Math.abs(location(n,5)-location(n,6))<.01);
 assert(location(n,12)>location(n,6));
}
assert(location(10,5)-location(9,5)>7);
assert(!jam.offset('1:-1:10',5));
jam.blocked('1:1:10',5.9);
assert(Math.abs(location(10,6)-location(10,7.5))<.01);
assert.equal(jam.offset('1:1:10',45).along,0);
console.log('Launch height, low speed tap, stopped queue, blocked lane and restart passed.');
const maps=JSON.parse(fs.readFileSync('public/data/network/manifest.json'));
const one=trafficSchedule(maps),two=trafficSchedule(maps);
let samples=0;
for(const m of maps)for(const mark of m.landmarks){
 const [x,,z]=m.road[mark.roadIndex];
 const evaluate=(f,time,offset)=>{
   const list=[];
   f(time,x+offset,z,(...v)=>{if(Math.hypot(v[1]-x,v[3]-z)<110)list.push(v);},155);
   return list;
 };
 evaluate(one,12,50);
 for(const t of [100.4,216.85,9000.976]){
   const first=evaluate(one,t,15),second=evaluate(two,t,-15);
   assert.deepEqual(first,second);
   samples+=first.length;
 }
}
assert(samples>100);
console.log('Impact response, swept bikes, misses, overpasses and',samples,'shared traffic observations passed.');

const town={name:'Test town',biome:'plains',road:Array.from({length:401},(_,i)=>[0,0,i*4]),
 landmarks:[{name:'Town Centre',roadIndex:200}]};
const townTraffic=trafficSchedule([town]);
function townLane(t){
 const lane=new Map();
 townTraffic(t,0,800,(_type,_x,_y,z,_yaw,_pitch,id,speed,_kick,_lift,_tilt,braking)=>{
  if(id.split(':')[1]==='1')lane.set(id,{z,speed,braking});
 });
 return lane;
}
let observedQueue=false;
for(let t=15;t<96;t+=.25){
 const lane=townLane(t),next=townLane(t+.1);
 const queue=[...lane].filter(([,car])=>car.braking&&car.speed<.01);
 if(queue.length<2)continue;
 const positions=queue.map(([,car])=>car.z).sort((a,b)=>a-b);
 assert(positions[1]-positions[0]>=11);
 for(const [id,car] of queue){
  assert(Math.abs(car.z-next.get(id).z)<.1);
  assert(townLane(t+30).get(id)?.speed>0||!townLane(t+30).has(id));
 }
 observedQueue=true;
 break;
}
assert(observedQueue,'Traffic must stop and form a queue at a town crossing');
console.log('Town traffic stops, leaves space and pulls away again.');
