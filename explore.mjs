// Candidate order must match on the server and every terrain client.
export function* candidates(m,seed,kind){
  if(![0,1,4,5].includes(kind))return;
  if(kind===1&&m.biome==='plains')return;
  let state=seed^Array.from(m.name).reduce((a,c)=>Math.imul(a^c.charCodeAt(0),16777619),2166136261)^kind;
  function random(){
    state=(Math.imul(state,1664525)+1013904223)|0;
    return (state>>>0)/4294967296;
  }
  const start=Math.floor((m.road.length-40)*(kind+.2+.5*random())/6)+20;
  for(let attempt=0;attempt<48;attempt++){
    const i=start+Math.ceil(attempt/2)*(attempt%2?-5:5);
    if(i<2||i>=m.road.length-2||m.landmarks.some(l=>Math.abs(l.roadIndex-i)<25))continue;
    const first=random()<.5?1:-1;
    const a=m.road[i-1],b=m.road[i+1];
    for(const sign of [first,-first]){
      const distance=16+random()*10;
      const yaw=Math.atan2(b[0]-a[0],b[2]-a[2])-sign*Math.PI/2;
      const [cx,y,cz]=m.road[i];
      yield {i,sign,distance,yaw,x:cx-Math.sin(yaw)*distance,y,z:cz-Math.cos(yaw)*distance};
    }
  }
}

// Shared parking offsets in local site coordinates. The vehicle index doubles as its slot ID.
export const parking=[
  {kind:0,vehicle:0,x:-1.25,z:.35,yaw:.27,color:0xc17a43},
  {kind:0,vehicle:2,x:1.32,z:-.85,yaw:-.22,color:0x597871},
  {kind:4,vehicle:1,x:0,z:2.35,yaw:0,color:0xa93135}
];
export function parkingPose(site,slot){
  const c=Math.cos(site.yaw),s=Math.sin(site.yaw);
  return {x:site.x+slot.x*c+slot.z*s,z:site.z+slot.z*c-slot.x*s,yaw:site.yaw+slot.yaw};
}

// Memoryless hazard per active room, independent of frame rate and party size.
export function rollUfo(events,now,dt,drivers,random=Math.random){
  if(dt<=0||random()>=-Math.expm1(-Math.min(dt,1)/36000)||events.some(e=>e.kind===3))return;
  const pool=drivers.filter(d=>!events.some(e=>e.members.includes(d.id)));
  if(!pool.length)return;
  const {id,route,pos:[x,y,z]}=pool[Math.floor(random()*pool.length)];
  events.push({route,kind:3,i:-1,sign:0,start:now,end:now+22,members:[id],x,y,z,result:'',last:now});
}

export function strike(events,id,now,pos){
  const e=events.find(e=>e.kind===5&&e.members.includes(id));
  if(!e||Math.hypot(pos[0]-e.x,pos[2]-e.z)>18)return;
  const elapsed=now-e.start-6,beat=Math.floor(elapsed);
  if(beat<0||beat>=10||e.beats[id]===beat)return;
  e.beats[id]=beat;
  const error=Math.abs(elapsed-beat-.5);
  e.hits[id]=error<.15?2:error<.31?1:0;
  e.scores[id]+=e.hits[id];
}

export function startDiscovery(events,m,seed,request,id,pos,speed,now){
  const {kind,i,sign}=request;
  if(!m||!Number.isInteger(kind)||kind<0||kind>5||Math.abs(speed)>1.6)return;
  if(events.some(e=>e.members.includes(id)&&now<e.end))return;
  const vehicle=request.vehicle??(kind===0?0:1);
  const slot=parking.find(s=>s.kind===kind&&s.vehicle===vehicle);
  if((kind===0||kind===4)&&!slot)return;
  for(const site of candidates(m,seed,kind)){
    if(site.i!==i||site.sign!==sign)continue;
    const target=slot?parkingPose(site,slot):site;
    if(Math.hypot(target.x-pos[0],target.z-pos[2])>10||Math.abs(site.y-pos[1])>7)return;
    const existing=events.find(e=>e.route===m.name&&e.kind===kind&&(!slot||e.vehicle===vehicle)&&e.end>now);
    if(existing&&kind===5){
      if(now-existing.start<6&&!existing.members.includes(id)){existing.members.push(id);existing.scores[id]=0;}
      return;
    }
    if(existing)return;
    const duration=[24,20,0,0,45,31][kind];
    events.push({route:m.name,kind,i,sign,start:now,end:now+duration,
      ...(slot?{vehicle,yaw:target.yaw}:{}),
      ...(kind===5?{scores:{[id]:0},hits:{},beats:{}}:{}),
      members:[id],x:target.x,y:pos[1],z:target.z,result:'',last:now});
    return;
  }
}

export function advanceDiscoveries(events,now,position){
  for(let j=events.length-1;j>=0;j--){
    const e=events[j],age=now-e.start;
    if(now>=e.end){events.splice(j,1);continue}
    const dt=Math.min(.25,Math.max(0,now-e.last));
    e.last=now;
    // Release the driver after the handoff. The empty parking spot keeps its own respawn timer.
    if(e.vehicle!==undefined&&age>=7)e.members.length=0;
    if(e.result)continue;
    if(e.kind===3){
      const p=position(e.members[0]);
      if(!p){events.splice(j,1);continue}
      if(age<3)[e.x,e.y,e.z]=p;
    }
    if(e.kind===1){
      const p=position(e.members[0]);
      if(!p){events.splice(j,1);continue}
      const dx=p[0]-e.x,dz=p[2]-e.z,d=Math.hypot(dx,dz);
      if(d>.1)e.yaw=Math.atan2(dx,dz);
      if(d>65||age>=12)e.result='escaped';
      else if(age>1.8){
        const t=Math.min(1,dt*8/Math.max(.01,d));
        e.x+=dx*t;e.z+=dz*t;e.y+=(p[1]-e.y)*t;
        if(d<2.6)e.result='caught';
      }
    }
    if(e.kind===5&&age>=6){
      e.members=e.members.filter(id=>{
        const p=position(id);
        return p&&Math.hypot(p[0]-e.x,p[2]-e.z)<18;
      });
      if(!e.members.length){events.splice(j,1);continue}
      if(age>=16)e.result='finished';
    }
  }
}
