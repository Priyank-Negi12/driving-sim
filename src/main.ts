import {engineAudio} from './vehicles/engineAudio';
import './hud.css';
import {setupRadio} from './radio';
import {roam} from './world/roam';
import {setupTouch,touchControls} from './input/touch';
import {createCabin} from './camera/cabin';
import {stunts} from './ui/stunts';
import {spans,title} from './world/crossings';
import {atlas} from './ui/atlas';
import { multiplayer } from './multiplayer';
import { vehiclePass } from './vehicles/vehiclePass';
import { brakeLights } from './vehicles/carModel';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {adaptiveResolution} from './resolution';
import { CONFIG, QUALITY } from './config';
import { createScene } from './world/scene';
import { createFpsCounter } from './ui/fps';
import { createControls } from './input/keyboard';
import { createPhysics, FIXED_STEP } from './physics/world';
import { Car } from './vehicles/car';
import {garage} from './vehicles/garage';
import { VEHICLES,vehicleIndex } from './vehicles/specs';
import { createFollowCamera } from './camera/followCamera';
import { useRockScan } from './world/scans';
import { waterAt } from './world/water';
import { roadPose } from './world/road';

import { createNetwork } from './world/network';
setupTouch();
const home=document.querySelector<HTMLDialogElement>('#home')!;
const play=document.querySelector<HTMLButtonElement>('#play')!;
const field=(id:string)=>document.querySelector<HTMLInputElement>('#'+id)!;
const cockpit=field('cockpit'),fov=field('fov'),counter=field('counter'),hints=field('hints');
const engineVolume=field('engineVolume');
engineVolume.value=localStorage.getItem('drive.engineVolume')??'55';
const motors=engineAudio(home,engineVolume);
fov.value=localStorage.getItem('drive.fov')??'73';
for(const item of [cockpit,counter,hints])item.checked=(localStorage.getItem('drive.'+item.id)??(item===cockpit?'0':'1'))==='1';
function preferences(){
  localStorage.setItem('drive.engineVolume',engineVolume.value);
  document.querySelector('#engineLevel')!.textContent=engineVolume.value+'%';
  for(const item of [cockpit,counter,hints])localStorage.setItem('drive.'+item.id,item.checked?'1':'0');
  localStorage.setItem('drive.fov',fov.value);
  document.querySelector('#angle')!.textContent=fov.value+'\u00b0';
  document.getElementById('fps')!.hidden=!counter.checked;
  document.getElementById('help')!.hidden=!hints.checked;
}
preferences();
home.oninput=preferences;
const startScreen=document.getElementById('startScreen')!;
let opener:HTMLButtonElement|undefined;
function backToMenu(){
  home.querySelectorAll('section').forEach(section=>section.hidden=section!==startScreen);
  opener?.focus();
}
home.querySelectorAll<HTMLButtonElement>('[data-panel]').forEach(button=>{
  button.onclick=()=>{
    opener=button;
    startScreen.hidden=true;
    const panel=document.getElementById(button.dataset.panel!)!;
    panel.hidden=false;
    panel.querySelector<HTMLElement>('input,button')?.focus();
  };
});
home.querySelectorAll<HTMLButtonElement>('[data-back]').forEach(button=>button.onclick=backToMenu);
home.oncancel=e=>{
  e.preventDefault();
  if(startScreen.hidden)backToMenu();
  else if(!play.disabled)play.click();
};
home.addEventListener('keydown',event=>{
  if(!['ArrowDown','ArrowUp'].includes(event.key)||startScreen.hidden)return;
  event.preventDefault();
  const items=Array.from(startScreen.querySelectorAll<HTMLButtonElement>('button:enabled'));
  const index=items.findIndex(item=>item===document.activeElement);
  items[(index+(event.key==='ArrowDown'?1:-1)+items.length)%items.length]?.focus();
});
window.addEventListener('keydown',e=>{
  if(home.open)return;
  if(e.target instanceof HTMLInputElement||document.querySelector('#atlas[open]'))return;
  if(e.code==='Escape'&&!e.repeat){home.showModal();e.preventDefault();e.stopImmediatePropagation()}
  if(e.code==='KeyV'&&!e.repeat){cockpit.checked=!cockpit.checked;preferences()}
},true);
const renderer = new THREE.WebGLRenderer({ antialias: QUALITY==='high', powerPreference:'high-performance' });
const resolution=adaptiveResolution(QUALITY);
const currentRatio=()=>resolution.ratio(innerWidth,innerHeight,Math.min(devicePixelRatio,CONFIG.maxPixelRatio));
let worldRatio=currentRatio();
document.addEventListener('visibilitychange',resolution.reset);
renderer.shadowMap.enabled = CONFIG.shadowMapSize > 0;
renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping; // film-like handling of bright light
document.body.appendChild(renderer.domElement);

