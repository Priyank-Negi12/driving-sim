import type {Manifest} from './chunkFormat';
import {trafficMix} from './indianTraffic';

type Segment={m:Manifest,seed:number,start:number,end:number};
import type {trafficMotion} from './trafficContact';
type Emit=(kind:number,x:number,y:number,z:number,yaw:number,pitch:number,id:string,speed:number,kick:number,lift:number,tilt:number,braking:boolean,crush:number)=>void;

// Every client evaluates the same lane timetable from the server clock.
// The viewer position only culls distant instances, even at a route junction.
export function trafficSchedule(maps:Manifest[],motion?:ReturnType<typeof trafficMotion>,events?:ReturnType<typeof import("./encounters").encounters>){
  const cells=new Map<number,Segment[]>();
  const cell=(x:number)=>Math.floor(x/256);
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
    const reach=radius+(events?.busy?680:motion?.queued?215:20);
    for(let i=cell(x-reach);i<=cell(x+reach);i++)
      for(let j=cell(z-reach);j<=cell(z+reach);j++){
        const segments=cells.get(i*10000+j);
        if(!segments)continue;
        for(const {m,seed,start,end} of segments)for(const dir of [-1,1]){
          const phase=seconds*(dir>0?2.35:-2.8)+(dir>0?6:13)+seed*1.43;
          for(let n=Math.ceil((start-phase)/7);n*7+phase<end+1;n++){
            const s=n*7+phase,k=Math.floor(s);
            if(k<start||k>end)continue;
            const interval=m.biome==='plains'?2:m.biome==='forest'?4:7;
            if(n%interval)continue;
            const queue=events?.delay(m,dir,s,seconds,interval);
            const id=seed+":"+dir+":"+n;
            const shift=motion?.offset(id,seconds);
            const at=Math.max(0,Math.min(m.road.length-1.001,s+dir*((shift?.along??0)/4-(queue?.lost??0))));
            const row=Math.floor(at),a=m.road[row],b=m.road[row+1],t=at-row;
            const lane=dir*(1.83+(shift?.side??0));
            const dx=b[0]-a[0],dz=b[2]-a[2],yaw=Math.atan2(dx,dz);
            const px=a[0]+dx*t+Math.cos(yaw)*lane,pz=a[2]+dz*t-Math.sin(yaw)*lane;
            if((px-x)**2+(pz-z)**2>radius**2)continue;
            // A trip keeps its identity through every landmark boundary.
            const mix=trafficMix(m,Math.abs(n*97+seed*31)%m.road.length);
            const type=mix[Math.abs(n*31+dir*7+Math.floor(n/3)+seed)%mix.length];
            emit(type,px,a[1]+(b[1]-a[1])*t,pz,yaw+(dir<0?Math.PI:0)+(shift?.yaw??0),-Math.atan2(b[1]-a[1],4)*dir,id,Math.hypot(dx,dz)*(dir>0?2.35:2.8),shift?.roll??0,shift?.lift??0,shift?.tilt??0,queue?.brake||shift?.braking||false,shift?.crush??0);
          }
        }
      }
  };
}
