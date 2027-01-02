import type {Activity,Request} from '../explore.mjs';
import {voiceChat,type VoiceMessage} from './voice';
import type {Recoil} from './world/trafficContact';
import * as THREE from 'three';
import {vehicleSpec} from './vehicles/garage';
import { VEHICLES, VEHICLE_SCALE,vehicleIndex } from './vehicles/specs';
import {coachwork} from './world/coachwork';
import {createModel,createWheel} from './vehicles/carModel';
import type {Car} from './vehicles/car';
import type {Manifest} from './world/chunkFormat';
import './rooms.css';

type Pose=[number,number,number,number,number,number,number,number,number,number,number,string,number,...number[]];
export type Roam={discoveries?:Activity[],seed:number,weather:[number,number],players:[number,boolean,[number,number,number,number,number]|null,[number,number]|null,number][]};
export type RadioState={id:number,name:string,src:string,pos:number,playing:boolean,at:number};
export type Guide={role:string,driver:number,name:string,nav?:number,count:number,end?:number,result:string,target?:number[]};
type Seat={driver:number,rider:number,name:string,pose?:Pose};
type Snapshot={occupants?:number,seat?:Seat|null,request?:{id:number,name:string},notice?:string,cabin?:RadioState|null,mode?:Guide|null,cue?:string,leader?:[string,number]|null,voice?:VoiceMessage,radio?:RadioState|null,roam?:Roam,recoil?:Recoil,drivers?:[number,string,Pose][],id?:number,clock?:number,ping?:number,other?:number,hit?:number[],at?:number[],style?:number};
const models=new Map<number,THREE.Group>();
const silhouettes=new Map<number,THREE.Mesh>();
function distant(style:number,tuned:boolean){
  const key=style+(tuned?8:0);
  if(!silhouettes.has(key)){
    const proxy=coachwork(style===1?'sedan':style===2?'taxi':'van',tuned?vehicleSpec(style,true).color:undefined);
    const mesh=new THREE.Mesh(proxy.geometry,proxy.material);
    mesh.geometry.translate(0,-.64,0);
    silhouettes.set(key,mesh);
  }
  return silhouettes.get(key)!.clone();
}
function avatar(style:number,studio:THREE.Texture,tuned:boolean) {
  const spec=vehicleSpec(style,tuned);
  const key=style+(tuned?8:0);
  if(!models.has(key)){
    const frame=new THREE.Group();
    frame.scale.setScalar(VEHICLE_SCALE);
    frame.add(createModel(spec,false));
    for(const end of [1,-1])for(const side of spec.bike?[0]:[-1,1]){
      const wheel=createWheel(spec.wheelRadius,spec.bike,true);
      wheel.position.set(side*spec.halfSize.x*.91,-.412,end*spec.wheelbase/2);
      // Remote wheels need no local physics callbacks.
      wheel.traverse(o=>{o.onBeforeRender=THREE.Object3D.prototype.onBeforeRender;});
      frame.add(wheel);
    }
    frame.traverse(o=>{
      const m=(o as THREE.Mesh).material as THREE.MeshStandardMaterial;
      if(m){m.envMap=studio;m.envMapIntensity=.72;}
    });
    models.set(key,frame);
  }
  return models.get(key)!.clone();
}

