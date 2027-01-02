import * as THREE from 'three';
import type {Car} from '../vehicles/car';

export function stunts(scene:THREE.Scene,camera:THREE.Camera){
  const badge=document.createElement('div');
  badge.style.cssText='position:fixed;top:14%;left:50%;transform:translateX(-50%);padding:8px 16px;border-radius:8px;background:#10232bea;color:#ffcb71;font:bold 16px system-ui;pointer-events:none';
  badge.hidden=true;document.body.append(badge);
  const points=new Float32Array(36*3);
  const geo=new THREE.BufferGeometry();
  const pos=new THREE.BufferAttribute(points,3);
  geo.setAttribute('position',pos);
  const mat=new THREE.PointsMaterial({size:.096,color:0xffb641,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending});
  const spray=new THREE.Points(geo,mat);
  spray.visible=false;spray.frustumCulled=false;scene.add(spray);
  let last:Car|undefined,serial=0,age=1;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  return (car:Car,dt:number)=>{
    const event=car.stunt;
    if(last!==car){last=car;serial=0;age=1;}
    if(event.burst!==serial){
      serial=event.burst;age=0;spray.position.copy(car.mesh.position);
    }
    age+=dt;
    spray.visible=age<.65&&!reduced;
    if(spray.visible){
      for(let i=0;i<36;i++){
        const a=i*2.4,r=age*(2+i%9);
        pos.setXYZ(i,Math.sin(a)*r,age*(1+i%6)-6*age*age,Math.cos(a)*r);
      }
      pos.needsUpdate=true;mat.opacity=1-age/.65;
    }
    if(!reduced&&event.shake>0){
      camera.position.x+=event.shake*.28*Math.sin(performance.now()*.087);
      camera.position.y+=event.shake*.19*Math.sin(performance.now()*.105);
    }
    const air=event.air||event.landed;
    badge.hidden=air<.2;
    if(!badge.hidden)badge.textContent=(event.air?'AIRTIME  ':'LANDED  ')+air.toFixed(2)+' s';
  };
}
