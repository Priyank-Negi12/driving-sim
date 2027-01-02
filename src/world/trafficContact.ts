import {contact} from '../../contacts.mjs';
import {VEHICLES} from '../vehicles/specs';
import type {Car} from '../vehicles/car';
import type {InstancedMesh} from 'three';

// ID, server seconds, longitudinal and lateral change of velocity,
// longitudinal and lateral separation, and angular velocity change.
export type Recoil=[string,number,number,number,number,number,number,number?,number?];
export function trafficMotion(spacing:number[]=[]){
  const effects=new Map<string,Recoil[]>();
  // A queue is expressed in road distance so it follows bends and grades.
  // Each follower closes part of the 28 m headway, brakes, then pulls away.
  const stops=new Map<string,{start:number,until:number,rank:number,rate:number}>();
  function brake(id:string,time:number,hold=false){
    const [route,dir,n]=id.split(':').map(Number);
    if(!Number.isFinite(n))return;
    const rate=dir===1?9.4:11.2;
    const interval=spacing[route]??1;
    const step=(28*interval-11)/rate;
    for(let rank=0;rank<17;rank++){
      const key=route+':'+dir+':'+(n-dir*rank*interval);
      const old=stops.get(key);
      if(hold&&old){
        old.until=Math.min(old.start+15,Math.max(old.until,time+2+rank*.6));
        continue;
      }
      const start=time+rank*step;
      const until=time+6.2+rank*.65;
      if(until<start+.55&&!hold)break;
      if(hold&&!old){
        const leader=stops.get(id);
        if(!leader)break;
        const begin=leader.start+rank*step;
        const release=leader.until+rank*.65;
        if(release<begin+.55)break;
        stops.set(key,{start:begin,until:release,rank,rate});continue;
      }
      if(!old||old.until<time)stops.set(key,{start,until,rank,rate});
    }
  }
  let send=(e:Recoil)=>{};
  function receive(e:Recoil){
    if(e[7]===-2){brake(e[0],e[1]);return;}
    if(e[7]===-1){brake(e[0],e[1],true);return;}
    brake(e[0],e[1]);
    const hits=effects.get(e[0])??[];
    hits.push(e);
    effects.set(e[0],hits.slice(-8));
  }
  function offset(id:string,now:number){
    const hits=effects.get(id);
    const stop=stops.get(id);
    if(!hits&&!stop)return;
    let along=0,side=0,yaw=0,roll=0,lift=0,tilt=0,delay=0,crush=0,braking=false;
    if(stop&&now>stop.start){
      const t=now-stop.start,slow=stop.rank?.95:.42;
      const release=Math.max(0,now-stop.until);
      const ramp=Math.min(release,1.6);
      const lost=t<slow?t*t/(2*slow):t-slow/2;
      const catchup=Math.max(0,release-1.6);
      delay=stop.rate*Math.max(0,lost-ramp*ramp/3.2-catchup*1.5);
      braking=now<stop.until;
    }
    for(const [,time,dv,ds,p,q,w,launch=0,damage=0] of hits??[]){
      const t=Math.max(0,now-time);
      crush=Math.max(crush,damage*Math.min(1,Math.max(0,10-t)));
      if(t>=4)continue;
      const duration=2*launch/9.81;
      if(t<duration){
        lift=Math.max(lift,t*(launch-4.905*t));
        tilt=Math.sin(Math.PI*t/duration)*Math.min(1.1,launch*.11);
        roll+=(w<0?-1:1)*Math.sin(2*Math.PI*t/duration)*launch*.085;
      }
      // Critically damped tyre recovery. At t=0 the displacement is the
      // separation correction and its derivative is the impact velocity.
      along+=(p*(1+2*t)+dv*t)*Math.exp(-2*t);
      side+=(q*(1+3*t)+ds*t)*Math.exp(-3*t);
      yaw+=w*t*Math.exp(-2.65*t);
      roll+=Math.min(1,Math.hypot(dv,ds)/10)*Math.sin(15*t)*Math.exp(-4*t);
    }
    return {lift,tilt,crush,braking,along:Math.max(-12,Math.min(12,along))-delay,side:Math.max(-2.25,Math.min(2.25,side)),
      yaw:Math.max(-.8,Math.min(.8,yaw)),roll};
  }
  return {receive,offset,get queued(){return stops.size>0;},
    blocked(id:string,now:number,approach=false){
      const s=stops.get(id);
      if(approach&&!s){
        const e:Recoil=[id,now,0,0,0,0,0,-2];receive(e);send(e);return;
      }
      if(s&&s.rank===0&&now>s.until-.85&&now<s.until&&now<s.start+14){
        const e:Recoil=[id,now,0,0,0,0,0,-1];receive(e);send(e);
      }
    },
    emit(e:Recoil){receive(e);send(e);},
    broadcast(fn:(e:Recoil)=>void){send=fn;},
    prune(now:number){for(const [key,s] of stops)if(now-s.start>48||s.start>now+24)stops.delete(key);for(const [key,hits] of effects)if(hits.every(h=>now-h[1]>10||h[1]>now+1))effects.delete(key);}};
}

