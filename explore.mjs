// Candidate order must match on the server and every terrain client.
export function* candidates(m,seed,kind){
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
      const distance=kind===2?26:16+random()*10;
      const yaw=Math.atan2(b[0]-a[0],b[2]-a[2])-sign*Math.PI/2;
      const [cx,y,cz]=m.road[i];
      yield {i,sign,distance,yaw,x:cx-Math.sin(yaw)*distance,y,z:cz-Math.cos(yaw)*distance};
    }
  }
}

export function destination(m,i){
  const next=m.landmarks.filter(l=>l.roadIndex>i+90).sort((a,b)=>a.roadIndex-b.roadIndex)[0];
  return {index:Math.min(next?.roadIndex??i+300,m.road.length-10),name:next?.name??'scenic exit'};
}

export function startDiscovery(events,m,seed,request,id,pos,speed,now){
  const {kind,i,sign}=request;
  if(!m||!Number.isInteger(kind)||kind<0||kind>5||Math.abs(speed)>1.6)return;
  if(events.some(e=>e.members.includes(id)&&now<e.end))return;
  for(const site of candidates(m,seed,kind)){
    if(site.i!==i||site.sign!==sign)continue;
    if(Math.hypot(site.x-pos[0],site.z-pos[2])>10||Math.abs(site.y-pos[1])>7)return;
    const existing=events.find(e=>e.route===m.name&&e.kind===kind&&e.end>now);
    if(existing&&kind===5){
      if(now-existing.start<6&&!existing.members.includes(id))existing.members.push(id);
      return;
    }
    if(existing&&kind!==2&&kind!==4)return;
    const duration=[24,20,4,19,45,30][kind];
    events.push({route:m.name,kind,i,sign,start:now,end:now+duration,
      members:[id],x:site.x,y:pos[1],z:site.z,result:'',last:now});
    return;
  }
}

export function advanceDiscoveries(events,now,position){
  for(let j=events.length-1;j>=0;j--){
    const e=events[j],age=now-e.start;
    if(now>=e.end){events.splice(j,1);continue}
    const dt=Math.min(.25,Math.max(0,now-e.last));
    e.last=now;
    if(e.result)continue;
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
      if(age>=15)e.result='celebrate';
    }
  }
}
