import {createServer} from 'vite';
import RAPIER from '@dimforge/rapier3d-compat';
import assert from 'node:assert/strict';
const server=await createServer({server:{middlewareMode:true,hmr:false,watch:null},appType:'custom',optimizeDeps:{noDiscovery:true}});
const {Car}=await server.ssrLoadModule('/src/vehicles/car.ts');
const {VEHICLES}=await server.ssrLoadModule('/src/vehicles/specs.ts');
await server.close();
globalThis.fetch=async()=>new Response(null,{status:404});
await RAPIER.init();
const bikes=VEHICLES.filter(spec=>spec.bike);
assert.equal(bikes.length,3);
for(const spec of bikes){
 const world=new RAPIER.World({x:0,y:-9.81,z:0});
 world.createCollider(RAPIER.ColliderDesc.cuboid(1000,1,1000).setTranslation(0,-1,0));
 const bike=new Car(world,spec);
 const reset=()=>bike.placeAt({x:0,y:0,z:0,yaw:0});
 const ride=(steps,throttle,steer=0,handbrake=false)=>{
  for(let k=0;k<steps;k++){
   bike.update({throttle,steer,handbrake,reset:false});world.step();bike.sync(1);
  }
  const q=bike.mesh.quaternion,p=bike.mesh.position;
  return [p.x,p.y,p.z,bike.speed,Math.atan2(2*(q.w*q.y+q.x*q.z),1-2*(q.x*q.x+q.y*q.y)),bike.lean,bike.body.angvel().y].map(n=>+n.toFixed(3));
 };
 reset();ride(60,0);
 const straight=ride(150,1);
 const left=ride(60,0,1);
 const released=ride(45,0);
 const stop=ride(240,0,0,true);
 reset();ride(60,0);ride(150,1);
 const right=ride(60,0,-1);
 reset();ride(60,0);
 const startTurn=ride(90,1,1);
 console.log(spec.style,{straight,left,released,stop,right,startTurn});
 if(!process.argv.includes('--report')){
  assert(straight[3]>7 && Math.abs(straight[0])<.1);
  assert(left[4]>.25 && left[5]<-.1 && right[4]<-.25 && right[5]>.1);
  assert(Math.abs(released[6])<.08 && Math.abs(released[5])<.12);
  assert(Math.abs(stop[3])<.2);
  assert(startTurn[4]>.25 && startTurn[4]<1.7);
 }
 bike.dispose();world.free();
}