// Only cars submitted for drawing can trigger contact. Discard history on
// teleports, time corrections, newly streamed vehicles and tab suspension.
export function trafficContact(fleet:InstancedMesh[],motion=trafficMotion()){
  const sizes=fleet.map((mesh,type)=>{
    mesh.geometry.computeBoundingBox();
    const b=mesh.geometry.boundingBox!;
    return [(b.max.x-b.min.x)*.44,(b.max.z-b.min.z)*.49,[1200,1400,1850,570,1800,4100,5200][type]];
  });
  type Entry={time:number,yaw:number,pose:number[],frame:number,hit:number,force:number};
  const seen=new Map<string,Entry>();
  let frame=0,prior:number[]|undefined,player:number[],time=0,impact=-10;
  let car:Car,ready=false;
  const passes=new Map<string,{frame:number,close:boolean,alongside:boolean}>();
  const scored=new Set<string>();
  let combo=0,expiry=0,boost=0,record=0,serial=0,label='';
  function clear(){passes.clear();combo=boost=expiry=0;label=''}
  function begin(vehicle:Car,now:number){
    const p=vehicle.mesh.position,q=vehicle.mesh.quaternion;
    prior=player;
    player=[VEHICLES.indexOf(vehicle.spec),p.x,p.y,p.z,q.x,q.y,q.z,q.w,vehicle.speed,0,0,0,0,...(vehicle.motion??[])];
    ready=car===vehicle&&!!prior&&now>time&&now-time<.12&&
      Math.hypot(prior[1]-p.x,prior[3]-p.z)<.8+(now-time)*100;
    if(!ready){seen.clear();impact=-10;if(car!==vehicle||now<time||!prior||Math.hypot(prior[1]-p.x,prior[3]-p.z)>12)clear();else passes.clear()}
    if(vehicle.impactCount!==serial||vehicle.offRoad){clear();serial=vehicle.impactCount}
    if(now>expiry)combo=0;
    for(const [id,p] of passes)if(frame-p.frame>1)passes.delete(id);
    motion.prune(now);time=now;car=vehicle;frame++;
    if(frame%60===0)for(const [id,e] of seen)if(frame-e.frame>60)seen.delete(id);
  }
  function sample(id:string,type:number,x:number,y:number,z:number,yaw:number,speed:number){
    if((x-player[1])**2+(z-player[3])**2>16**2)return 0;
    const pose=[type,x,y+.6,z,0,Math.sin(yaw/2),0,Math.cos(yaw/2),speed];
    const dx=player[1]-x,dz=player[3]-z;
    const ahead=dx*Math.sin(yaw)+dz*Math.cos(yaw);
    const lateral=Math.abs(dx*Math.cos(yaw)-dz*Math.sin(yaw));
    const half=car.spec.halfSize;
    const height=Math.abs(player[2]-pose[2]);
    const forwardX=2*(player[4]*player[6]+player[7]*player[5]);
    const forwardZ=1-2*(player[4]**2+player[5]**2);
    const alignment=forwardX*Math.sin(yaw)+forwardZ*Math.cos(yaw);
    const clearance=sizes[type][1]+half.z*.8;
    if(ahead>0&&ahead<clearance+6&&height<1.1&&lateral<half.x*.8+sizes[type][0]+.15){
      const approach=speed>.1&&ready&&Math.abs(car.speed)<3&&ahead>clearance+.2;
      motion.blocked(id,time,approach);
    }
    const old=seen.get(id);
    if(old&&old.frame===frame-1&&time-old.time>.003){
      const dt=time-old.time;
      const da=yaw-old.yaw;
      pose.push(0,0,0,0,(x-old.pose[1])/dt,(z-old.pose[3])/dt,Math.atan2(Math.sin(da),Math.cos(da))/dt);
      if(Math.hypot(pose[13],pose[14])>90)pose.length=9;
    }
    const entry={time,yaw,pose,frame,hit:old?.hit??-10,force:old?.force??0};
    seen.set(id,entry);
    if(ready&&old&&old.frame===frame-1&&time-impact>.055&&time-entry.hit>.115&&
       Math.hypot(old.pose[1]-x,old.pose[3]-z)<3&&Math.abs(player[2]-pose[2])<.93){
      const pair=contact({state:player,previous:prior},{state:pose,previous:old.pose,shape:sizes[type]});
      if(pair){
        const [hit,other]=pair;
        const force=car.spec.heavy?Math.hypot(other[0],other[1]):Math.hypot(hit[0],hit[1]);
        // Persistent overlap is not a new crash. Do not shove a driver who is
        // stopped against a bumper, even while the queue is forming.
        if((time-entry.hit<2&&Math.abs(car.speed)<4)||force<.45)return 0;
        const s=Math.sin(yaw),c=Math.cos(yaw);
        car.receiveImpact(hit,player.slice(1,4));
        motion.emit([id,time,other[0]*s+other[1]*c,other[0]*c-other[1]*s,
          other[2]*s+other[3]*c,other[2]*c-other[3]*s,other[4],other[5],other[6]??0]);
        clear();impact=entry.hit=time;entry.force=Math.min(1,force/10);
      }
    }
    // Require a complete front-to-back pass on consecutive rendered frames.
    if(ready&&speed>0&&!car.offRoad&&car.speed>12&&height<1&&Math.abs(alignment)>.82&&
      time-impact>1&&time-entry.hit>2&&!scored.has(id)){
      const front=-dx*forwardX-dz*forwardZ;
      const gap=Math.abs(dx*forwardZ-dz*forwardX)-half.x*.8-sizes[type][0];
      if(front>clearance&&front<14)passes.set(id,{frame,close:false,alongside:false});
      const pass=passes.get(id);
      if(pass&&pass.frame>=frame-1){
        pass.frame=frame;
        if(Math.abs(front)<clearance){
          if(gap<.08||gap>2.8)passes.delete(id);
          else {pass.alongside=true;if(gap<1.2)pass.close=true}
        }
        if(front< -clearance){
          passes.delete(id);
          if(pass.alongside&&(pass.close||alignment>.82&&gap>.08&&gap<2.8)){
            if(scored.size>=256)scored.delete(scored.values().next().value!);
            scored.add(id);combo++;record=Math.max(record,combo);expiry=time+12;
            label=pass.close?'Near miss':'Clean overtake';
            if(combo%3===0)boost=time+4;
          }
        }
      }
    }else passes.delete(id);
    const age=time-entry.hit;
    return age<.85?entry.force*Math.sin(15*age)*Math.exp(-4*age):0;
  }
  return {begin,sample,clear,
    get streak(){return {combo,record,label,expiry,boost}},
    reset(){clear();record=0;scored.clear()}
  };
}
