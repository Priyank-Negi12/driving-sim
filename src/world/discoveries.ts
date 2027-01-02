import * as T from 'three';
import {siteFor} from './placement';
import type { Manifest, RouteData } from './chunkFormat';
import { roadPose } from './road';

export type DiscoveryKind='Abandoned Vehicles'|'Himalayan Cryptids'|'Secret Roads'|'UFO Encounters'|'Hidden Garages'|'Baraat Crasher';

const kinds:DiscoveryKind[]=['Abandoned Vehicles','Himalayan Cryptids','Secret Roads','UFO Encounters','Hidden Garages','Baraat Crasher'];
const mat=(c:number)=>new T.MeshStandardMaterial({color:c,roughness:.9,flatShading:true});
const rust=mat(0x68432e),dark=mat(0x20282c),glass=mat(0x6da7ad),gold=mat(0xf6bd50),red=mat(0xa93135),white=mat(0xe6ded0),fur=mat(0x4b3b31),green=mat(0x315942),metal=mat(0x89969b);
const cube=new T.BoxGeometry(1,1,1),ball=new T.IcosahedronGeometry(1,1),cone=new T.ConeGeometry(1,1,7);
function add(g:T.Group,geo:T.BufferGeometry,m:T.Material,x:number,y:number,z:number,sx:number,sy:number,sz:number){const o=new T.Mesh(geo,m);o.position.set(x,y,z);o.scale.set(sx,sy,sz);g.add(o);return o}
function box(g:T.Group,m:T.Material,x:number,y:number,z:number,sx:number,sy:number,sz:number){return add(g,cube,m,x,y+sy/2,z,sx,sy,sz)}
function car(g:T.Group,x:number,z:number,color:T.Material,s=1){box(g,color,x,.6*s,z,2.2*s,.8*s,4*s);box(g,glass,x,1.22*s,z-.15*s,1.7*s,.55*s,2*s);for(const dx of [-1,1])for(const dz of [-1,1])add(g,ball,dark,x+dx*1.05*s,.34*s,z+dz*1.25*s,.28*s,.34*s,.34*s)}
function model(kind:DiscoveryKind){const g=new T.Group(),moving:T.Object3D[]=[];
 if(kind==='Abandoned Vehicles'){car(g,-1.6,0,rust,1.15);car(g,1.5,-2,dark,.85);}
 if(kind==='Himalayan Cryptids'){add(g,ball,fur,0,1.65,0,.7,1.2,.5);add(g,ball,fur,0,2.9,.1,.55,.58,.55);for(const x of [-.7,.7]){add(g,cone,fur,x,1.3,0,.22,1.7,.22).rotation.z=x*.45;add(g,cone,fur,x*.45,.42,0,.18,.85,.18)}for(const x of [-.2,.2])add(g,ball,gold,x,3,.55,.07,.07,.07)}
 if(kind==='Secret Roads'){box(g,green,0,2,0,4,1.7,.25);for(const x of [-1.7,1.7])box(g,dark,x,0,0,.2,2,.2);}
 if(kind==='UFO Encounters'){const u=new T.Group();add(u,new T.CylinderGeometry(1,1,1,12),metal,0,0,0,3.4,.55,2.2);add(u,ball,glass,0,.4,0,1.15,.7,1);for(let i=0;i<8;i++){const a=i*Math.PI/4;add(u,ball,gold,Math.cos(a)*2.5,-.12,Math.sin(a)*1.6,.15,.15,.15)}u.position.y=8;g.add(u);moving.push(u);const beam=new T.Mesh(new T.ConeGeometry(2.4,7,12,1,true),new T.MeshBasicMaterial({color:0x7df5eb,transparent:true,opacity:.12,side:T.DoubleSide,depthWrite:false}));beam.position.y=3.5;g.add(beam);moving.push(beam)}
 if(kind==='Hidden Garages'){box(g,rust,0,0,0,8,4.5,.5);box(g,dark,0,0,.3,4.8,3.4,.2);box(g,gold,0,3.6,.4,8.3,.25,.3);car(g,0,2,red,.5)}
 if(kind==='Baraat Crasher'){const horse=new T.Group();add(horse,ball,white,0,1.2,0,.55,.7,1);add(horse,ball,white,0,1.95,.75,.38,.42,.48);for(const x of [-.35,.35])for(const z of [-.55,.55])box(horse,dark,x,.1,z,.15,.9,.15);g.add(horse);moving.push(horse);for(let i=0;i<7;i++){const x=(i-3)*1.35,z=i%2?1.8:-1.8;for(const dx of [-.13,.13])box(g,dark,x+dx,0,z,.15,1,.18);add(g,ball,i%2?red:green,x,1.3,z,.3,.48,.28);const arm=box(g,gold,x,1.8,z,.12,.8,.12);moving.push(arm);add(g,ball,white,x,2.1,z,.22,.22,.22)}add(horse,ball,gold,0,2.35,.2,.28,.38,.28);}
 return {group:g,moving};}
