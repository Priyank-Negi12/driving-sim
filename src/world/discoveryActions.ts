import type {Car} from '../vehicles/car';
import type {multiplayer} from '../multiplayer';
import type {Manifest,RouteData} from './chunkFormat';
import {VEHICLES} from '../vehicles/specs';
import {advanceDiscoveries,rollUfo,strike,startDiscovery,type Activity} from '../../explore.mjs';
import {discoveryWorld} from './discoveries';
import type {Scene} from 'three';

export let partyMusic:{start:number,volume:number}|undefined;
export type Handoff={vehicle:number,x:number,y:number,z:number,yaw:number};
const actions=['Restore & drive','Wake the yeti','','','Drive tuned','Join dhol challenge'];

export function exploration(scene:Scene,online:ReturnType<typeof multiplayer>,prepared:ReadonlyMap<Manifest,RouteData>){
  const draw=discoveryWorld(scene,prepared);
  const solo:Activity[]=[];
  let lastRoll=0,owner=0,applied='',requested=-Infinity,retried=false;
  let pendingSite:object|undefined;
  const route=(name:string)=>Array.from(prepared.keys()).find(m=>m.name===name);
  return (car:Car,disabled:boolean,messages:string[],stage:string)=>{
    const id=online.id,time=online.time,world=online.roam,p=car.mesh.position;
    if(owner!==id){owner=id;solo.length=0;requested=-Infinity;applied=''}
    if(!id){
      advanceDiscoveries(solo,time,()=>p.toArray());
      if(!disabled&&lastRoll&&!document.querySelector('dialog[open]'))
        rollUfo(solo,time,time-lastRoll,[{id:0,route:stage,pos:p.toArray()}]);
    }
    lastRoll=time;
    const events=id?world?.discoveries??[]:solo;
    const {near,distance}=draw(p,time,id?world?.seed:0,disabled,events);
    partyMusic=undefined;
    const ui:{label?:string,run?:()=>void,hold?:boolean,handoff?:Handoff,beatPhase?:number}={};
    if(disabled)return ui;
    for(const event of events){
      const age=time-event.start;
      if(event.kind===5&&age<16){
        const volume=1-Math.hypot(p.x-event.x,p.z-event.z)/65;
        if(volume>0&&volume>(partyMusic?.volume??0))partyMusic={start:event.start,volume};
      }
    }
    const rider=online.seat?.rider===id;
    const self=events.find(e=>e.members.includes(rider?online.seat!.driver:id)&&e.end>time);
    if(self){
      requested=-Infinity;
      const age=Math.max(0,time-self.start),remaining=Math.ceil(self.end-time);
      const key=self.route+'/'+self.kind+'/'+self.start;
      const first=applied!==key&&!rider;

      let status='';
      switch(self.kind){
        case 0:
        case 4:{
          const vehicle=self.vehicle??0,name=VEHICLES[vehicle].name;
          if(age<3){
            status=['Fitting wheels','Tuning engine','Starting '+name][Math.floor(age)]+' · '+Math.ceil(3-age)+'s';
            ui.hold=true;
          }else{
            if(first){
              ui.handoff={vehicle,x:self.x,y:self.y-.65,z:self.z,yaw:self.yaw??0};
              applied=key;
            }
            const garage=self.kind===4;
            status=name+(garage?' · +35% power · +15% grip':' · +45% power')+' · '+remaining+'s';
            if(!rider&&car.spec===VEHICLES[vehicle]){
              car.powerFactor*=garage?1.35:1.45;
              if(garage)car.traction*=1.15;
            }
          }
          break;
        }
        case 1:
          if(!self.result)status='Yeti chase · get 65 m away! '+Math.round(Math.hypot(p.x-self.x,p.z-self.z))+' m';
          else if(self.result==='caught'){
            if(first){car.receiveImpact([0,0,0,0,1,7],p.toArray());applied=key}
            status='Caught by the yeti · reduced grip '+remaining+'s';
            if(!rider)car.traction*=.55;
          }else{
            status='Escaped · sprint '+remaining+'s';
            if(!rider)car.powerFactor*=1.55;
          }
          break;
        case 3:
          if(age<3)status='UFO incoming · '+Math.ceil(3-age)+'s';
          else if(age<8){
            ui.hold=true;
            if(!rider)car.tractorBeam(self.x,self.y+6*Math.sin(Math.PI*(age-3)/5),self.z);
            status='Abducted · release in '+Math.ceil(8-age)+'s';
          }else{
            if(!rider)car.moon=true;
            status='Low gravity · '+remaining+'s';
          }
          break;
        case 5:{
          const driver=rider?online.seat!.driver:id;
          const score=self.scores?.[driver]??0;
          const best=Math.max(...self.members.map(m=>self.scores?.[m]??0));
          if(age<6){
            status='Baraat · '+self.members.length+' joined · hit E on gold in '+Math.ceil(6-age)+'s';
          }else if(age<16){
            const beat=Math.floor(age-6),phase=age-6-beat;
            const hit=self.beats?.[driver]===beat;
            const feedback=hit?['Miss','Good','Perfect'][self.hits?.[driver]??0]:'';
            const onBeat=Math.abs(phase-.5)<.22;
            status='Dhol '+(beat+1)+'/10 · '+score+' pts · Best '+best+' · '+(feedback||'Hit the centre');
            if(!rider){
              ui.label=hit?'Wait for next beat':onBeat?'HIT NOW (E)':phase<.5?'Ready…':'Too late';
              ui.beatPhase=phase;
              ui.run=()=>{if(id)online.act('strike');else strike(solo,0,online.time,p.toArray())};
            }
          }else{
            const win=score>=10,champion=win&&score===best;
            if(!rider&&win)car.powerFactor*=champion?1.75:1.35;
            status=(champion?'Dhol champion · +75%':win?'Baraat boost · +35%':'Missed · need 10')+
              ' · '+score+'/20 · Best '+best+' · '+remaining+'s';
          }
          if(self.members.length>1){
            const peers=online.markers();
            const leaders=[...self.members].sort((a,b)=>(self.scores?.[b]??0)-(self.scores?.[a]??0));
            messages.unshift(leaders.slice(0,3).map((m,i)=>{
              const name=m===driver?'You':peers.find(peer=>peer.id===m)?.name??'Driver';
              return (i+1)+'. '+name+' '+(self.scores?.[m]??0);
            }).join('   '));
          }
          if(age<16)ui.hold=true;
          break;
        }
      }
      messages.unshift(status);
      return ui;
    }
    if(!near||distance===undefined)return ui;
    const site=near.site,map=route(site.route);
    if(!map)return ui;
    const busy=events.find(e=>e.route===site.route&&e.kind===site.kind&&e.vehicle===site.vehicle);
    const available=!busy||site.kind===5&&time-busy.start<6;
    let hint=near.kind+' · '+Math.round(distance)+' m';
    if(!available)hint+=' · active';
    else if(!rider&&distance<9){
      if(Math.abs(car.speed)>=1.4)hint+=' · stop to interact';
      else{
        ui.label=actions[site.kind]+(site.vehicle===undefined?'':' '+VEHICLES[site.vehicle].name)+' (E)';
        ui.run=()=>{
          if(id){
            pendingSite=site;
            requested=performance.now();
            retried=false;
            online.discover(site);
          }
          else startDiscovery(solo,map,0,site,0,p.toArray(),car.speed,online.time);
        };
      }
    }
    const elapsed=performance.now()-requested;
    if(!ui.run||site!==pendingSite)requested=-Infinity;
    else if(elapsed<2600){
      if(!retried&&elapsed>550){online.discover(site);retried=true}
      hint='Waiting for room confirmation…';
      ui.run=undefined;
    }else if(elapsed<7500)hint='No confirmation · stop closer and press E again';
    messages.push(hint);
    return ui;
  };
}
