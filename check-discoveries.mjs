import assert from 'node:assert/strict';
import {advanceDiscoveries,candidates,parking,parkingPose,rollUfo,startDiscovery,strike} from './explore.mjs';

const map={name:'test',landmarks:[],road:Array.from({length:500},(_,i)=>[10,0,i*5])};
const seed=71;
const events=[];
function visit(kind,id,vehicle,now=0){
  const site=candidates(map,seed,kind).next().value;
  const slot=parking.find(s=>s.vehicle===vehicle);
  const {x,z}=slot?parkingPose(site,slot):site;
  startDiscovery(events,map,seed,{kind,vehicle,i:site.i,sign:site.sign},id,[x,.65,z],0,now);
  return [x,.65,z];
}
for(const kind of [2,3])assert.equal(candidates(map,seed,kind).next().done,true);
visit(0,1,0);
visit(0,2,0);
visit(0,2,2);
visit(4,3,1);
assert.deepEqual(events.map(e=>e.vehicle),[0,2,1]);
const drivers=[1,2,3,4,5].map(id=>({id,route:'test',pos:[id,1,0]}));
rollUfo(events,1,1,drivers,()=>.0001);
assert.equal(events.length,3);
const draws=[0,.9];
rollUfo(events,1,1,drivers,()=>draws.shift());
rollUfo(events,2,1,drivers,()=>0);
assert.equal(events.length,4);
const ship=events[3];
assert.deepEqual(ship.members,[5]);
advanceDiscoveries(events,3,()=>[9,2,7]);
advanceDiscoveries(events,5,()=>[15,2,8]);
assert.deepEqual([ship.x,ship.y,ship.z],[9,2,7]);
advanceDiscoveries(events,50,()=>null);
assert.equal(events.length,0);
const pos=visit(5,1);
visit(5,2,undefined,3);
visit(5,3,undefined,7);
assert.deepEqual(events[0].members,[1,2]);
for(let k=0;k<10;k++){
  strike(events,1,k+6.5,pos);
  strike(events,1,k+6.51,pos);
  strike(events,2,k+6.72,pos);
}
advanceDiscoveries(events,16,()=>pos);
assert.deepEqual(events[0].scores,{1:20,2:10});
assert.equal(events[0].result,'finished');
advanceDiscoveries(events,32,()=>pos);
const target=visit(1,4,undefined,33);
advanceDiscoveries(events,35,()=>target);
assert.equal(events[0].result,'caught');
console.log('Parking, rare abductions, dhol scoring and yeti passed.');
