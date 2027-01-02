import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import survey from './crossings.json';
import type {Manifest} from './chunkFormat';
import {waterAt} from './water';

// OSM way IDs in crossings.json identify the original map segments. Adjacent
// pieces of the same structure share a single span on the smoothed road.
type Span={start:number,end:number,kind:string,name:string,ways:number[]};
export const spans=(m:Manifest):Span[]=>survey[m.name as keyof typeof survey]??[];
export const title=(span:Span)=>span.name||(span.kind==='tunnel'?'Tunnel':'Bridge');
const surface=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide,flatShading:true});
const lamps=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide});
type Point=[number,number,number];

export function buildCrossings(m:Manifest,scene:THREE.Scene,world:RAPIER.World,blocked:(m:Manifest,i:number,a:Point,b:Point)=>boolean){
  const road=m.road;
  const kind=new Uint8Array(road.length);
  for(const {start,end,kind:k} of spans(m))kind.fill(k==='tunnel'?2:1,start,end);
  // Add deck supports on the game's scaled water crossings too. These
  // supplemental sections are not labelled as surveyed bridges on the map.
  road.forEach(([x,,z],i)=>{
    if(waterAt(x,z)===null)return;
    for(let n=Math.max(0,i-1);n<=i;n++)if(!kind[n])kind[n]=1;
  });
  const vectors=road.map((p,i)=>{
    const a=road[Math.max(0,i-1)],b=road[Math.min(i+1,road.length-1)];
    const dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz)||1;
    return [dz/len,-dx/len];
  });
  function at(i:number,x:number,y:number):Point{
    const p=road[i],v=vectors[i];
    return [p[0]+v[0]*x,p[1]+y,p[2]+v[1]*x];
  }
  for(const f of spans(m)){
    if(f.kind!=='tunnel'||!f.name)continue;
    const canvas=document.createElement('canvas');
    canvas.width=768;canvas.height=128;
    const ctx=canvas.getContext('2d')!;
    ctx.fillStyle='#103e39';ctx.fillRect(0,0,768,128);
    ctx.strokeStyle='#fffbe8';ctx.lineWidth=6;ctx.strokeRect(6,6,756,116);
    ctx.fillStyle='#fffbe8';ctx.font='bold 68px system-ui';ctx.textAlign='center';
    ctx.fillText(f.name.toUpperCase(),384,88,708);
    const tex=new THREE.CanvasTexture(canvas);
    tex.colorSpace=THREE.SRGBColorSpace;
    const mat=new THREE.MeshBasicMaterial({map:tex,toneMapped:false});
    for(const j of [f.start,f.end]){
      const board=new THREE.Mesh(new THREE.PlaneGeometry(9,1.5),mat);
      const dir=j===f.start?-1:1;
      const [c,s]=vectors[j],p=road[j];
      board.position.set(p[0]-dir*s*.22,p[1]+8.1,p[2]+dir*c*.22);
      board.rotation.y=Math.atan2(-s*dir,c*dir);scene.add(board);
    }
  }
  const color=new THREE.Color();
  for(let block=0;block<road.length-1;block+=96){
    const solid:number[]=[],lit:number[]=[],walls:number[]=[];
    const paint:number[]=[],glow:number[]=[];
    function quad(a:Point,b:Point,c:Point,d:Point,hex:number,light=false,collide=false){
      const pos=light?lit:solid,tint=light?glow:paint;
      color.setHex(hex);
      for(const point of [a,b,c,c,b,d]){
        pos.push(...point);tint.push(color.r,color.g,color.b);
        if(collide)walls.push(...point);
      }
    }
    for(let i=block;i<Math.min(road.length-1,block+96);i++){
      if(!kind[i])continue;
      const tunnel=kind[i]===2,portal=tunnel&&(kind[i-1]!==2||kind[i+1]!==2);
      const strip=(x:number,y:number,u:number,v:number,c:number,lit=false,hit=false)=>
        quad(at(i,x,y),at(i+1,x,y),at(i,u,v),at(i+1,u,v),c,lit,hit);
      if(tunnel){
        const profile=[[-5.25,-.65],[-5.25,3.55],[-4.6,5.05],[-3.1,6.3],[-1.15,6.95],
          [1.15,6.95],[3.1,6.3],[4.6,5.05],[5.25,3.55],[5.25,-.65]];
        for(let k=1;k<profile.length;k++){
          const [x,y]=profile[k-1],[u,v]=profile[k];
          strip(x,y,u,v,portal?0xaaa599:i%6===0?0x515659:k===1||k===9?0x82878a:0x494e51,false,true);
          if(portal){
            const j=kind[i-1]!==2?i:i+1;
            const front=(a:number,b:number):Point=>{
              const p=at(j,a,b),d=j===i?-.09:.09;
              p[0]-=vectors[j][1]*d;p[2]+=vectors[j][0]*d;return p;
            };
            quad(front(x,y),front(u,v),front(x*1.16,y*1.15),front(u*1.16,v*1.15),0xc6c4b8);
          }
        }
        // Faceted rock cover outside the concrete barrel.
        
        const crown=(j:number)=>8.6+1.2*Math.sin(j*.23)+Math.abs(Math.sin(j*1.6))*1.4;
        for(const side of [-1,1]){
          const ridge=(j:number)=>at(j,side*6.2,crown(j)+1.4);
          quad(at(i,0,crown(i)+3),at(i+1,0,crown(i+1)+3),ridge(i),ridge(i+1),0x796e60);
          quad(ridge(i),ridge(i+1),at(i,side*14,-3),at(i+1,side*14,-3),i%3?0x867867:0x837560);
          if(portal){
            const j=kind[i-1]!==2?i:i+1;
            const rim=[at(j,side*5.25,-.65),at(j,side*5.25,3.55),at(j,side*4.6,5.05),at(j,side*3.1,6.3),at(j,side*1.15,6.95),at(j,0,6.95)];
            for(let n=1;n<rim.length;n++)quad(rim[n-1],rim[n],ridge(j),ridge(j),0x9c9587);
            quad(rim[0],ridge(j),at(j,side*14,-3),at(j,side*14,-3),0x796e60);
            quad(rim[5],ridge(j),at(j,0,crown(j)+3),at(j,0,crown(j)+3),0x796e60);
          }
          strip(side*5.22,.55,side*5.22,.8,0xefad3e,true);
          strip(side*4.6,-.18,side*5.25,.05,0xb4b0a5);
          if(i%3===0)strip(side*3.25,6.11,side*3.52,5.88,0xffefc8,true);
          if(i%5===0)strip(side*5.2,1.24,side*5.2,1.36,0x87d4c9,true);
        }
      }else{
        strip(-5,-.85,5,-.85,0x766f65);
        for(const side of [-1,1]){
          const x=4.58*side;
          strip(5*side,-.85,5*side,-.25,0x9e988b);
          if(blocked(m,i,at(i,x,0),at(i+1,x,0)))continue;
          strip(x,-.35,x,.18,i%2?0xf1ca68:0x494944,false,true);
          strip(x,.54,x,.75,0xc2c6bd,false,true);
          strip(x,.75,x+side*.18,.75,0xdddcd4);
          quad(at(i,x,-.3),at(i,x+.18*side,-.3),at(i,x,.75),at(i,x+.18*side,.75),0x706e68);
          if(i%5===0){
            const p=side*2.8;
            const foot=(dx:number,dz:number,y:number):Point=>{
              const a=at(i,p+dx,y),v=vectors[i];
              return [a[0]-v[1]*dz,a[1],a[2]+v[0]*dz];
            };
            for(const d of [-.52,.52]){
              quad(foot(-.52,d,-.8),foot(.52,d,-.8),foot(-.52,d,-9),foot(.52,d,-9),0x8d8a80);
              quad(foot(d,-.52,-.8),foot(d,.52,-.8),foot(d,-.52,-9),foot(d,.52,-9),0x8d8a80);
            }
          }
        }
      }
    }
    for(const [p,c,mat] of [[solid,paint,surface],[lit,glow,lamps]] as const){
      if(!p.length)continue;
      const geo=new THREE.BufferGeometry();
      geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
      geo.setAttribute('color',new THREE.Float32BufferAttribute(c,3));
      geo.computeVertexNormals();scene.add(new THREE.Mesh(geo,mat));
    }
    if(walls.length)world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(walls),
      Uint32Array.from({length:walls.length/3},(_,i)=>i)));
  }
}