function random(seed:number){let s=seed|0;return()=>{s=(Math.imul(s,1664525)+1013904223)|0;return(s>>>0)/4294967296}}
type Find={kind:DiscoveryKind,position:T.Vector3,yaw:number,track?:number[]}

// Search in a stable order, independent of which direction a driver arrives from.
async function locate(route:RouteData,seed:number,kind:DiscoveryKind):Promise<Find|undefined>{
  const m=route.manifest,site=siteFor(route),n=kinds.indexOf(kind);
  if(kind==='Himalayan Cryptids'&&m.biome==='plains')return;
  const rand=random(seed^Array.from(m.name).reduce((a,c)=>Math.imul(a^c.charCodeAt(0),16777619),2166136261)^n);
  const start=Math.floor((m.road.length-40)*(n+.2+.5*rand())/6)+20;
  const radius=[4.5,1,3,3,4.5,5][n];
  for(let attempt=0;attempt<48;attempt++){
    const i=start+Math.ceil(attempt/2)*(attempt%2?-5:5);
    if(i<2||i>=m.road.length-2||m.landmarks.some(l=>Math.abs(l.roadIndex-i)<25))continue;
    const p=roadPose(m.road,i);
    const first=rand()<.5?1:-1;
    for(const sign of [first,-first]){
      const distance=n===2?26:16+rand()*10;
      const yaw=p.yaw-sign*Math.PI/2;
      const x=p.x-Math.sin(yaw)*distance,z=p.z-Math.cos(yaw)*distance;
      if(!site.free(x,z,radius,8))continue;
      const f=await site.footprint(x,z,radius);
      if(!f||f.high-f.low>(n===3?2:.45)||Math.abs(f.high-p.y)>4)continue;
      const y=await site.ground(x,z);
      if(y===null||!Number.isFinite(y))continue;
      const position=new T.Vector3(x,y,z);
      if(n!==2)return {kind,position,yaw};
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
      if(track.length===(steps+1)*9)return {kind,position,yaw,track};
    }
  }
}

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
  return (player:T.Vector3,time:number,seed:number|undefined,disabled:boolean)=>{
    if(seed!==activeSeed){locations.clear();activeSeed=seed}
    for(const item of models)item.group.visible=false;
    if(disabled||seed===undefined)return '';
    for(const [m,route] of prepared){
      if(locations.has(m))continue;
      const finds:Find[]=[];
      locations.set(m,finds);
      for(const kind of kinds){
        void locate(route,seed,kind).then(find=>{if(find)finds.push(find)}).catch(console.warn);
      }
    }
    let closest=72,message='';
    for(const finds of locations.values())for(const find of finds){
      const d=player.distanceTo(find.position);
      if(d>450)continue;
      const n=kinds.indexOf(find.kind);
      const {group,moving}=models[n];
      if(group.visible&&player.distanceTo(group.position)<=d)continue;
      group.visible=true;
      group.position.copy(find.position);
      group.rotation.y=find.yaw;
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
        const height=8+Math.sin(time*1.6)*.65;
        moving[0].position.y=height;
        moving[1].position.y=height/2;
        moving[1].scale.y=height/7;
      }
      if(n===5)moving.forEach((part,i)=>part.rotation.z=Math.sin(time*4+i)*(i?.8:.045));
      if(d<closest){closest=d;message='Explore / '+find.kind+' · '+Math.round(d)+' m'}
    }
    return message;
  };
}
