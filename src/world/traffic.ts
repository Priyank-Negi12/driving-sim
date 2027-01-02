import type {Manifest} from './chunkFormat';
import {trafficMix} from './indianTraffic';

type Segment={m:Manifest,seed:number,start:number,end:number};
import type {trafficMotion} from './trafficContact';
type Emit=(kind:number,x:number,y:number,z:number,yaw:number,pitch:number,id:string,speed:number,kick:number,lift:number,tilt:number,braking:boolean,crush:number)=>void;

// Town crossings alternate directions on a timetable shared by the room.
const cycle=72,red=20,brakeTime=1.8,pullAway=2;
type Crossing={index:number,phase:number};

function crossingDelay(crossings:Crossing[],dir:number,slot:number,time:number,interval:number,rate:number){
  let lost=0,brake=false;
  const headway=7*interval/rate;
  for(const {index,phase} of crossings){
    const gap=(index-slot)*dir;
    if(gap>rate*brakeTime||gap< -rate*65)continue;
    const arrival=time+gap/rate;
    const phaseStart=phase+(dir>0?0:cycle/2);
    const start=phaseStart+cycle*Math.floor((arrival-phaseStart)/cycle);
    const elapsed=arrival-start;
    // Keep about 12 metres between vehicle centres in a stopped queue.
    const rank=Math.floor(elapsed/headway);
    const standstill=arrival-rank*3/rate;
    const release=start+red+rank*1.65;
    if(standstill+brakeTime/2>=release||time<standstill-brakeTime/2)continue;
    const t=time-standstill;
    const depart=time-release;
    const hold=release-standstill;
    let delay;
    if(t<brakeTime/2)delay=(t+brakeTime/2)**2/(2*brakeTime);
    else if(depart<=0)delay=t;
    else if(depart<pullAway)delay=hold+depart-depart**2/(2*pullAway);
    else{
      const progress=Math.min(1,(depart-pullAway)/26);
      delay=(hold+pullAway/2)*(1-progress*progress*(3-2*progress));
    }
    if(delay*rate>lost){lost=delay*rate;brake=depart<=0}
  }
  return {lost,brake};
}

// Every client evaluates the same lane timetable from the server clock.
// The viewer position only culls distant instances, even at a route junction.
export function trafficSchedule(maps:Manifest[],motion?:ReturnType<typeof trafficMotion>,events?:ReturnType<typeof import("./encounters").encounters>){
  const cells=new Map<number,Segment[]>();
  const cell=(x:number)=>Math.floor(x/256);
  const crossings=maps.map((m,seed)=>{
    const stops:Crossing[]=[];
    for(const {name,roadIndex} of m.landmarks){
      if(/\bLa$|Pass|Lake|Tunnel|Bridge|Plains|Loops|Glacier|View Point/i.test(name))continue;
      if(roadIndex<45||roadIndex>m.road.length-45)continue;
      if(stops.some(stop=>Math.abs(stop.index-roadIndex)<170))continue;
      stops.push({index:roadIndex,phase:(seed*11+roadIndex*3)%cycle});
    }
    return stops;
  });
  maps.forEach((m,seed)=>{
    let block:Segment|undefined,last=Infinity;
    for(let k=1;k<m.road.length-2;k++){
      const [x,,z]=m.road[k],id=cell(x)*10000+cell(z);
      if(block && id===last){block.end=k;continue;}
      block={m,seed,start:k,end:k};last=id;
      if(!cells.has(id))cells.set(id,[]);
      cells.get(id)!.push(block);
    }
  });
  return (seconds:number,x:number,z:number,emit:Emit,radius=220)=>{
    const reach=radius+(events?.busy?680:350);
    for(let i=cell(x-reach);i<=cell(x+reach);i++)
      for(let j=cell(z-reach);j<=cell(z+reach);j++){
        const segments=cells.get(i*10000+j);
        if(!segments)continue;
        for(const {m,seed,start,end} of segments)for(const dir of [-1,1]){
          const rate=dir>0?2.35:2.8;
          const phase=seconds*dir*rate+(dir>0?6:13)+seed*1.43;
          for(let n=Math.ceil((start-phase)/7);n*7+phase<end+1;n++){
            const s=n*7+phase,k=Math.floor(s);
            if(k<start||k>end)continue;
            const interval=m.biome==='plains'?2:m.biome==='forest'?4:7;
            if(n%interval)continue;
            const id=seed+":"+dir+":"+n;
            function state(slot:number,time:number){
              const crossing=crossingDelay(crossings[seed],dir,slot,time,interval,rate);
              const event=events?.delay(m,dir,slot,time,interval);
              const queue=event&&event.lost>crossing.lost?event:crossing;
              const shift=motion?.offset(id,time);
              const along=(shift?.along??0)/4;
              const offset=queue.lost>0?Math.min(along,-queue.lost):along;
              return {index:slot+dir*offset,braking:queue.brake||shift?.braking||false,shift,offset};
            }
            const current=state(s,seconds),shift=current.shift;
            const at=Math.max(0,Math.min(m.road.length-1.001,current.index));
            const row=Math.floor(at),a=m.road[row],b=m.road[row+1],t=at-row;
            const lane=dir*(1.83+(shift?.side??0));
            const dx=b[0]-a[0],dz=b[2]-a[2],yaw=Math.atan2(dx,dz);
            const px=a[0]+dx*t+Math.cos(yaw)*lane,pz=a[2]+dz*t-Math.sin(yaw)*lane;
            if((px-x)**2+(pz-z)**2>radius**2)continue;
            // A trip keeps its identity through every landmark boundary.
            const mix=trafficMix(m,Math.abs(n*97+seed*31)%m.road.length);
            const type=mix[Math.abs(n*31+dir*7+Math.floor(n/3)+seed)%mix.length];
            // Use actual lane movement for contacts, including a stationary queue.
            const step=.025;
            const previous=current.offset?state(s-dir*rate*step,seconds-step).index:s-dir*rate*step;
            const speed=Math.max(0,(current.index-previous)*dir/step)*Math.hypot(dx,dz);
            emit(type,px,a[1]+(b[1]-a[1])*t,pz,yaw+(dir<0?Math.PI:0)+(shift?.yaw??0),-Math.atan2(b[1]-a[1],4)*dir,id,speed,shift?.roll??0,shift?.lift??0,shift?.tilt??0,current.braking,shift?.crush??0);
          }
        }
      }
  };
}
