import {yeti} from './yeti';
import {createModel,createWheel} from '../vehicles/carModel';
import {VEHICLES,VEHICLE_SCALE} from '../vehicles/specs';
import {candidates,parking,parkingPose,type Activity,type Request} from '../../explore.mjs';
import * as T from 'three';
import {siteFor} from './placement';
import type { Manifest, RouteData } from './chunkFormat';


export type DiscoveryKind='Abandoned Vehicles'|'Himalayan Cryptids'|'UFO Encounters'|'Hidden Garages'|'Baraat Crasher';

const kinds:(DiscoveryKind|null)[]=['Abandoned Vehicles','Himalayan Cryptids',null,'UFO Encounters','Hidden Garages','Baraat Crasher'];
const mat=(c:number)=>new T.MeshStandardMaterial({color:c,roughness:.9,flatShading:true});
const rust=mat(0x68432e),dark=mat(0x20282c),glass=mat(0x6da7ad),gold=mat(0xf6bd50),metal=mat(0x89969b);
const cube=new T.BoxGeometry(1,1,1),ball=new T.IcosahedronGeometry(1,1);
function add(g:T.Group,geo:T.BufferGeometry,m:T.Material,x:number,y:number,z:number,sx:number,sy:number,sz:number){const o=new T.Mesh(geo,m);o.position.set(x,y,z);o.scale.set(sx,sy,sz);g.add(o);return o}
function box(g:T.Group,m:T.Material,x:number,y:number,z:number,sx:number,sy:number,sz:number){return add(g,cube,m,x,y+sy/2,z,sx,sy,sz)}
function parked(g:T.Group,index:number,x:number,z:number,yaw:number,color:number){
  const spec={...VEHICLES[index],color};
  const frame=new T.Group();
  frame.position.set(x,0,z);
  frame.rotation.y=yaw;
  frame.scale.setScalar(VEHICLE_SCALE);
  g.add(frame);
  const body=createModel(spec,false);
  body.position.y=.412+spec.wheelRadius;
  body.traverse(part=>{
    if(part instanceof T.Mesh && part.material instanceof T.MeshPhysicalMaterial && part.material.color.getHex()===color){
      part.material.roughness=.78;
      part.material.clearcoat=.08;
    }
  });
  frame.add(body);
  const wheel=createWheel(spec.wheelRadius,false,true);
  for(const end of [-1,1])for(const side of [-1,1]){
    const tyre=wheel.clone();
    tyre.position.set(side*spec.halfSize.x*.91,spec.wheelRadius,end*spec.wheelbase/2);
    frame.add(tyre);
  }
  const shadow=new T.Mesh(new T.CircleGeometry(1,16),new T.MeshBasicMaterial({
    color:0x201910,transparent:true,opacity:.48,depthWrite:false
  }));
  shadow.rotation.x=-Math.PI/2;
  shadow.scale.set(spec.halfSize.x*1.25,spec.halfSize.z,1);
  shadow.position.y=.035;
  frame.add(shadow);
  return frame;
}
function model(kind:DiscoveryKind|null){const g=new T.Group(),moving:T.Object3D[]=[];
 const cars=parking.filter(slot=>slot.kind===kinds.indexOf(kind)).map(slot=>{
   const frame=parked(g,slot.vehicle,slot.x,slot.z,slot.yaw,slot.color);
   const scan=new T.Mesh(new T.RingGeometry(1,1.04,48),new T.MeshBasicMaterial({color:0xffcc54,side:T.DoubleSide}));
   scan.rotation.x=-Math.PI/2;
   scan.scale.set(1.4,3.05,1);
   frame.add(scan);
   return {slot,frame,scan};
 });
 const animate=kind==='Himalayan Cryptids'?yeti(g):undefined;
 if(kind==='UFO Encounters'){const u=new T.Group();add(u,new T.CylinderGeometry(1,1,1,12),metal,0,0,0,3.4,.55,2.2);add(u,ball,glass,0,.4,0,1.15,.7,1);for(let i=0;i<8;i++){const a=i*Math.PI/4;add(u,ball,gold,Math.cos(a)*2.5,-.12,Math.sin(a)*1.6,.15,.15,.15)}u.position.y=8;g.add(u);moving.push(u);const beam=new T.Mesh(new T.ConeGeometry(2.4,7,12,1,true),new T.MeshBasicMaterial({color:0x7df5eb,transparent:true,opacity:.12,side:T.DoubleSide,depthWrite:false}));beam.position.y=3.5;g.add(beam);moving.push(beam)}
 if(kind==='Hidden Garages'){
   box(g,rust,0,0,0,8,4.5,.5);
   moving.push(box(g,dark,0,0,.3,4.8,3.4,.2));
   box(g,gold,0,3.6,.4,8.3,.25,.3);
 }
 return {group:g,moving,animate,cars};}
type Find={site:Request,kind:DiscoveryKind,position:T.Vector3,yaw:number,slots:{site:Request,x:number,z:number}[]}