const { scene, follow } = createScene();
const world = await createPhysics();
// Start vehicle: ?vehicle=1 to 6 in the address.
const chosen = Number(new URLSearchParams(location.search).get('vehicle') ?? 1) - 1;
const collection=garage(localStorage);
let car = new Car(world,collection.select(chosen)??collection.select(0));
scene.add(car.mesh);

const placeLabel = document.getElementById('place')!;
placeLabel.textContent = 'Loading Ladakh...';
// The stage comes from ?route=name in the address, or the menu at the top right.
const stage = new URLSearchParams(location.search).get('route') ?? 'delhi_chandigarh';
const goTo = (name: string) => {
  const address = new URL(location.href);
  address.searchParams.set('route', name);
  address.searchParams.delete('at');
  address.searchParams.delete('meet');
  address.searchParams.set('vehicle', String(vehicleIndex(car.spec) + 1));
  sessionStorage.setItem("routeChange","1");
  location.href = address.href;
};
const menu = document.getElementById('stage') as HTMLSelectElement;
menu.value = stage;
menu.setAttribute('aria-label','Choose route');
const routeBar=document.createElement('div');
routeBar.id='routeBar';
menu.before(routeBar);
const progress=document.createElement('i');
routeBar.append(menu,progress);
menu.addEventListener('change', () => goTo(menu.value));
const wanted = new URLSearchParams(location.search).get('at')?.toLowerCase();
await useRockScan().catch(console.warn);
const network = await createNetwork(world,scene,stage,wanted).catch(error=>{
  placeLabel.textContent='Road network unavailable. Run connect.py and reload.';
  play.querySelector('span')!.textContent='Retry loading roads';play.disabled=false;play.onclick=()=>location.reload();
  throw error;
});
const {start,terrain,nearest}=network;
window.addEventListener('keydown',e=>{
  if(e.code==='KeyC' && new URLSearchParams(location.search).has('debug')) for(const t of terrain) t.outlines.visible=!t.outlines.visible;
});
function resetPose() {
  const {m,i}=nearest(car.mesh.position);
  return roadPose(m.road,i);
}
car.placeAt(start);
car.sync(1);


const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 5000);
camera.position.set(start.x, start.y + 5, start.z - 9);
let ridingStyle:typeof car.spec.style|undefined;
const followCamera = createFollowCamera(camera, car.mesh, renderer.domElement, () => ridingStyle??car.spec.style,cockpit,fov);

