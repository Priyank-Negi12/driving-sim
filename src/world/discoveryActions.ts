import type {Car} from '../vehicles/car';
import type {multiplayer} from '../multiplayer';
import type {Manifest,RouteData} from './chunkFormat';
import {roadPose} from './road';
import {advanceDiscoveries,destination,startDiscovery,type Activity} from '../../explore.mjs';
import {discoveryWorld} from './discoveries';
import type {Scene} from 'three';

export let partyMusic:{start:number,volume:number}|undefined;
const actions=['Restore & drive pickup','Wake the yeti','Take shortcut','Enter tractor beam','Repair & tune','Join baraat'];

export function exploration(scene:Scene,online:ReturnType<typeof multiplayer>,prepared:ReadonlyMap<Manifest,RouteData>){
  const draw=discoveryWorld(scene,prepared);
  const solo:Activity[]=[];
  let owner=0,applied='',requested=-Infinity,retried=false;
  let pendingSite:object|undefined;
  const route=(name:string)=>Array.from(prepared.keys()).find(m=>m.name===name);
  return (car:Car,disabled:boolean,messages:string[])=>{
    const id=online.id,time=online.time,world=online.roam,p=car.mesh.position;
    if(owner!==id){owner=id;solo.length=0;requested=-Infinity;applied=''}
    if(!id)advanceDiscoveries(solo,time,()=>p.toArray());
    const events=id?world?.discoveries??[]:solo;
    const {near,distance}=draw(p,time,id?world?.seed:0,disabled,events);
    partyMusic=undefined;
    const ui:{label?:string,run?:()=>void,hold?:boolean,pickup?:boolean}={};
    if(disabled)return ui;
    for(const event of events){
      const age=time-event.start;
      if(event.kind===5&&age<15){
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
      const map=route(self.route);
      let status='';
      switch(self.kind){
        case 0:
          if(age<3){
            status=['Fitting wheels','Repairing engine','Starting pickup'][Math.floor(age)]+' · '+Math.ceil(3-age)+'s';
            ui.hold=true;
          }else{
            if(first){ui.pickup=true;applied=key}
            status='Porter restored · +45% power · '+remaining+'s';
            if(!rider&&car.spec.style==='pickup')car.powerFactor*=1.45;
          }
          break;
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
        case 2:
          if(map){
            const target=destination(map,self.i);
            if(first){car.placeAt(roadPose(map.road,target.index));applied=key}
            status='Secret pass to '+target.name;
          }
          break;
        case 3:
          if(age<5){
            ui.hold=true;
            if(!rider)car.tractorBeam(self.x,self.y+6*Math.sin(Math.PI*age/5),self.z);
            status='Abducted · release in '+Math.ceil(5-age)+'s';
          }else{
            if(!rider)car.moon=true;
            status='Low gravity · '+remaining+'s';
          }
          break;
        case 4:
          if(first){car.damage=0;applied=key}
          if(!rider){car.powerFactor*=1.35;car.traction*=1.15}
          status='Repaired · engine +35% · grip +15% · '+remaining+'s';
          break;
        case 5:
          if(self.result==='celebrate'){
            if(!rider)car.powerFactor*=1.35+.1*self.members.length;
            status='Baraat boost · '+self.members.length+' drivers · '+remaining+'s';
          }else status='Baraat · stay within 18 m · '+self.members.length+' joined · '+Math.ceil(15-age)+'s';
          break;
      }
      messages.unshift(status);
      return ui;
    }
    if(!near||distance===undefined)return ui;
    const site=near.site,map=route(site.route);
    if(!map)return ui;
    const busy=events.find(e=>e.route===site.route&&e.kind===site.kind);
    const available=!busy||site.kind===2||site.kind===4||site.kind===5&&time-busy.start<6;
    let hint=near.kind+' · '+Math.round(distance)+' m';
    if(!available)hint+=' · active';
    else if(!rider&&distance<9){
      if(Math.abs(car.speed)>=1.4)hint+=' · stop to interact';
      else{
        ui.label=actions[site.kind]+(site.kind===2?' to '+destination(map,site.i).name:'')+' (E)';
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