// Search in a stable order, independent of which direction a driver arrives from.
// Placement must use the original landmarks like the room server. Scenery drops duplicate names such as Karu.
async function locate(m:Manifest,route:RouteData,seed:number,kind:DiscoveryKind):Promise<Find|undefined>{
  const site=siteFor(route),n=kinds.indexOf(kind);
  const radius=[4.5,1,3,3,4.5,5][n];
  for(const {i,sign,yaw,x,z} of candidates(m,seed,n)){
      const siteRequest={route:m.name,kind:n,i,sign};
      const p={y:m.road[i][1]};
      if(!site.free(x,z,radius,8))continue;
      const f=await site.footprint(x,z,radius);
      if(!f||f.high-f.low>.45||Math.abs(f.high-p.y)>4)continue;
      const y=await site.ground(x,z);
      if(y===null||!Number.isFinite(y))continue;
      const position=new T.Vector3(x,y,z);
      const slots=parking.filter(slot=>slot.kind===n).map(slot=>({
        site:{...siteRequest,vehicle:slot.vehicle},...parkingPose({x,z,yaw},slot)
      }));
      return {site:siteRequest,kind,position,yaw,slots};
  }
}

export let celebration:{x:number,y:number,z:number,phase:number}|undefined;

export function discoveryWorld(scene:T.Scene,prepared:ReadonlyMap<Manifest,RouteData>){
  const models=kinds.map(kind=>{
    const item=model(kind);
    item.group.visible=false;
    scene.add(item.group);
    return item;
  });
  let activeSeed:number|undefined;
  const locations=new Map<Manifest,Find[]>();
  return (player:T.Vector3,time:number,seed:number|undefined,disabled:boolean,events:Activity[])=>{
    if(seed!==activeSeed){locations.clear();activeSeed=seed}
    for(const item of models)item.group.visible=false;
    celebration=undefined;
    if(disabled||seed===undefined)return {};
    for(const [m,route] of prepared){
      if(locations.has(m))continue;
      const finds:Find[]=[];
      locations.set(m,finds);
      for(const kind of kinds){
        if(!kind||kind==='UFO Encounters')continue;
        void locate(m,route,seed,kind).then(find=>{if(find)finds.push(find)}).catch(console.warn);
      }
    }
    const ufo=events.find(e=>e.kind===3);
    if(ufo){
      const {group,moving:[ship,beam]}=models[3];
      const age=time-ufo.start;
      const flight=1-T.MathUtils.smoothstep(age,0,3)+T.MathUtils.smoothstep(age,8,11);
      group.visible=age>=0&&age<11;
      group.position.set(ufo.x,ufo.y-.6,ufo.z);
      ship.position.set(flight*22,11+flight*78,flight*-12);
      ship.rotation.y=age*2.4;
      beam.visible=age>=3&&age<8;
      beam.position.y=5.5;
      beam.scale.y=11/7;
    }
    let closest=72,near:Pick<Find,'kind'|'site'>|undefined;
    for(const finds of locations.values())for(const find of finds){
      const event=events.find(e=>e.route===find.site.route&&e.kind===find.site.kind);
      const d=player.distanceTo(find.position);
      const age=event?time-event.start:0;
      if(d>450&&!event)continue;
      const n=kinds.indexOf(find.kind);
      const {group,moving}=models[n];
      if(group.visible&&player.distanceTo(group.position)<=d)continue;
      group.visible=true;
      group.position.copy(find.position);
      group.rotation.y=find.yaw;
      if(find.slots.length){
        for(const {slot,frame,scan} of models[n].cars){
          const claim=events.find(e=>e.route===find.site.route&&e.kind===n&&e.vehicle===slot.vehicle);
          frame.visible=!claim||time-claim.start<3;
          scan.visible=!!claim;
          if(claim){scan.position.y=.16+1.85*Math.abs(Math.sin((time-claim.start)*Math.PI));continue}
          const target=find.slots.find(v=>v.site.vehicle===slot.vehicle)!;
          const range=Math.hypot(player.x-target.x,player.z-target.z,player.y-find.position.y);
          if(range<closest){closest=range;near={kind:find.kind,site:target.site}}
        }
        if(n===4){
          const lift=event?T.MathUtils.smoothstep(age,0,2):0;
          moving[0].scale.y=1-.9*lift;
          moving[0].position.y=1.7+1.53*lift;
        }
        continue;
      }
      if(n===1){
        if(event){
          group.position.set(event.x,event.y-.65,event.z);
          group.rotation.y=event.yaw??find.yaw;
        }
        group.scale.setScalar(event?.result?T.MathUtils.smoothstep(event.end-time,0,1.4):1);
        models[n].animate!(time,age,!!event,!!event?.result);
      }
      if(n===5&&d<160){
        celebration={x:find.position.x,y:find.position.y,z:find.position.z,phase:event?age:time*.3};
      }
      if(d<closest){closest=d;near=find}
    }
    return {near,distance:closest};
  };
}
