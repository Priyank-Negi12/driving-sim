import {celebration} from './discoveries';
import {partyMusic} from './discoveryActions';
import {performers} from './procession';
import {baraatAudio} from './baraatAudio';
import * as T from 'three';
import sites from './sites.json';
import type {Manifest} from './chunkFormat';
import {roadPose} from './road';

const soloSeed=Math.floor(Math.random()*2147483647);
function random(key:number){
  key=Math.imul(key^(key>>>16),0x7feb352d);
  key=Math.imul(key^(key>>>15),0x846ca68b);
  return ((key^(key>>>16))>>>0)/4294967296;
}
type Incident={m:Manifest,seed:number,index:number,kind:number,start:number};
const labels=['Wedding procession','Stalled bus','Yak crossing','Wide truck / give way','Goat herd','Road repairs','Festival parade'];
const durations=[64,42,36,38,46,52,56];
export function encounters(scene:T.Scene,maps:Manifest[]){
  const chunks=new Map<string,Incident[]>();
  maps.forEach((m,seed)=>{
    for(const [index,kind] of sites[m.name as keyof typeof sites].sites){
      const [x,,z]=m.road[index],key=Math.floor(x/256)+','+Math.floor(z/256);
      if(!chunks.has(key))chunks.set(key,[]);
      chunks.get(key)!.push({m,seed,index,kind,start:0});
    }
  });
  const pieces=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshLambertMaterial(),1600);
  pieces.count=0;pieces.frustumCulled=false;scene.add(pieces);
  const part=new T.Object3D(),base=new T.Object3D(),color=new T.Color();
  const shapes=new T.InstancedMesh(new T.IcosahedronGeometry(.5,0),pieces.material,1600);
  shapes.count=0;shapes.frustumCulled=false;scene.add(shapes);
  const music=baraatAudio();
  function shape(mesh:T.InstancedMesh){
    return (x:number,y:number,z:number,w:number,h:number,l:number,c:number,angle=0,pitch=0)=>{
    if(mesh.count>=1600)return;
    part.position.set(x,y,z);part.rotation.set(pitch,0,angle);part.scale.set(w,h,l);part.updateMatrix();
    part.matrix.premultiply(base.matrix);mesh.setMatrixAt(mesh.count,part.matrix);
    mesh.setColorAt(mesh.count++,color.setHex(c));
  }
  }
  const box=shape(pieces),round=shape(shapes),{animal,guest}=performers(box,round);
  const active:Incident[]=[];
  let notice='';
  const banner=document.createElement('div');
  banner.style.cssText='position:fixed;top:24%;left:50%;transform:translateX(-50%);color:#ffe4b2;background:#172830e8;padding:6px 12px;border-radius:8px;font:600 13px system-ui;pointer-events:none';
  banner.hidden=true;document.body.append(banner);
  function update(time:number,x:number,z:number,vehicle:(type:number,obj:T.Object3D,id:string)=>void,session=soloSeed){
    active.length=0;pieces.count=shapes.count=0;
    let volume=0,track=0;
    let best=180,text='';
    for(let u=Math.floor((x-460)/256);u<=Math.floor((x+460)/256);u++)
    for(let v=Math.floor((z-460)/256);v<=Math.floor((z+460)/256);v++){
      for(const spot of chunks.get(u+','+v)??[]){
        const {m,index,seed}=spot;
        const at=m.road[index],dist=Math.hypot(x-at[0],z-at[2]);
        if(dist>450)continue;
        // Each site reserves enough time for its longest queue to disperse.
        const period=[200,170,128,136][spot.kind];
        const key=session^Math.imul(index,7919)^Math.imul(seed,104729);
        const phase=random(key)*period;
        const window=Math.floor((time+phase)/period);
        let start=0,kind=-1;
        for(let n=window;n>=window-1;n--){
          const draw=key^Math.imul(n,0x9e3779b1);
          start=n*period-phase+random(draw^31)*50;
          if(time<start||time-start>period-50)continue;
          // Shared quiet or busy stretches with independent site rolls.
          const activity=random(session^Math.imul(Math.floor(start/1200),123457)^73)**3;
          if(random(draw^97)>= (.002+.96*activity)*(spot.kind===1?.55:1))continue;
          const pick=random(draw^137);
          kind=spot.kind===0?(pick<.62?0:pick<.91?6:1):
            spot.kind===1?(pick<.38?1:pick<.68&&m.biome==='plains'?4:5):
            pick<.18?1:spot.kind;
          if(time-start>durations[kind]*2+18){kind=-1;continue}
          break;
        }
        if(kind<0)continue;
        const t=time-start;
        active.push({m,index,kind,start,seed});
        const duration=durations[kind];
        if(t>duration||dist>300)continue;
        if(dist<best){best=dist;text=labels[kind]+' / '+Math.round(dist)+' m'}
        const edge=Math.min(1,t/4,(duration-t)/4);
        const parade=kind===0||kind===6;
        const side=(kind===3?.54:1.76)+(1-edge)*3.6;
        const along=(t-duration/2)*(kind===3?.68:parade?.34:0);
        // Anchor each row separately to follow sloping and curving roads.
        function place(offset=0,lane=side,turn=0,size=1){
          const row=Math.max(0,Math.min(m.road.length-1.001,index+(along+offset)/4));
          const k=Math.floor(row),a=roadPose(m.road,k),b=roadPose(m.road,k+1);
          const yaw=a.yaw+Math.atan2(Math.sin(b.yaw-a.yaw),Math.cos(b.yaw-a.yaw))*(row-k);
          base.position.set(a.x+(b.x-a.x)*(row-k)+lane*Math.cos(yaw),a.y+(b.y-a.y)*(row-k),a.z+(b.z-a.z)*(row-k)-lane*Math.sin(yaw));
          base.rotation.set(-Math.atan2(b.y-a.y,4),yaw+turn,0,'YXZ');
          base.scale.setScalar(size);base.updateMatrix();
        }
        place();
        if(kind===1||kind===3||parade){
          vehicle(kind===1?6:kind===3?5:4,base,seed+':1:'+(900000000+index));
        }
        if(parade){
          for(let n=0;n<13;n++)round((n-6)*.095,1.48+.07*Math.cos(n),0,.15,.16,.22,n%2?0xffb11c:0xff3866);
          {
            place(4);
            if(kind===0)animal(t,'horse');
            const loud=edge*Math.max(0,1-Math.hypot(x-base.position.x,z-base.position.z)/110)**2;
            if(loud>volume){volume=loud;track=start}
          }
          for(let n=0;n<(dist<90?18:8);n++){
            const d=n%2?1:-1;
            place((kind===0?6:3)+Math.floor(n/2)*1.27,side+d*(.76+.1*Math.sin(t*3+n)),-d*(.4+.22*Math.sin(t*4+n)));
            guest(t,n,n<2?'drum':'dance');
            if(kind===6&&n%3===0){
              box(.39,1.42,0,.045,2.6,.045,0x633114);
              for(let j=0;j<6;j++)box(.39+j*.105,2.49,.085*Math.sin(j+t*6),.12,.44,.06,n%2?0xff9d16:0xe42565);
            }
          }
          if(dist<80)for(let n=0;n<36;n++){
            place(5+n%10,side+1.4*Math.sin(n*34+t));
            box(0,3.4-((n*.75+t*1.4)%3.3),0,.085,.035,.09,n%2?0xff3977:0xffcb35,t*6+n);
          }
        }else if(kind===2||kind===4){
          const count=kind===2?3:12;
          for(let n=0;n<count;n++){
            const progress=Math.min(1,Math.max(0,(t-n*duration*.63/(count-1))/(duration*.37)));
            if(progress<=0||progress>=1)continue;
            place((n%3-1)*1.62,6-12*progress,-Math.PI/2,kind===2?1:.52);
            animal(t,kind===2?'yak':'goat',n);
          }
        }else if(kind===5){
          for(let n=0;n<9;n++){
            place(n*1.5-6,side-1);
            box(0,.05,0,.38,.1,.38,0x222222);
            for(let j=0;j<4;j++)box(0,.16+j*.13,0,.28-j*.055,.13,.28,j===2?0xffffff:0xff6916);
          }
          for(let n=0;n<3;n++){
            place(n*4-5,side+.3,Math.PI);
            guest(t,n,'worker');
            if(n)box(.25,.55,.31,.06,1.15,.06,0x423731,0,.32*Math.sin(t*5));
          }
        }else{
          if(Math.floor(t*3)%2)for(const d of [-1,1])box(d*.76,.76,-2.97,.18,.17,.11,0xff9711);
          if(kind===1){
            for(let j=0;j<7;j++){
              const f=(j/7+t*.41)%1;
              round(.4+.42*f*Math.sin(t+j),1.65+2*f,-2.87,.58*f,.6*f,.52*f,0x747271);
            }
            place(-4,side,Math.PI);guest(t,1,'worker');
            for(let n=0;n<4;n++){place(n*1.1-2,side+1.6,.7*n);guest(t,n,'waiting')}
          }else{
            for(const d of [-1,1])box(d*1.05,1.6,-.76,.22,.17,3.5,0xffb72d);
            place(5,side+.6,0);guest(t,1,'worker');
          }
        }
      }
    }
    if(celebration){
      const {x,y,z,phase}=celebration;
      base.scale.setScalar(.88);
      for(let n=0;n<10;n++){
        const angle=phase*.45+n*Math.PI/5;
        const radius=n===0?1.5:3.4;
        base.position.set(x+radius*Math.cos(angle),y,z+radius*Math.sin(angle));
        base.rotation.set(0,n===0?-angle:-angle-Math.PI/2,0);
        base.updateMatrix();
        if(n===0)animal(phase,'horse');
        else guest(phase,n,n<3?'drum':'dance');
      }
    }
    if(partyMusic&&partyMusic.volume>volume)music(time,partyMusic.start,partyMusic.volume);
    else music(time,track,volume);
    if(shapes.count){shapes.instanceMatrix.needsUpdate=true;shapes.instanceColor!.needsUpdate=true}
    if(text!==notice){notice=text;banner.hidden=!text;banner.textContent=text}
    if(pieces.count){pieces.instanceMatrix.needsUpdate=true;pieces.instanceColor!.needsUpdate=true}
  }
  // Compute each follower's stopping point from its original timetable slot.
  // Ease into the queue, release in sequence, then recover the lost distance.
  function delay(m:Manifest,dir:number,s:number,time:number,interval:number){
    const rate=dir>0?2.35:2.8;
    let lost=0,brake=false;
    for(const e of active){
      if(e.m!==m||dir<0&&![2,3,4].includes(e.kind))continue;
      const t=time-e.start;
      const gap=(e.index-s)*dir+rate*t;
      const duration=durations[e.kind];
      const limit=e.kind===3?7:e.kind===0||e.kind===6?5:4;
      if(gap<limit||gap>rate*(duration+1)+limit)continue;
      const rank=Math.floor((gap-limit)/(7*interval));
      const arrival=(gap-limit-rank*2.6)/rate;
      const release=duration-1+rank*.95;
      if(arrival>=release-1||t<arrival-1)continue;
      const wait=release-arrival;
      const recovery=Math.min(1,Math.max(0,(t-release)/Math.max(12,wait)));
      const held=t<arrival+1?(t-arrival+1)**2/4:t<=release?t-arrival:wait*(1-recovery*recovery*(3-2*recovery));
      if(held>0){lost=Math.max(lost,held*rate);brake ||= t<=release}
    }
    return {lost,brake};
  }
  return {update,delay,get busy(){return active.length>0}};
}