export function multiplayer(scene:THREE.Scene,camera:THREE.Camera,studio:THREE.Texture,receive:(e:Recoil)=>void) {
  const ui=document.createElement('aside');
  ui.id='convoy';
  ui.innerHTML=`<button id="room-toggle" aria-expanded="false">Multiplayer</button>
    <section hidden><header>Drive together <small>Up to 8</small></header>
    <form><label>Driver name<input id="driver" maxlength="18" autocomplete="off"></label>
    <label>Room code<input id="room-code" maxlength="6" placeholder="6 characters" autocomplete="off"></label>
    <div><button type="button" id="create">Create room</button><button>Join</button></div></form>
    <article hidden><strong id="room-title"></strong><div id="drivers"></div>
    <div><button id="invite">Copy invite</button><button id="leave">Leave</button></div></article>
    <output aria-live="polite"></output></section>`;
  document.body.appendChild(ui);
  const el=<T extends HTMLElement=HTMLElement>(sel:string)=>ui.querySelector<T>(sel)!;
  const toggle=el('button'),panel=el('section'),form=el('form'),room=el('article'),status=el('output');
  const name=el<HTMLInputElement>('#driver'),code=el<HTMLInputElement>('#room-code');
  name.value=sessionStorage.getItem('driver')||'Driver '+Math.floor(100+Math.random()*900);
  const show=(open:boolean)=>{panel.hidden=!open;toggle.setAttribute('aria-expanded',String(open));};
  toggle.onclick=()=>show(!!panel.hidden);
  ui.addEventListener('keydown',e=>{
    if(e.key==='Escape'){show(false);toggle.blur();}
    if(e.target instanceof HTMLInputElement)e.stopPropagation();
  });
  ui.addEventListener('focusin',e=>{if(e.target instanceof HTMLInputElement) window.dispatchEvent(new Event('blur'));});
  let mode:Guide|null=null,cue='',until=0,leader:[string,number]|null=null;
  const guide=document.createElement('fieldset');
  guide.innerHTML='<legend>Blind Navigator</legend><p>Two drivers, three checkpoints, three minutes. Join audio first or use map directions.</p><button>Drive</button><p></p>';
  room.append(guide);
  const role=guide.querySelector('button')!,hint=guide.lastElementChild!;
  function command(action:string){
    if(own&&socket?.readyState===1)socket.send(JSON.stringify({guide:action}));
  }
  function setMode(g:Guide|null){
    cue='';mode=g?.result?null:g;
    role.textContent=!mode?'Drive':mode.role?'Return to free roam':mode.nav?'Round in progress':'Navigate';
    role.disabled=!!seat||!!mode?.nav&&!mode.role;
    hint.textContent=g?.result||(!mode?'':mode.nav?'Driver - '+mode.name:mode.name+' needs a navigator');
    if(mode?.role&&mode.nav)show(false);
  }
  role.onclick=()=>command(!mode?'drive':mode.role?'quit':'navigate');
  let radio:RadioState|null=null;
  let roam:Roam|undefined;
  let socket:WebSocket|undefined,own=0,roomCode='',lastSend=0,stage='',index=0,retry=0;
  const voice=voiceChat(ui,voice=>{
    if(own&&socket?.readyState===1)socket.send(JSON.stringify({voice}));
  });
  let offset=0,bestRTT=Infinity,lastPing=-Infinity,local:Car|undefined;
  type Peer={tuned?:boolean,model?:THREE.Group,proxy?:THREE.Mesh,style:number,tag:HTMLElement,pos:THREE.Vector3,rot:THREE.Quaternion,
    target:THREE.Vector3,orientation:THREE.Quaternion,state:Pose,button:HTMLButtonElement,ride:HTMLButtonElement,spin:number};
  const peers=new Map<number,Peer>();
  let seat:Seat|null=null,cabin:RadioState|null=null;
  const requestBox=document.createElement('fieldset'),exit=document.createElement('button');
  requestBox.hidden=exit.hidden=true;
  room.prepend(requestBox,exit);
  let askTimer=0;
  function ride(action:string,target=0){
    if(own&&socket?.readyState===1)socket.send(JSON.stringify({seat:action,target}));
  }
  exit.onclick=()=>ride('exit');
  function setSeat(next:Seat|null){
    seat=next;cabin=null;requestBox.hidden=true;exit.hidden=!seat;role.disabled=!!seat||!!mode?.nav&&!mode.role;
    if(seat){
      exit.textContent=(seat.driver===own?'Drop off ':'Leave ride with ')+seat.name;
      status.textContent=seat.driver===own?seat.name+' is riding with you.':'Open Radio to share music.';
      show(false);
    }
    for(const peer of peers.values())peer.button.hidden=peer.ride.hidden=!!seat;
  }
  function invite(req:{id:number,name:string}){
    clearTimeout(askTimer);
    requestBox.replaceChildren(document.createTextNode(req.name+' wants to ride and control the car radio. '));
    for(const action of ['accept','decline']){
      const button=document.createElement('button');
      button.textContent=action==='accept'?'Accept ride':'Decline';
      button.onclick=()=>{requestBox.hidden=true;ride(action,req.id)};
      requestBox.append(button);
    }
    requestBox.hidden=false;show(true);requestBox.scrollIntoView({block:'nearest'});
    askTimer=window.setTimeout(()=>{requestBox.hidden=true},30000);
  }
  const rideFrame=new THREE.Group();
  function passenger(dt:number){
    if(!seat||seat.rider!==own||!seat.pose)return;
    const state=seat.pose,peer=peers.get(seat.driver);
    if(peer){
      const t=1-Math.exp(-24*dt);
      peer.pos.lerp(peer.target,t);peer.rot.slerp(peer.orientation,t);
    }
    rideFrame.rotation.z=state[9];
    return {state,spec:vehicleSpec(state[0],state[17]===1),frame:rideFrame,pos:peer?.pos,rot:peer?.rot,name:seat.name};
  }
  function remove(id:number){
    const peer=peers.get(id)!;
    peer.tag.remove();peer.button.parentElement?.remove();
    if(peer.model)scene.remove(peer.model);
    if(peer.proxy)scene.remove(peer.proxy);
    peers.delete(id);
  }
  function address(route:string,sample:number){
    const url=new URL(location.href);
    url.searchParams.set('room',roomCode);
    url.searchParams.set('route',route);
    url.searchParams.set('meet',String(sample));
    url.searchParams.delete('at');
    return url;
  }
  function leave(){
    clearTimeout(retry);
    const old=socket;socket=undefined;old?.close();
    peers.forEach((_,id)=>remove(id));
    setSeat(null);setMode(null);leader=null;voice.room(0);radio=null;own=0;roomCode='';status.textContent='';
    form.hidden=false;room.hidden=true;toggle.textContent='Multiplayer';
    const url=new URL(location.href);
    url.searchParams.delete('room');url.searchParams.delete('meet');
    history.replaceState(null,'',url);
  }
  function connect(value:string){
    if(!/^[A-Z0-9]{6}$/.test(value)){status.textContent='Enter a six-character code.';return;}
    roomCode=value;code.value=value;
    sessionStorage.setItem('driver',name.value.trim());
    status.textContent='Connecting…';
    const url=new URL('/drive',location.href);
    url.protocol=location.protocol==='https:'?'wss:':'ws:';
    url.searchParams.set('room',value);url.searchParams.set('name',name.value);
    const ws=socket=new WebSocket(url);
    form.hidden=true;room.hidden=false;
    el('#room-title').textContent='Room '+value;
    ws.onmessage=e=>{
      if(socket!==ws)return;
      const msg=JSON.parse(e.data) as Snapshot;
      if(msg.seat!==undefined)setSeat(msg.seat);
      if(msg.cabin!==undefined)cabin=msg.cabin;
      if(msg.notice)status.textContent=msg.notice;
      if(msg.request)invite(msg.request);
      if(msg.mode!==undefined){setMode(msg.mode);if(msg.mode?.result){cue=msg.mode.result;until=performance.now()+4500}return}
      if(msg.cue){cue=msg.cue;until=performance.now()+3500;return}
      if(msg.leader!==undefined)leader=msg.leader;
      if(msg.voice){voice.receive(msg.voice);return}
      if(msg.radio!==undefined){radio=msg.radio;return}
      if(msg.recoil){receive(msg.recoil);return;}
      if(!seat?.pose&&msg.hit&&msg.at&&local&&vehicleIndex(local.spec)===msg.style){
        const peer=peers.get(msg.other!);
        if(peer?.model?.visible && msg.clock!==undefined && performance.now()+offset-msg.clock<240 &&
          peer.pos.distanceToSquared(local.mesh.position)<(local.spec.heavy||VEHICLES[peer.style]?.heavy?11:6.5)**2 &&
          Math.abs(peer.pos.y-local.mesh.position.y)<1.5)local.receiveImpact(msg.hit,msg.at);
        return;
      }
      if(msg.ping!==undefined&&msg.clock!==undefined){
        const now=performance.now(),rtt=now-msg.ping;
        if(rtt<=bestRTT+5){
          offset=msg.clock-(msg.ping+now)/2;
          bestRTT=Math.min(bestRTT,rtt);
        }
        return;
      }
      if(msg.id){
        offset=(msg.clock??0)-performance.now();bestRTT=Infinity;lastPing=-Infinity;
        roam=undefined;own=msg.id;voice.room(own);
        if(local)publish(ws,local);
        const here=new URL(location.href);here.searchParams.set('room',value);
        history.replaceState(null,'',here);
        status.textContent='Invite friends or select a driver to meet them.';
        return;
      }
      if(!msg.drivers)return;
      roam=msg.roam;
      const seen=new Set<number>();
      for(const [id,label,state] of msg.drivers){
        if(id===own)continue;
        seen.add(id);
        let peer=peers.get(id);
        if(!peer){
          const tag=document.createElement('span'),button=document.createElement('button');
          tag.className='driver-label';tag.textContent=label;tag.hidden=true;document.body.appendChild(tag);
          button.textContent=label+'  ·  Meet';const row=document.createElement('div'),ask=document.createElement('button');
          ask.textContent='Ride';ask.onclick=()=>ride('ask',id);
          row.append(button,ask);el('#drivers').appendChild(row);
          button.hidden=ask.hidden=!!seat;
          peer={tag,button,ride:ask,style:-1,state,pos:new THREE.Vector3(),rot:new THREE.Quaternion(),
            target:new THREE.Vector3(),orientation:new THREE.Quaternion(),spin:0};
          peers.set(id,peer);
          button.onclick=()=>{location.href=address(peer!.state[11],peer!.state[12]).href;};
        }
        const stranded=roam?.players.find(row=>row[0]===id)?.[1];
        const tag=label+(stranded?' [SOS]':'');
        if(peer.tag.textContent!==tag)peer.tag.textContent=tag;
        if(seat?.driver===id)seat.pose=state;
        peer.state=state;
        peer.target.set(state[1],state[2],state[3]);
        peer.orientation.set(state[4],state[5],state[6],state[7]).normalize();
        if(peer.style<0||peer.pos.distanceToSquared(peer.target)>625){
          peer.pos.copy(peer.target);peer.rot.copy(peer.orientation);
        }
      }
      peers.forEach((_,id)=>{if(!seen.has(id))remove(id);});
      const title=value+'  ·  '+(msg.occupants??peers.size+1)+'/8';
      if(toggle.textContent!==title)toggle.textContent=title;
    };
    ws.onclose=e=>{
      if(socket!==ws)return;
      peers.forEach((_,id)=>remove(id));setSeat(null);setMode(null);leader=null;voice.room(0);radio=null;own=0;
      if(e.code===4001){leave();status.textContent='Room full.';return;}
      toggle.textContent='Reconnecting…';status.textContent='Server unavailable. Retrying…';
      retry=window.setTimeout(()=>connect(value),3000);
    };
  }
  el('#create').onclick=()=>connect(Array.from(crypto.getRandomValues(new Uint8Array(6)),x=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[x%32]).join(''));
  form.onsubmit=e=>{e.preventDefault();connect(code.value.trim().toUpperCase());};
  el('#leave').onclick=leave;
  el('#invite').onclick=async()=>{
    const link=address(stage,index).href;
    try{await navigator.clipboard.writeText(link);status.textContent='Invite copied. Share it with your friends.';}
    catch{window.prompt('Copy this invite',link);}
  };
  function publish(ws:WebSocket,car:Car){
    if(seat?.rider===own)return;
    const p=car.mesh.position,q=car.mesh.quaternion;
    ws.send(JSON.stringify([vehicleIndex(car.spec),p.x,p.y,p.z,q.x,q.y,q.z,q.w,
        car.speed,car.vehicleLean,car.wheelSteer,stage,index,...car.motion,car.damage,car.spec.tuned?1:0]));
  }
  const invited=new URLSearchParams(location.search).get('room');
  if(invited){show(true);connect(invited.toUpperCase());}
  const projected=new THREE.Vector3();
  function update(dt:number,car:Car,m:Manifest,i:number){
    local=car;stage=m.name;index=i;
    const p=car.mesh.position,q=car.mesh.quaternion;
    const now=performance.now();
    if(socket?.readyState===1 && own && now-lastSend>=50 && socket.bufferedAmount<8192){
      if(now-lastPing>3000){lastPing=now;socket.send(JSON.stringify({ping:now}));}
      lastSend=now;
      publish(socket,car);
    }

    for(const [id,peer] of peers){
      const riding=seat?.driver===id;
      const state=peer.state,style=state[0],spec=VEHICLES[style];
      const distance=p.distanceToSquared(peer.target);
      const near=distance<(spec.bike?110:220)**2;
      if(peer.proxy)peer.proxy.visible=false;
      if(!near){
        if(peer.model)peer.model.visible=false;
        peer.tag.hidden=true;
        continue;
      }
      const tuned=state[17]===1;
      if(peer.style!==style||peer.tuned!==tuned){
        peer.tuned=tuned;
        if(peer.proxy)scene.remove(peer.proxy);
        peer.proxy=undefined;
        if(peer.model)scene.remove(peer.model);
        peer.model=undefined;
        peer.style=style;
      }
      const simplified=!spec.heavy&&!spec.bike&&distance>35**2 && !state[16];
      if(!simplified&&!peer.model){
        if(peer.model)scene.remove(peer.model);
        peer.model=avatar(style,studio,tuned);
        peer.style=style;scene.add(peer.model);
      }

      if(simplified&&!peer.proxy){
        peer.proxy=distant(style,tuned);
        scene.add(peer.proxy);
      }
      if(peer.model)peer.model.visible=!simplified;
      const model=simplified?peer.proxy!:peer.model!;
      const t=1-Math.exp(-29*dt);
      if(!riding){peer.pos.lerp(peer.target,t);peer.rot.slerp(peer.orientation,t)}
      model.visible=!riding||!document.querySelector<HTMLInputElement>('#cockpit')?.checked;model.position.copy(peer.pos);model.quaternion.copy(peer.rot);
      model.rotateZ(state[9]);
      const damage=state[16]??0;
      if(!simplified)model.children[0].scale.set(1+.05*damage,1-.44*damage,1-.22*damage);
      peer.spin=(peer.spin+state[8]*dt/(spec.wheelRadius*VEHICLE_SCALE))%(2*Math.PI);
      for(let k=1;k<model.children.length;k++){
        const wheel=model.children[k];
        wheel.rotation.set(peer.spin,wheel.position.z>0?state[10]:0,0,'YXZ');
      }
      projected.copy(peer.pos);projected.y+=spec.heavy?3.1:1.95;projected.project(camera);
      peer.tag.hidden=riding||Math.abs(projected.z)>1||Math.abs(projected.x)>1||Math.abs(projected.y)>1;
      if(!peer.tag.hidden)peer.tag.style.transform='translate('+((projected.x+1)*innerWidth/2)+'px,'+((1-projected.y)*innerHeight/2)+'px) translate(-50%,-100%)';
    }
  };
  const relative=new THREE.Vector3();
  function engineSounds(play:(id:number,spec:typeof VEHICLES[number],speed:number,level:number,side:number)=>void,listener:THREE.Vector3){
    for(const [id,peer] of peers){
      if(id===seat?.driver)continue;
      relative.subVectors(peer.pos,listener);
      const distance=relative.length();
      if(distance>=48)continue;
      const side=relative.transformDirection(camera.matrixWorldInverse).x;
      play(id,VEHICLES[peer.state[0]],peer.state[8],.42*(1-distance/48)**2,side);
    }
  }
  return {update,passenger,engineSounds,get seat(){return seat},command,guideMenu(){
    show(true);
    if(!own)status.textContent='Create or join a room, then choose Drive or Navigate.';
    else guide.scrollIntoView({block:'nearest'});
  },get mode(){return mode},get leader(){return leader},get cue(){return performance.now()<until?cue:''},
    score(streak:number){if(own&&socket?.readyState===1)socket.send(JSON.stringify({streak}))},
    get radio(){return seat?cabin:radio},
    tune(op:string,src='',pos=0,playing=false){
      if(own&&socket?.readyState===1)socket.send(JSON.stringify({radio:{op,src,pos,playing,cabin:!!seat}}))
    },get id(){return own},get roam(){return own?roam:undefined},
    discover(site:Request){
      if(own&&socket?.readyState===1)socket.send(JSON.stringify({action:'discover',site}));
    },
    act(action:string,target=0){if(own&&socket?.readyState===1)socket.send(JSON.stringify({action,target}))},
    sendRecoil(e:Recoil){
    if(own&&socket?.readyState===1)socket.send(JSON.stringify({recoil:e}));
  },markers:()=>Array.from(peers,([id,p])=>({
    id,yaw:Math.atan2(2*(p.state[4]*p.state[6]+p.state[7]*p.state[5]),1-2*(p.state[4]**2+p.state[5]**2)),y:p.target.y,name:p.tag.textContent||'Driver',x:p.target.x,z:p.target.z
  })),get connected(){return own!==0;},get time(){return (performance.now()+(own?offset:0))/1000;}};
}