function resize(): void {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  resolution.reset();
  worldRatio=currentRatio();
  renderer.setPixelRatio(Math.min(devicePixelRatio,Math.sqrt(2200000/(innerWidth*innerHeight))));
  renderer.setSize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', resize);
resize();

// TypeScript note: the "!" promises the compiler that #fps exists in index.html.
const tickFps = createFpsCounter(document.getElementById('fps')!);

const chunkLabel = document.getElementById('chunks')!;
const speedLabel = document.getElementById('velocity')!;
const direction=document.getElementById('direction')!;
const speedFill=document.getElementById('needle')!;
const carName=document.getElementById('carName')!;
const timer = new THREE.Timer();
let pending = 0; // time not yet simulated
let resetWasDown = false;

// Reflections for the vehicles only, so paint, glass and chrome look glossy.
const studio = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const polish = () => car.mesh.traverse((o) => {
  const material = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
  if (material) { material.envMap = studio; material.envMapIntensity = 0.7; material.needsUpdate = true; }
});
polish();

// Keys 1-8 swap vehicle where you are.
window.addEventListener('keydown', (e) => {
  if(!e.repeat&&!(e.target instanceof HTMLInputElement))changeVehicle(Number(e.key)-1);
});
function changeVehicle(index:number){
  const spec=VEHICLES[index];
  if(home.open||!spec||free.locked||online.seat?.rider===online.id)return;
  replaceVehicle(index);
}
function replaceVehicle(index:number,at=resetPose()){
  const spec=collection.select(index);
  car.dispose();
  car = new Car(world, spec, car.mesh);
  car.placeAt(at);
  polish();
}
const readControls=touchControls(createControls(),changeVehicle,()=>vehicleIndex(car.spec),()=>{
  cockpit.checked=!cockpit.checked;preferences();
});



let roomMode=false;
let roomRatio=1;
const nativeRatio=()=>Math.min(devicePixelRatio,Math.sqrt(2200000/(innerWidth*innerHeight)));
const sky=scene.children.find(o=>o.renderOrder===-1)!;
const fog=scene.fog as THREE.Fog;
const contact=new THREE.Mesh(new THREE.CircleGeometry(1,24).rotateX(-Math.PI/2),
  new THREE.MeshBasicMaterial({color:0x110f0c,transparent:true,opacity:.42,depthWrite:false}));
scene.add(contact);
contact.visible=false;
let currentStage='',lastShadow=-100;
const showStunts=stunts(scene,camera);
const online=multiplayer(scene,camera,studio,network.life.receive);
network.life.broadcast(online.sendRecoil);
setupRadio(online);
const map=atlas(network.maps,()=>[{id:0,name:'You',x:car.mesh.position.x,z:car.mesh.position.z},...online.markers()],online);
const score=document.createElement('output');
score.id='driveScore';
score.hidden=true;document.body.append(score);
let scoreOwner=0,reported=0,round=false;
const free=roam(scene,online,network.prepared);
const cabin=createCabin(renderer);
const draw=vehiclePass(renderer,scene,camera);
const menuButton=document.createElement('button');
menuButton.textContent='Menu';
menuButton.style.marginRight='6px';
document.querySelector('#convoy')!.prepend(menuButton);
menuButton.onclick=()=>home.showModal();
const tools=document.createElement('nav');
tools.id='driveTools';
tools.setAttribute('aria-label','Driving menu');
const convoy=document.getElementById('convoy')!;
const roomToggle=document.getElementById('room-toggle')!;
const mapButton=menuButton.nextElementSibling as HTMLButtonElement;
convoy.prepend(tools);
tools.append(menuButton,mapButton,roomToggle);
menuButton.innerHTML='<svg viewBox="0 0 24 24"><path d="M3 6H21M3 12H21M3 18H16"/></svg>';
menuButton.setAttribute('aria-label','Menu');
menuButton.title='Menu (Esc)';
mapButton.innerHTML='<svg viewBox="0 0 24 24"><path d="M2 6L9 3L15 6L22 3V18L15 21L9 18L2 21ZM9 3V18M15 6V21"/></svg>';
mapButton.setAttribute('aria-label','Road map');
mapButton.title='Road map (M)';
const playLabel=play.querySelector('span')!;
const navPlay=document.querySelector<HTMLButtonElement>('#navigatorMode')!;
const joinRoom=document.querySelector<HTMLButtonElement>('#joinRoom')!;
navPlay.onclick=()=>{play.click();online.guideMenu()};
joinRoom.onclick=()=>{
  play.click();
  const toggle=document.querySelector<HTMLButtonElement>('#room-toggle')!;
  if(toggle.getAttribute('aria-expanded')!=='true')toggle.click();
};
play.disabled=navPlay.disabled=joinRoom.disabled=false;
playLabel.textContent=home.open?'Free roam':'Resume';
play.onclick=()=>{home.close();playLabel.textContent='Resume'};
renderer.setAnimationLoop((time) => {
  if(home.open&&!online.connected){resolution.reset();timer.update(time);return}
  const compact=(online.connected||document.body.classList.contains("touch")) && QUALITY!=='high';
  if(compact!==roomMode){
    roomMode=compact;
    roomRatio=0;
    resolution.reset();
    camera.far=compact?795:5000;
    camera.updateProjectionMatrix();
    sky.scale.setScalar(compact?.25:1);
    fog.near=compact?215:310;
    fog.far=compact?760:1120;
    renderer.shadowMap.enabled=!compact && CONFIG.shadowMapSize>0;
    if(!compact)renderer.setPixelRatio(nativeRatio());
  }
  resolution.sample(time,document.hidden||map.open||home.open);
  worldRatio=currentRatio();
  // One pass in rooms. Avoid paying for a full-size composite and a second
  // traversal of the whole scene when the shared GPU is already saturated.
  if(compact && (roomRatio!==worldRatio||renderer.getPixelRatio()!==worldRatio)){
    renderer.setPixelRatio(worldRatio);
    roomRatio=worldRatio;
  }
  timer.update(time);
  const dt = Math.min(timer.getDelta(), 0.1); // don't jump after a paused tab
  const ride=online.passenger(dt);
  if(ride){
    if(!ridingStyle)car.park();
    pending=0;
    if(ride.pos&&ride.rot){
      car.mesh.position.copy(ride.pos);car.mesh.quaternion.copy(ride.rot);
    }else{
      car.mesh.position.set(ride.state[1],ride.state[2],ride.state[3]);
      car.mesh.quaternion.set(ride.state[4],ride.state[5],ride.state[6],ride.state[7]);
    }
  }else if(ridingStyle){
    car.sync(1);
    network.life.contacts.clear();
  }
  ridingStyle=ride?.spec.style;
  car.mesh.visible=!ride;
  document.body.classList.toggle('passenger',!!ride);
  if(!ride)pending+=dt;
  map.mode();
  const playingRound=!!online.mode?.nav&&!!online.mode.role;
  const contactScore=network.life.contacts;
  if(scoreOwner!==online.id||round!==playingRound){
    contactScore.reset();scoreOwner=online.id;reported=0;round=playingRound;
  }
  const input = ride || home.open || map.open || online.mode?.role==='navigator' ? {throttle:0,steer:0,handbrake:true,reset:false} : readControls();
  // Driving into deep water also brings the car back.
  const {m,i,p:closest}=nearest(car.mesh.position);
  const water = waterAt(car.mesh.position.x, car.mesh.position.z);
  const sunk = Math.hypot(closest[0]-car.mesh.position.x,closest[2]-car.mesh.position.z)>5 && water !== null && car.mesh.position.y < water;
  // R, or falling off the map, puts the car back on the nearest bit of road.
  const towing=free.update(car,m,i,compact,sunk);
  const handoff=free.takeVehicle();
  if(handoff){
    collection.unlock(handoff.vehicle);
    replaceVehicle(handoff.vehicle,handoff);
    const address=new URL(location.href);
    address.searchParams.set('vehicle',String(handoff.vehicle+1));
    history.replaceState(history.state,'',address);
  }
  const {combo,boost,record,label:passLabel,expiry}=contactScore.streak;
  const now=online.time;
  let message=online.cue;
  if(ride)message='Riding with '+ride.name+' / Radio H';
  else if(online.seat&&online.radio)message=online.seat.name+' is DJ / Radio H';
  if(playingRound){
    const g=online.mode!;
    message='Blind Navigator / '+g.count+'/3 / '+Math.max(0,Math.ceil(g.end!-now))+'s '+message;
  }else if(!message&&combo){
    if(boost>now)car.powerFactor*=1.38;
    message=passLabel+' x'+combo+' / '+(boost>now?'Boost '+Math.ceil(boost-now)+'s':Math.ceil(expiry-now)+'s to chain')+
      (online.leader?' / Best '+online.leader.join(' x'):' / Best x'+record);
    if(record>reported){reported=record;online.score(record)}
  }
  score.hidden=!message;if(score.textContent!==message)score.textContent=message;
  menu.disabled=free.locked||!!ride;
  if(towing){input.throttle=0;input.steer=0;input.handbrake=true}
  if (!ride&&((input.reset && !resetWasDown && !free.locked) || car.mesh.position.y < -200 || sunk)) {
    contactScore.clear();car.placeAt(resetPose());
  }
  resetWasDown = input.reset;

  // Past the road edge and shoulder counts as off road.
  car.offRoad = Math.hypot(closest[0] - car.mesh.position.x, closest[2] - car.mesh.position.z) > m.roadWidth / 2 + 2.5;

  while (pending >= FIXED_STEP) {
    car.update(input);
    world.step();
    car.keepAboveRoad(m.road,i);
    car.afterStep();
    pending -= FIXED_STEP;
  }

  if(!ride)car.sync(pending / FIXED_STEP);
  const gaze=followCamera(dt,ride?.frame??car.visualFrame,ride?.spec.bike??car.spec.bike,!!ride);
  if(!ride)showStunts(car,dt);
  camera.updateMatrixWorld();
  network.life.update(online.time,car,compact,camera,online.id?online.roam?.seed??0:undefined,!!ride);
  network.stream(car.mesh.position);
  for(const t of terrain) t.update(car.mesh.position,compact);

  follow(car.mesh.position);
  const speedText=String(Math.round(Math.abs(ride?.state[8]??car.speed)*3.6));
  const name=ride?ride.spec.name+' / Passenger':car.spec.name+(car.damage?' / Damage '+Math.round(car.damage*100)+'% - R repair':'')+(car.offRoad?' / Off road':'');
  if(carName.textContent!==name)carName.textContent=name;
  const driveDirection=(ride?.state[8]??car.speed)<-.15?'R':'D';
  if(direction.textContent!==driveDirection)direction.textContent=driveDirection;
  if(speedLabel.textContent!==speedText){
    speedLabel.textContent=speedText;
    speedFill.style.strokeDashoffset=String(180-Math.min(180,Number(speedText)*.9));
  }
  const fraction=Math.round(1000*i/(m.road.length-1))/1000;
  const scale='scaleX('+fraction+')';
  if(progress.style.transform!==scale)progress.style.transform=scale;
  if(currentStage!==m.name) {
    currentStage=m.name;
    menu.value=m.name;
    const url=new URL(location.href);
    url.searchParams.set('route',m.name);
    url.searchParams.delete('meet');
    if(m.name!==stage) url.searchParams.delete('at');
    history.replaceState(null,'',url);
  }
  const near=m.landmarks.find(l=>Math.abs(l.roadIndex-i)<25);
  const crossing=spans(m).find(f=>i>=f.start-4&&i<=f.end+1);
  const label=crossing&&(crossing.name||crossing.kind==='tunnel')?title(crossing):near?.name??'';
  if(placeLabel.textContent!==label)placeLabel.textContent=label;
  if(QUALITY==='high'||car.speed>8||time-lastShadow>65){
    renderer.shadowMap.needsUpdate=true;
    lastShadow=time;
  }
  brakeLights(input.handbrake || (input.throttle<0 && car.speed>0));

  online.update(dt,car,m,i);
  if(ride)motors.play(0,ride.spec,ride.state[8],1,0,undefined,false,false,cockpit.checked);
  else motors.play(0,car.spec,car.speed,1,0,input.throttle,
    input.handbrake||car.speed*input.throttle<-.5,car.offRoad,cockpit.checked);
  online.engineSounds(motors.play,car.mesh.position);
  motors.finish();
  contact.visible=!ride&&compact && !car.offRoad && !car.stunt.air;
  if(contact.visible){
    const q=car.mesh.quaternion;
    contact.position.copy(car.mesh.position);
    const spec=car.spec;
    contact.position.y-=.8*(spec.wheelRadius+.5-9.81*.8/(4*spec.stiffness))-.028;
    contact.scale.set(spec.halfSize.x*.9,1,spec.halfSize.z*.92);
    contact.quaternion.copy(q);
  }
  if(map.open)map.draw();
  else if(gaze){
    car.mesh.visible=false;
    try {draw(worldRatio)} finally {car.mesh.visible=!ride}
    if(ride)cabin({spec:ride.spec,mesh:car.mesh,visualFrame:ride.frame,speed:ride.state[8],damage:ride.state[16]??0,steeringAngle:ride.state[10]},camera,true);
    else cabin(car,camera);
  }else draw(worldRatio);
  chunkLabel.textContent = terrain[0].outlines.visible ? `${QUALITY} quality, ${terrain.reduce((n,t)=>n+t.loadedCount(),0)} detailed chunks, ${renderer.info.render.calls} draw calls` : '';
  tickFps();
});