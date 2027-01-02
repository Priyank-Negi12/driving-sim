import {yeti} from './yeti';
import {createModel,createWheel} from '../vehicles/carModel';
import {VEHICLES,VEHICLE_SCALE} from '../vehicles/specs';
import {candidates,type Activity,type Request} from '../../explore.mjs';
import * as T from 'three';
import {siteFor} from './placement';
import type { Manifest, RouteData } from './chunkFormat';


export type DiscoveryKind='Abandoned Vehicles'|'Himalayan Cryptids'|'Secret Roads'|'UFO Encounters'|'Hidden Garages'|'Baraat Crasher';

const kinds:DiscoveryKind[]=['Abandoned Vehicles','Himalayan Cryptids','Secret Roads','UFO Encounters','Hidden Garages','Baraat Crasher'];
const mat=(c:number)=>new T.MeshStandardMaterial({color:c,roughness:.9,flatShading:true});
const rust=mat(0x68432e),dark=mat(0x20282c),glass=mat(0x6da7ad),gold=mat(0xf6bd50),green=mat(0x315942),metal=mat(0x89969b);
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
function model(kind:DiscoveryKind){const g=new T.Group(),moving:T.Object3D[]=[];
 if(kind==='Abandoned Vehicles'){
   const truck=parked(g,0,-1.25,.35,.27,0xc17a43);
   parked(g,2,1.32,-.85,-.22,0x597871);
   const scan=new T.Mesh(new T.RingGeometry(1,1.04,48),new T.MeshBasicMaterial({color:0xffcc54,side:T.DoubleSide}));
   scan.rotation.x=-Math.PI/2;
   scan.scale.set(1.4,3.05,1);
   truck.add(scan);
   moving.push(scan);
 }
 const animate=kind==='Himalayan Cryptids'?yeti(g):undefined;
 if(kind==='Secret Roads'){box(g,green,0,2,0,4,1.7,.25);for(const x of [-1.7,1.7])box(g,dark,x,0,0,.2,2,.2);}
 if(kind==='UFO Encounters'){const u=new T.Group();add(u,new T.CylinderGeometry(1,1,1,12),metal,0,0,0,3.4,.55,2.2);add(u,ball,glass,0,.4,0,1.15,.7,1);for(let i=0;i<8;i++){const a=i*Math.PI/4;add(u,ball,gold,Math.cos(a)*2.5,-.12,Math.sin(a)*1.6,.15,.15,.15)}u.position.y=8;g.add(u);moving.push(u);const beam=new T.Mesh(new T.ConeGeometry(2.4,7,12,1,true),new T.MeshBasicMaterial({color:0x7df5eb,transparent:true,opacity:.12,side:T.DoubleSide,depthWrite:false}));beam.position.y=3.5;g.add(beam);moving.push(beam)}
 if(kind==='Hidden Garages'){box(g,rust,0,0,0,8,4.5,.5);box(g,dark,0,0,.3,4.8,3.4,.2);box(g,gold,0,3.6,.4,8.3,.25,.3);parked(g,1,0,2.35,0,0xa93135)}
 return {group:g,moving,animate};}
type Find={site:Request,kind:DiscoveryKind,position:T.Vector3,yaw:number,track?:number[]}

// Search in a stable order, independent of which direction a driver arrives from.
// Placement must use the original landmarks like the room server. Scenery drops duplicate names such as Karu.
async function locate(m:Manifest,route:RouteData,seed:number,kind:DiscoveryKind):Promise<Find|undefined>{
  const site=siteFor(route),n=kinds.indexOf(kind);
  const radius=[4.5,1,3,3,4.5,5][n];
  for(const {i,sign,distance,yaw,x,z} of candidates(m,seed,n)){
      const siteRequest={route:m.name,kind:n,i,sign};
      const p={y:m.road[i][1]};
      if(!site.free(x,z,radius,8))continue;
      const f=await site.footprint(x,z,radius);
      if(!f||f.high-f.low>(n===3?2:.45)||Math.abs(f.high-p.y)>4)continue;
      const y=await site.ground(x,z);
      if(y===null||!Number.isFinite(y))continue;
      const position=new T.Vector3(x,y,z);
      if(n!==2)return {site:siteRequest,kind,position,yaw};
      // A continuous dirt ribbon from the shoulder to the sign.
      const track:number[]=[];
      const length=distance-m.roadWidth/2-1.5;
      const steps=Math.ceil(length);
      for(let row=0;row<=steps;row++){
        const along=row*length/steps;
        const bend=1.6*Math.sin(Math.PI*row/steps);
        let valid=true;
        for(const side of [-1.65,0,1.65]){
          const across=side+bend;
          const wx=x+Math.sin(yaw)*along+Math.cos(yaw)*across;
          const wz=z+Math.cos(yaw)*along-Math.sin(yaw)*across;
          const h=await site.ground(wx,wz);
          if(h===null||Math.abs(h-y)>3||row&&Math.abs(h-y+.06-track[track.length-8])>.45){valid=false;break}
          track.push(across,h-y+.06,along);
        }
        if(!valid)break;
      }
      if(track.length===(steps+1)*9)return {site:siteRequest,kind,position,yaw,track};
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
  const ribbon=new T.BufferGeometry();
  const path=new T.Mesh(ribbon,new T.MeshLambertMaterial({color:0xa48155,side:T.DoubleSide}));
  models[2].group.add(path);
  let current:Find|undefined;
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
        void locate(m,route,seed,kind).then(find=>{if(find)finds.push(find)}).catch(console.warn);
      }
    }
    let closest=72,near:Find|undefined;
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
      if(n===0){
        group.children[0].visible=!event||age<3;
        moving[0].visible=!!event&&age<3;
        moving[0].position.y=.16+1.85*Math.abs(Math.sin(age*Math.PI));
      }
      if(n===4)group.children[1].scale.y=event ? .1 : 1;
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
      if(find.track&&current!==find){
        current=find;
        const indices:number[]=[];
        for(let i=0;i<find.track.length/3-3;i++)if(i%3!==2)indices.push(i,i+3,i+1,i+1,i+3,i+4);
        ribbon.dispose();
        ribbon.setAttribute('position',new T.Float32BufferAttribute(find.track,3));
        ribbon.setIndex(indices);
        ribbon.computeVertexNormals();
        ribbon.computeBoundingSphere();
      }
      if(n===3){
        const height=(event?10:8)+Math.sin(time*1.6)*.65;
        moving[0].position.y=height;
        moving[1].position.y=height/2;
        moving[1].scale.y=height/7;
      }
      if(d<closest){closest=d;near=find}
    }
    return {near,distance:closest};
  };
}
