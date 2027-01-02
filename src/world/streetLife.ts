import {encounters} from './encounters';
import type {Car} from '../vehicles/car';
import {trafficContact,trafficMotion} from './trafficContact';
import {trafficSchedule} from './traffic';
import {localVehicle} from './indianTraffic';
import {regionFor} from './architecture/regional';
import { VEHICLE_SCALE } from '../vehicles/specs';
import * as THREE from 'three';
import { coachwork } from './coachwork';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { roadPose } from './road';
import { siteFor } from './placement';
import type { RouteData,Manifest } from './chunkFormat';

const major=/Delhi|Chandigarh|Panipat|Ambala|Manali|Kullu|Mandi|^Leh$|^Kargil$|Srinagar/;
const remote=/ La$| Tal$|Loops|Plains|Hill|monastery|Memorial|dunes|Dam/;
const awnings=[0xbc3730,0x16837b,0xf29e24,0x384d99];
const shirts=[0xc44b33,0x157969,0x2f4677,0x7c3855,0xe29520,0xebe0cb];
type Walk={a:THREE.Vector3,b:THREE.Vector3,seed:number};
type Town={x:number,z:number,walks:Walk[]};
export async function streetLife(scene:THREE.Scene,maps:Manifest[]) {
  const fleet=[coachwork('hatch'),coachwork('sedan'),coachwork('van'),localVehicle('auto'),
    coachwork('taxi'),localVehicle('lorry'),localVehicle('bus')];
  const people=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshLambertMaterial(),3600);
  people.frustumCulled=false;
  people.count=0;
  scene.add(...fleet,people);
  const towns:Town[]=[];
  const dummy=new THREE.Object3D(), tint=new THREE.Color();
  const up=new THREE.Vector3(0,1,0);
  people.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const shadow=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),
    new THREE.MeshBasicMaterial({color:0x251c18,transparent:true,opacity:.34,depthWrite:false}),96);
  shadow.frustumCulled=false;
  shadow.count=0;
  const stopLights=new THREE.InstancedMesh(new THREE.BoxGeometry(.24,.14,.09),
    new THREE.MeshBasicMaterial({color:0xff2010,toneMapped:false}),192);
  const tails=fleet.map(mesh=>{
    mesh.geometry.computeBoundingBox();
    const b=mesh.geometry.boundingBox!;
    return [b.max.x*.61,Math.min(.9,b.max.y*.43),b.min.z-.04];
  });
  const light=new THREE.Object3D();
  stopLights.count=0;stopLights.frustumCulled=false;
  scene.add(shadow,stopLights);

  async function populate(group:THREE.Scene,route:RouteData) {
    const site=siteFor(route);
    const {landmarks,road}=route.manifest;
    for(const {name,roadIndex} of landmarks) {
      if(remote.test(name)) continue;
      const busy=major.test(name);
      const region=regionFor(name,route.manifest.name,route.manifest.biome??'desert');
      const labels={
        delhi:['चाय • समोसा','दिल्ली चाट','फल भंडार'],
        chandigarh:['ਪੰਜਾਬੀ ਢਾਬਾ','चाय • लस्सी','SECTOR MARKET'],
        punjab:['ਪੰਜਾਬੀ ਢਾਬਾ','चाय • पराठा','ताज़े फल'],
        himachal:['पहाड़ी चाय','हिमाचली सेब','SIDDU • CHAI'],
        kashmir:['KASHMIRI KAHWA','DRY FRUITS','KANDUR'],
        ladakh:['THUKPA','BUTTER TEA','MOMOS']
      }[region];
      const canvas=document.createElement('canvas');
      canvas.width=512;canvas.height=384;
      const ctx=canvas.getContext('2d')!;
      ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.font='bold 66px Nirmala UI, sans-serif';
      labels.forEach((label,k)=>{
        ctx.fillStyle=['#902e23','#174854','#784126'][k];
        ctx.fillRect(0,k*128,512,128);
        ctx.fillStyle='#fff2c5';ctx.fillText(label,256,k*128+65,485);
      });
      const tex=new THREE.CanvasTexture(canvas);
      tex.colorSpace=THREE.SRGBColorSpace;
      const signs=new THREE.MeshBasicMaterial({map:tex});
      const boards:THREE.BufferGeometry[]=[];
      const extent=busy?38:21;
      const [x,,z]=road[roadIndex];
      const town:Town={x,z,walks:[]};
      const props=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshLambertMaterial(),1600);
      let count=0;
      const origin=new THREE.Vector3(...road[roadIndex]);
      props.position.copy(origin);
      const from=Math.max(1,roadIndex-extent),to=Math.min(road.length-2,roadIndex+extent);
      let seed=roadIndex+37;
      const rand=()=> (seed=seed*16807%2147483647)/2147483647;
      for(const sign of [-1,1]) {
        for(let k=from;k<to;k+=busy?3:5) {
          const pose=roadPose(road,k),cos=Math.cos(pose.yaw),sin=Math.sin(pose.yaw);
          const side=(d:number)=>({x:pose.x+cos*d*sign,z:pose.z-sin*d*sign});
          const a=side(6.1+rand()*.55);
          const ground=await site.ground(a.x,a.z);
          if(ground===null || Math.abs(ground-pose.y)>1.5 || !site.free(a.x,a.z,.45,4.7)) continue;
          const next=roadPose(road,Math.min(to,k+2));
          const bx=next.x+Math.cos(next.yaw)*6.2*sign,bz=next.z-Math.sin(next.yaw)*6.2*sign;
          const by=await site.ground(bx,bz);
          if(by!==null && Math.abs(by-ground)<1 && site.free(bx,bz,.45,4.7)) {
            const start=new THREE.Vector3(a.x,ground,a.z),end=new THREE.Vector3(bx,by,bz);
            if(start.distanceTo(end)>2 && start.distanceTo(end)<11) {
              town.walks.push({a:start,b:end,seed:rand()*100});
              if(busy || rand()<.4) {
                const d=new THREE.Vector3(cos*.74*sign,0,-sin*.74*sign);
                town.walks.push({a:end.clone().add(d),b:start.clone().add(d),seed:rand()*100});
              }
            }
          }
          const base=side(8.6);
          const y=await site.ground(base.x,base.z);
          if(y===null || !site.free(base.x,base.z,1.2,5)) continue;
          function box(dx:number,dy:number,dz:number,w:number,h:number,l:number,color:number) {
            dummy.position.set(base.x+cos*dx+sin*dz,y!+dy,base.z-sin*dx+cos*dz).sub(origin);
            dummy.rotation.set(0,pose.yaw,0);
            dummy.scale.set(w,h,l);
            dummy.updateMatrix();
            props.setMatrixAt(count,dummy.matrix);
            props.setColorAt(count++,tint.setHex(color));
          }
          if((k-from)%(busy?9:15)===0) {
            box(0,2.25,0,.1,5.2,.1,0x344348);
            box(-sign*.8,4.8,0,1.7,.1,.1,0x344348);
            box(-sign*1.6,4.69,0,.78,.18,.34,0xffedb7);
          } else {
            const board=new THREE.PlaneGeometry(2.86,.58);
            const uv=board.attributes.uv,slot=Math.floor(rand()*3);
            for(let j=0;j<uv.count;j++) uv.setY(j,(uv.getY(j)+slot)/3);
            board.rotateY(pose.yaw-sign*Math.PI/2);
            board.translate(base.x-cos*sign*1.07,y+2.81,base.z+sin*sign*1.07);
            boards.push(board);
            const shade=awnings[Math.floor(rand()*awnings.length)];
            box(0,.35,0,1,1.15,2.9,0x704329);
            box(0,.96,0,1.24,.12,3.1,0xf4cd83);
            for(const d of [-1.35,1.35]) box(.42*sign,1.15,d,.085,2.6,.085,0x43342b);
            for(let stripe=0;stripe<9;stripe++) {
              const color=stripe%2?0xffe6b2:shade;
              box(0,2.44,(stripe-4)*.38,2.25,.12,.385,color);
              box(-1.07*sign,2.25,(stripe-4)*.38,.1,.34,.385,color);
            }
            for(let l=0;l<5;l++) {
              box(0,1.1,(l-2)*.57,.89,.21,.52,0x916136);
              box(0,1.27,(l-2)*.57,.72,.19,.46,[0xef7d19,0xa5b844,0xd74328,0xe9bd32,0x5e943d][l]);
            }
          }
          site.claim(base.x,base.z,1.3);
        }
      }
      if(boards.length) group.add(new THREE.Mesh(mergeGeometries(boards),signs));
      props.count=count;
      if(count) {props.computeBoundingSphere();group.add(props);}
      towns.push(town);
    }
  }

  const events=encounters(scene,maps);
  const motion=trafficMotion(maps.map(m=>m.biome==="plains"?2:m.biome==="forest"?4:7)),traffic=trafficSchedule(maps,motion,events),contacts=trafficContact(fleet,motion);
  let nextWalk=0,previous=0;
  const pos=new THREE.Vector3();
  function update(elapsed:number,vehicle:Car,compact:boolean,camera:THREE.Camera,eventSeed?:number,riding=false) {
    const car=vehicle.mesh.position;
    if(!riding)contacts.begin(vehicle,elapsed);
    const m=camera.matrixWorld.elements;
    const behind=(x:number,y:number,z:number)=>compact &&
      (x-m[12])*m[8]+(y-m[13])*m[9]+(z-m[14])*m[10]>6;
    if(elapsed<previous)nextWalk=0;
    previous=elapsed;
    shadow.count=0;stopLights.count=0;
    for(const mesh of fleet) mesh.count=0;
    if(elapsed>=nextWalk){
    nextWalk=elapsed+.04;
    people.count=0;
    for(const town of towns) {
      if((town.x-car.x)**2+(town.z-car.z)**2>330**2) continue;
      for(const {a,b,seed} of town.walks) {
        if(people.count>3580) break;
        const phase=elapsed*(.26+seed%1*.1)+seed;
        pos.lerpVectors(a,b,.5-.48*Math.cos(phase));
        if(behind(pos.x,pos.y,pos.z)||pos.distanceToSquared(car)>(compact?95:155)**2) continue;
        const yaw=Math.atan2(b.x-a.x,b.z-a.z)+(Math.sin(phase)<0?Math.PI:0);
        const stride=.48*Math.sin(elapsed*7+seed)*Math.abs(Math.sin(phase));
        const shirt=shirts[Math.floor(seed)%shirts.length];
        const skin=seed%2<1?0xa76442:0xc78d63;
        const part=(x:number,y:number,z:number,w:number,h:number,l:number,color:number,pitch=0)=>{
          dummy.position.set(x,y,z).applyAxisAngle(up,yaw).add(pos);
          dummy.rotation.set(pitch,yaw,0,'YXZ');
          dummy.scale.set(w,h,l);
          dummy.updateMatrix();
          people.setMatrixAt(people.count,dummy.matrix);
          people.setColorAt(people.count++,tint.setHex(color));
        };
        part(0,1.06,0,.43,.66,.29,shirt);
        part(0,1.52,0,.29,.32,.29,skin);
        part(0,1.69,-.025,.32,.13,.31,seed%4<1?shirt:0x292323);
        part(0,1.34,.01,.46,.105,.31,0xf1c370);
        for(const s of [-1,1]) {
          const t=s*stride;
          part(s*.12,.42,-Math.sin(t)*.35,.18,.73,.2,0x293242,t);
          part(s*.12,.09,-Math.sin(t)*.69+.04,.19,.15,.31,0x2a2220,t);
          part(s*.28,1.08,Math.sin(t)*.29,.14,.57,.19,shirt,-t);
          part(s*.28,.77,Math.sin(t)*.56,.13,.15,.15,skin);
        }
      }
    }
    if(people.count){people.instanceMatrix.clearUpdateRanges();
      people.instanceMatrix.addUpdateRange(0,people.count*16);
      people.instanceColor!.clearUpdateRanges();
      people.instanceColor!.addUpdateRange(0,people.count*3);
      people.instanceMatrix.needsUpdate=true;people.instanceColor!.needsUpdate=true;}
    }
    events.update(elapsed,car.x,car.z,(type,obj,id)=>{
      const mesh=fleet[type];
      if(mesh.count>=mesh.instanceMatrix.count)return;
      const {x,y,z}=obj.position;
      if(!riding)contacts.sample(id,type,x,y,z,obj.rotation.y,0);
      mesh.setMatrixAt(mesh.count++,obj.matrix);
    },eventSeed);
    traffic(elapsed,car.x,car.z,(type,x,y,z,yaw,pitch,id,speed,kick,lift,tilt,braking,crush)=>{
      if(behind(x,y,z)&&(x-car.x)**2+(z-car.z)**2>15**2)return;
      const mesh=fleet[type];
      if(mesh.count>=mesh.instanceMatrix.count)return;
      if(!riding)contacts.sample(id,type,x,y+lift,z,yaw,speed);
      dummy.position.set(x,y+lift+Math.abs(kick)*.075,z);
      dummy.rotation.set(pitch+kick*.048+tilt,yaw,kick*(lift>.05?1:.083),'YXZ');
      dummy.scale.set(1+.08*crush,1-.57*crush,1-.25*crush);
      dummy.updateMatrix();
      mesh.setMatrixAt(mesh.count++,dummy.matrix);
      if(braking&&stopLights.count<=190){
        const [w,h,l]=tails[type];
        light.quaternion.copy(dummy.quaternion);
        for(const side of [-1,1]){
          light.position.set(side*w,h,l).applyMatrix4(dummy.matrix);light.updateMatrix();
          stopLights.setMatrixAt(stopLights.count++,light.matrix);
        }
      }
      if(shadow.count>=shadow.instanceMatrix.count)return;
      dummy.position.y=y+.045;
      dummy.rotation.set(pitch,yaw,0,'YXZ');
      dummy.scale.set(type===3?1.3:1.78,1,[3.8,4.25,4.75,2.25,4,6,7.3][type]).multiplyScalar(VEHICLE_SCALE);
      dummy.updateMatrix();
      shadow.setMatrixAt(shadow.count++,dummy.matrix);
    },compact?155:220);
    for(const mesh of [...fleet,shadow,stopLights]) mesh.instanceMatrix.needsUpdate=true;
  }
  return {populate,update,contacts,receive:motion.receive,broadcast:motion.broadcast};
}
