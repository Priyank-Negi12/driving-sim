import {candidates,type Activity,type Request} from '../../explore.mjs';
import * as T from 'three';
import {siteFor} from './placement';
import type { Manifest, RouteData } from './chunkFormat';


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
 return {group:g,moving};}
type Find={site:Request,kind:DiscoveryKind,position:T.Vector3,yaw:number,track?:number[]}

// Search in a stable order, independent of which direction a driver arrives from.
async function locate(route:RouteData,seed:number,kind:DiscoveryKind):Promise<Find|undefined>{
  const m=route.manifest,site=siteFor(route),n=kinds.indexOf(kind);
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
        void locate(route,seed,kind).then(find=>{if(find)finds.push(find)}).catch(console.warn);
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
      if(n===0)group.children.slice(0,6).forEach(o=>o.visible=!event||age<3);
      if(n===4)group.children[1].scale.y=event ? .1 : 1;
      if(n===1){
        if(event){
          group.position.set(event.x,event.y-.65+.2*Math.abs(Math.sin(age*9)),event.z);
          group.rotation.y+=Math.sin(age*6)*.4;
          group.scale.setScalar(event.result?Math.max(0,1-(age/20)**2):1);
        }else{
          group.scale.setScalar(1);
          group.rotation.y+=Math.sin(time)*.45;
        }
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
