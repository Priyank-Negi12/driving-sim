import {candidates,parking,parkingPose} from './explore.mjs';
import {readFileSync,existsSync} from 'node:fs';
import {WebSocket} from 'ws';
import {attachRooms} from './rooms.mjs';
import {createServer} from 'node:http';
import assert from 'node:assert/strict';
import {once} from 'node:events';
const server=createServer();
attachRooms(server);
server.listen(0,'127.0.0.1');
await once(server,'listening');
const clients=[];
async function join(room,name){
  const c=new WebSocket('ws://127.0.0.1:'+server.address().port+'/drive?room='+room+'&name='+name);
  clients.push(c);
  c.on('message',msg=>Object.assign(c,JSON.parse(msg)));
  await once(c,'open');
  return c;
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pose=[0,1,2,3,0,0,0,1,2,0,0,'leh_pangong',30];
try{
  const a=await join('ABC123','Alice'),b=await join('ABC123','Bob'),solo=await join('ZZZ999','Dev');
  a.send(JSON.stringify({ping:13}));
  a.send(JSON.stringify(pose));b.send(JSON.stringify([4,1,2,5,0,0,0,1,0,...pose.slice(9)]));
  await wait(220);
  assert.equal(a.ping,13);assert(Number.isFinite(a.clock));
  assert(a.hit[1]<0 && b.hit[1]>0 && !solo.hit);
  const recoil=['1:1:-42',a.clock/1000,5,.4,0,0,.2];
  a.send(JSON.stringify({recoil}));
  await wait(90);assert.deepEqual(b.recoil,recoil);assert(!solo.recoil);
  delete a.hit;delete b.hit;
  await wait(200);
  assert(!a.hit && !b.hit);
  assert.equal(a.drivers.length,2);assert.equal(b.drivers.length,2);assert.equal(solo.drivers.length,0);
  assert.equal(a.drivers.find(d=>d[1]==='Bob')[2][0],4);
  a.send('bad packet');await wait(70);
  a.send(JSON.stringify([2,99,...pose.slice(2)]));await wait(150);
  assert.equal(b.drivers.find(d=>d[1]==='Alice')[2][1],99);
  // Karu is shared by several routes. Restore while already driving a Porter.
  const packed='dist/data/network/manifest.json';
  const route=JSON.parse(readFileSync(existsSync(packed)?packed:'public/data/network/manifest.json','utf8')).find(m=>m.name==='leh_hemis');
  const site=candidates(route,a.roam.seed,0).next().value;
  const request={action:'discover',site:{route:route.name,i:site.i,sign:site.sign,kind:0}};
  a.send(JSON.stringify([0,site.x+7,site.y,site.z,0,0,0,1,0,0,0,'sarchu_leh',4000]));
  a.send(JSON.stringify(request));
  await wait(180);
  a.send(JSON.stringify(request));
  await wait(130);
  for(const peer of [a,b]){
    assert.equal(peer.roam.discoveries.length,1);
    assert.deepEqual(peer.roam.discoveries[0].members,[a.id]);
    assert.equal(peer.roam.discoveries[0].route,route.name);
  }
  assert.equal(solo.roam.discoveries.length,0);
  const taxi=parkingPose(site,parking.find(s=>s.vehicle===2));
  b.send(JSON.stringify([0,taxi.x,site.y,taxi.z,0,0,0,1,0,0,0,'leh_hemis',site.i]));
  b.send(JSON.stringify({...request,site:{...request.site,vehicle:2}}));
  await wait(180);
  for(const peer of [a,b])assert.deepEqual(peer.roam.discoveries.map(e=>[e.vehicle,...e.members]),[[0,a.id],[2,b.id]]);
  a.send(JSON.stringify([0,site.x+7,site.y,site.z,0,0,0,1,0,0,0,'sarchu_leh',4000,0,0,0,0,1]));
  await wait(160);
  const restored=b.drivers.find(d=>d[0]===a.id)[2];
  assert.equal(restored[0],0);
  assert.equal(restored[17],1);
  b.close();await wait(160);
  assert.equal(a.drivers.length,1);
  for(let n=1;n<=7;n++)await join('ABC123','rider'+n);
  const extra=await join('ABC123','extra');
  assert.equal((await once(extra,'close'))[0],4001);
  console.log('Room isolation, vehicle changes, position updates, leaving and 8-player limit passed.');
}finally{for(const client of clients)client.terminate();server.close();}
