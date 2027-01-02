import {roulette,spinTime} from './roulette';
import sites from './sites.json';
import * as T from 'three';
import type {Car} from '../vehicles/car';
import type {Manifest} from './chunkFormat';
import type {multiplayer} from '../multiplayer';
import {roadPose} from './road';
import type {RouteData} from './chunkFormat';
import {exploration,type Handoff} from './discoveryActions';

const storms=['Dust storm','Monsoon / slick roads','Crosswinds','Hail / ice','Rockfall / dodge the boulders'];
import {draw,menu,tiers,odds} from '../../rewards.mjs';
const meals=menu.map(([name,tier])=>tiers[tier]+' / '+name);
const chances=tiers.map((tier,i)=>tier+' '+odds[i]+'%').join('  /  ');
type Online=ReturnType<typeof multiplayer>;
type Meal=[number,number];

export function roam(scene:T.Scene,online:Online,prepared:ReadonlyMap<Manifest,RouteData>){
  const rollUI=roulette();
  const hud=document.createElement('aside');
  hud.id='roam';
  hud.innerHTML='<div></div><button hidden></button>';
  const note=hud.querySelector('div')!,button=hud.querySelector('button')!;
  document.body.append(hud);
  let action:(()=>void)|undefined;
  button.onclick=()=>action?.();
  window.addEventListener('keydown',e=>{
    if(!action||e.repeat||e.isComposing||e.ctrlKey||e.altKey||e.metaKey)return;
    if(e.code!=='KeyE'&&e.key.toLowerCase()!=='e')return;
    if(document.querySelector('dialog[open]')||e.target instanceof HTMLElement&&(
      e.target.isContentEditable||e.target.matches('textarea,input:not([type=range],[type=checkbox],[type=button])')))return;
    e.preventDefault();
    action();
  },true);
  const fog=scene.fog as T.Fog,clear=fog.color.clone();
  const sun=scene.children.find(o=>o instanceof T.DirectionalLight) as T.DirectionalLight;
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=144;
  const ctx=canvas.getContext('2d')!;
  ctx.fillStyle='#124944';ctx.fillRect(0,0,512,144);ctx.strokeStyle='#ffd489';ctx.lineWidth=9;ctx.strokeRect(5,5,502,134);
  ctx.fillStyle='#fff1ca';ctx.font='bold 56px system-ui';ctx.textAlign='center';ctx.fillText('CHAI DHABA',256,74);
  ctx.font='bold 32px system-ui';ctx.fillText('STOP  /  SPIN',256,119);
  const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;
  const stand=new T.Group();scene.add(stand);
  const sign=new T.Sprite(new T.SpriteMaterial({map:tex}));
  sign.position.y=3;sign.scale.set(4,1.125,1);stand.add(sign);
  const stall=new T.Mesh(new T.BoxGeometry(3.6,2.6,2.1),new T.MeshLambertMaterial({color:0xdf8c37}));
  stall.position.y=.78;stand.add(stall);
  const roof=new T.Mesh(new T.BoxGeometry(4.2,.2,2.65),new T.MeshLambertMaterial({color:0x135655}));
  roof.position.y=2.14;stand.add(roof);
  const windowPanel=new T.Mesh(new T.BoxGeometry(3,.85,2.13),new T.MeshLambertMaterial({color:0x382f28}));
  windowPanel.position.y=1.34;stand.add(windowPanel);
  const rainPoints=new T.BufferAttribute(new Float32Array(320*6),3);
  const rain=new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({color:0xe1f9ff,transparent:true,opacity:.55}));
  rain.geometry.setAttribute('position',rainPoints);rain.frustumCulled=false;scene.add(rain);
  const ropePoints=new T.BufferAttribute(new Float32Array(4*6),3);
  const ropes=new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({color:0xffaa18}));
  ropes.geometry.setAttribute('position',ropePoints);ropes.frustumCulled=false;scene.add(ropes);
  const rocks=new T.InstancedMesh(new T.DodecahedronGeometry(1),new T.MeshLambertMaterial({color:0x866550,flatShading:true}),24);
  rocks.frustumCulled=false;rocks.count=0;scene.add(rocks);
  const rock=new T.Object3D(),hit=new Set<string>();
  let rockStart=-1;
  let activity=Math.random()**3,soloStart=-Infinity,soloKind=0,soloMeal:Meal|undefined;
  let locked=false,request=-Infinity,lastSave=0,owner=0,dropUntil=0,flipSince=0;
  let previous:Car|undefined;
  let handoff:Handoff|undefined,holding=false;
  const discover=exploration(scene,online,prepared);
  return {
    get locked(){return locked||holding},
    takeVehicle(){const pending=handoff;handoff=undefined;return pending},
    update(car:Car,m:Manifest,i:number,compact:boolean,water:boolean){
      const now=online.time,id=online.id,world=online.roam,p=car.mesh.position;
      if(owner!==id||previous!==car){
        locked=false;flipSince=dropUntil=0;request=-Infinity;
        if(owner!==id){lastSave=0;soloMeal=undefined;soloStart=-Infinity}
        owner=id;previous=car;
      }
      if(!id&&now>=soloStart+36){
        soloStart=now+6-Math.log1p(-Math.random())/(.00008+.018*activity);
        soloKind=Math.floor(Math.random()*5);
        if(Math.random()<.35)activity=Math.random()**3;
      }
      const [roll,start]=world?.weather??[soloKind,id?now+10:soloStart];
      const cliffs:Record<number,number>=sites[m.name as keyof typeof sites].cliffs;
      const high=m.road[i][1]>260,dry=m.biome==='desert';
      const town=m.landmarks.some(l=>Math.abs(i-l.roadIndex)<105&&!/ La$|Plains|Loops/.test(l.name));
      let nearCliff=false;
      if(roll===4)for(let j=Math.floor(i/12)*12-72;j<=i+72;j+=12)if(cliffs[j])nearCliff=true;
      const kind=roll===4&&nearCliff?4:
        town||m.biome==='plains'?(roll%2?1:2):
        high?(dry?[0,2,2,3,3]:[3,1,2,3,2])[roll]:
        dry?[0,2,2,0,2][roll]:[1,1,2,1,2][roll];
      const elapsed=now-start;
      const weight=T.MathUtils.clamp(Math.min(elapsed,36-elapsed)/2,0,1);
      const messages:string[]=[];
      if(elapsed>=-6&&elapsed<36)messages.push(storms[kind]+(elapsed<0?' in '+Math.ceil(-elapsed):' / '+Math.ceil(36-elapsed))+'s');
      fog.near=T.MathUtils.lerp(compact?215:310,kind===0?4:30,weight);
      fog.far=T.MathUtils.lerp(compact?760:1120,[93,215,510,148,380][kind],weight);
      fog.color.copy(clear).lerp(tints[kind],weight);
      sun.intensity=2.7-weight*1.55;
      car.gust=kind===2?weight*4*Math.sin(elapsed*1.65):0;
      car.traction=1-weight*[.14,.44,0,.66,0][kind];
      car.powerFactor=1;car.rocket=false;car.moon=false;
      rain.visible=weight>0;
      if(rain.visible){
        const wind=kind===0||kind===2||kind===4;
        rain.position.copy(p);
        rain.material.color.setHex([0xe6b575,0xbcdfff,0xdfd9ac,0xffffff,0x967451][kind]);
        rain.material.opacity=weight*[.55,.68,.36,.87,.28][kind];
        for(let j=0;j<320;j++){
          const z=(j*13.634)%32-16;
          const x=(j*7.337+now*(wind?14:2))%32-16;
          const y=wind?j*3.334%6+.55*Math.sin(now*3+j):12-(j*3.334+now*(kind===3?22:17))%16;
          rainPoints.setXYZ(j*2,x,y,z);
          rainPoints.setXYZ(j*2+1,x-(wind?.55:.05),y+(wind?.08:kind===1?.95:.16),z);
        }
        rainPoints.needsUpdate=true;
      }
      const pQuat=car.mesh.quaternion;
      rocks.count=0;
      if(kind===4&&elapsed>=0&&elapsed<36){
        if(rockStart!==start){rockStart=start;hit.clear()}
        // The same sample, clock and wave produce the same rock on every client.
        for(let j=Math.max(0,Math.floor((i-72)/12)*12);j<=i+72&&j<m.road.length;j+=12){
          if(!cliffs[j])continue;
          const wave=Math.floor((elapsed+j%7)/5);
          const t=(elapsed+j%7)%5;
          const pose=roadPose(m.road,j);
          const side=Math.sign(cliffs[j])*(t<2?16-5.5*t:5-3.75*(t-2));
          const radius=(.62+.21*Math.sin(j+wave))*Math.min(1,(5-t)*3,(36-elapsed)*3);
          rock.position.set(pose.x+Math.cos(pose.yaw)*side,pose.y+radius+Math.abs(cliffs[j])*Math.max(0,1-t*.5)**2+.38*Math.abs(Math.sin(t*5)),pose.z-Math.sin(pose.yaw)*side);
          rock.rotation.set(t*3,j,t*2);rock.scale.setScalar(radius);rock.updateMatrix();
          rocks.setMatrixAt(rocks.count++,rock.matrix);
          const key=m.name+'/'+j+'/'+wave;
          if(online.seat?.rider===id||locked||hit.has(key)||Math.abs(rock.position.y-p.y)>radius+1)continue;
          const dx=rock.position.x-p.x,dz=rock.position.z-p.z;
          const yaw=Math.atan2(2*(pQuat.x*pQuat.z+pQuat.w*pQuat.y),1-2*(pQuat.x**2+pQuat.y**2));
          if(Math.abs(dx*Math.cos(yaw)-dz*Math.sin(yaw))>radius+car.spec.halfSize.x*.8||
             Math.abs(dx*Math.sin(yaw)+dz*Math.cos(yaw))>radius+car.spec.halfSize.z*.8)continue;
          hit.add(key);
          const [vx,vz]=car.motion,scale=car.spec.heavy?.08:.46;
          car.receiveImpact([-vx*scale,-vz*scale,0,0,scale*Math.sign(side),scale*7],p.toArray());
        }
        rocks.instanceMatrix.needsUpdate=true;
      }
      holding=false;
      const disabled=!!(online.mode?.nav&&online.mode.role);
      if(online.seat?.rider===id){
        discover(car,disabled,messages,m.name);
        locked=false;action=undefined;button.hidden=true;note.textContent=messages.join(' / ');
        stand.visible=false;return false;
      }
      const people=online.markers();
      const rows=world?.players??[],me=rows.find(r=>r[0]===id);
      const pos=(n:number)=>n===id?p:people.find(a=>a.id===n);
      const name=(n:number)=>people.find(a=>a.id===n)?.name.replace(' [SOS]','')??'Driver';
      const d=m.road[i],distance=Math.hypot(p.x-d[0],p.z-d[2]);
      const q=car.mesh.quaternion,flipped=1-2*(q.x*q.x+q.z*q.z)<.15;
      if(car.peakDrop>=8){dropUntil=now+8;car.peakDrop=0}
      if(flipped&&now<dropUntil)dropUntil=now+2;

      const exempt=water||p.y< -200||now<dropUntil;
      const canTow=id&&people.length>0&&!(online.mode?.nav&&online.mode.role);
      if(!flipped||distance>100)flipSince=0;else if(!flipSince)flipSince=now;
      const crash=performance.now()-car.crashAt<1800;
      const saved=me?.[4]??0;
      if(saved>lastSave){
        lastSave=saved;
        if(locked&&!exempt){
          const dest=i+4<m.road.length?i+4:i-4;
          car.placeAt(roadPose(m.road,Math.max(0,dest)));
        }
        locked=false;request=-Infinity;car.crashAt=-Infinity;flipSince=0;
      }
      if(exempt||!canTow){
        if(me?.[1]&&now-request>.2){online.act('clear');request=now}
        locked=false;car.crashAt=-Infinity;
      }else if(me?.[1])locked=true;
      else if((!lastSave||now-lastSave>3)&&(crash||flipSince&&now-flipSince>.55||locked)){
        locked=true;
        if(now-request>.45){online.act('sos');request=now}
      }
      let ropeCount=0,helper=false,offer=0,range=Infinity;
      for(const [target,stuck,tug,buff] of rows){
        const a=pos(target);
        if(!a)continue;
        if(tug){
          const b=pos(tug[0]);
          if(!b)continue;
          ropePoints.setXYZ(ropeCount++,a.x,a.y+.3,a.z);
          ropePoints.setXYZ(ropeCount++,b.x,b.y+.3,b.z);
          if(tug[0]===id||target===id){
            helper=tug[0]===id;
            messages.push('Winching / hold still '+Math.max(0,Math.ceil(tug[1]+5-now))+'s');
          }
          if(target===id&&locked){
            const t=T.MathUtils.clamp((now-tug[1])/5,0,1);
            const dx=b.x-tug[2],dz=b.z-tug[4],fraction=t*Math.max(0,1-9/Math.max(1,Math.hypot(dx,dz)));
            car.placeAt({x:tug[2]+dx*fraction,z:tug[4]+dz*fraction,y:T.MathUtils.lerp(tug[3],b.y,t)+2*Math.sin(Math.PI*t)-.35,yaw:Math.atan2(dx,dz)});
          }
        }else if(stuck&&target!==id){
          const r=Math.hypot(a.x-p.x,a.y-p.y,a.z-p.z);
          if(r<range){offer=target;range=r}
        }
        if(target!==id&&buff&&buff[1]-now<=25&&buff[1]-now>21)messages.push(name(target)+' drew '+meals[buff[0]]);
      }
      ropes.visible=ropeCount>0;ropes.geometry.setDrawRange(0,ropeCount);ropePoints.needsUpdate=true;
      const index=12+Math.round((i-12)/200)*200;
      const stop=m.road[index];
      const metres=stop?Math.hypot(p.x-stop[0],p.y-stop[1],p.z-stop[2]):Infinity;
      stand.visible=metres<300;
      if(stand.visible){
        const {x,y,z,yaw}=roadPose(m.road,index);
        stand.position.set(x+6.8*Math.cos(yaw),y,z-6.8*Math.sin(yaw));stand.rotation.y=yaw-Math.PI/2;
      }
      const meal=id?me?.[3]:soloMeal;
      rollUI.update(meal,now);
      if(meal&&meal[1]>now&&meal[1]-now<=25){
        const [k,end]=meal;
        messages.push(meals[k]+' / '+Math.ceil(end-now)+'s');
        const age=25-(end-now);
        const [,,,,power,grip,mode]=menu[k];
        const phase=mode==='chaos'?['rocket','moon','ice'][Math.floor(age/3)%3]:mode;
        if(mode==='chaos')messages.push(phase!.toUpperCase());
        if(mode==='storm'){car.gust=0;car.traction=1}
        car.powerFactor=mode==='rush'&&age%4<1.6?3:power;
        car.traction*=phase==='ice'?.28:grip;
        car.rocket=phase==='rocket'&&age%3<1.35;
        car.moon=phase==='moon';
      }
      action=undefined;
      const stopped=Math.abs(car.speed)<1.4;
      if(saved&&now-saved<3)messages.push('Recovered / back on the road');
      if(locked&&!me?.[2])messages.unshift('SOS / Friend needed to tow you. R locked');
      else if(!locked&&!helper){
        if(offer&&range<=120){
          if(stopped){button.textContent='Tow '+name(offer)+' (E)';action=()=>online.act('tow',offer)}
          else messages.push('Stop to tow '+name(offer));
        }else{
          if(offer)messages.push('SOS / '+name(offer)+' '+Math.round(range)+' m / M map');
          if(metres<16){
            if(meal&&meal[1]+15>now){if(meal[1]<=now)messages.push('Dhaba opens in '+Math.ceil(meal[1]+15-now)+'s')}
            else if(!stopped)messages.push('Stop for Dhaba Roulette');
            else{
              messages.push(chances);button.textContent='Spin Dhaba Roulette (E)';
              action=()=>{action=undefined;rollUI.arm();if(id)online.act('spin');else soloMeal=[draw(),now+25+spinTime]};
            }
          }else if(metres<110)messages.push('Chai Dhaba / '+Math.round(metres)+' m');
        }
      }
      const interaction=discover(car,disabled||locked||helper||water,messages,m.name);
      holding=!!interaction.hold;
      handoff=interaction.handoff;
      const dancing=interaction.beatPhase!==undefined;
      button.classList.toggle('dhol',dancing);
      if(dancing)button.style.setProperty('--beat',100*interaction.beatPhase!+'%');
      button.classList.toggle('strike',interaction.label==='HIT NOW (E)');
      if(holding)action=undefined;
      if(interaction.run&&interaction.label&&(dancing||!(offer&&range<=120))){
        if(button.textContent!==interaction.label)button.textContent=interaction.label;
        action=interaction.run;
      }
      button.hidden=!action;
      const text=messages.slice(0,4).join('  |  ');
      if(note.textContent!==text)note.textContent=text;
      return helper||locked||holding;
    }
  };
}
const tints=[0xe7b574,0x8299ac,0xc7c6b2,0xcadce6,0xdcc7af].map(c=>new T.Color(c));
