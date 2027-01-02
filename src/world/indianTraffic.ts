import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {VEHICLE_SCALE} from '../vehicles/specs';
import type {Manifest} from './chunkFormat';

// Model IDs 0–2 are the compact, sedan and light delivery vehicle.
export function trafficMix(m:Manifest,i:number) {
  const near=m.landmarks.find(l=>Math.abs(l.roadIndex-i)<84);
  const city=near && /Delhi|Chandigarh|Ambala|Panipat|Manali|Mandi|Leh|Kargil|Srinagar/.test(near.name);
  const bare=near && / La$|Pass|Tal$|Plains|Loops|Hill|dunes/.test(near.name);
  if(m.biome==='plains'||(m.name==='chandigarh_manali' && i<1200))
    return city ? [3,0,3,1,2,3,0,6,1] : [0,5,1,2,0,4,5];
  if(m.name==='kargil_srinagar' && i>2900)
    return city ? [4,3,0,4,2,1,6] : [4,0,4,5,1];
  if(m.biome==='forest') return bare ? [4,5,4] : [0,4,6,4,2,1,5];
  return city ? [4,0,2,4,1,6,4] : [4,5,4,4,2,4];
}

export function localVehicle(kind:'auto'|'taxi'|'lorry'|'bus') {
  const parts:THREE.BufferGeometry[]=[];
  const dark=0x21272e,glass=0x294957,white=0xf4eee1,gold=0xffbb1c,green=0x16834c;
  function piece(g:THREE.BufferGeometry,x:number,y:number,z:number,color:number) {
    const colors=new Float32Array(g.attributes.position.count*3);
    const col=new THREE.Color(color);
    for(let i=0;i<colors.length;i+=3) col.toArray(colors,i);
    g.setAttribute('color',new THREE.BufferAttribute(colors,3));
    const part=g.translate(x,y,z);parts.push(part.index?part.toNonIndexed():part);
  }
  function box(x:number,y:number,z:number,w:number,h:number,d:number,color:number,tilt=0) {
    const r=Math.min(w,h,d)*.21;
    const g=r>.048?new RoundedBoxGeometry(w,h,d,1,Math.min(.17,r)):new THREE.BoxGeometry(w,h,d);
    piece(g.rotateX(tilt),x,y,z,color);
  }
  function wheel(x:number,z:number,r:number) {
    piece(new THREE.CylinderGeometry(r,r,.22,14).rotateZ(Math.PI/2),x,r,z,0x14191b);
    piece(new THREE.CylinderGeometry(r*.53,r*.53,.24,12).rotateZ(Math.PI/2),x,r,z,0xadb3ab);
  }
  const auto=kind==='auto',taxi=kind==='taxi',bus=kind==='bus';
  const w=auto?.69:taxi?.9:1.1;
  const l=auto?1.27:taxi?2.2:bus?3.85:3.25;
  if(auto) {
    box(0,.53,-.19,1.38,.6,2.14,green);
    box(0,1.27,-1.21,1.37,.96,.11,gold);
    box(0,1.36,-1.28,.93,.42,.03,dark);
    box(0,1.78,-.17,1.46,.16,2.27,gold);
    box(0,.75,1.01,1.02,.57,.42,green);
    box(0,1.35,.98,1.18,.76,.08,glass,-.25);
    box(0,1.06,.27,.39,.54,.33,white);
    box(0,1.46,.28,.29,.29,.28,0x864b35);
    box(0,.79,1.23,.22,.2,.07,white);
    wheel(0,1,.265);
    for(const s of [-1,1]){
      box(.62*s,1.3,.93,.07,.94,.06,gold,-.25);
      box(.64*s,1.26,-.55,.08,.93,.08,dark);
      box(.65*s,1.26,-.91,.09,.94,.64,gold);
      wheel(.67*s,-.78,.27);
    }
  } else {
    const r=taxi?.36:.48, tint=taxi?white:bus?0x227458:0x268eae;
    box(0,.51,0,2*w-.12,.31,2*l,dark);
    box(0,.98,0,2*w,1,2*l,tint);
    const front=taxi?l-.84:l-.04;
    const back=kind==='lorry'?l-2.1:-l;
    const roof=taxi?1.98:2.84;
    box(0,(roof+1.3)/2,(front+back)/2,2*w-.1,roof-1.3,front-back,glass);
    box(0,roof,(front+back)/2,2*w+.04,.16,front-back+.1,taxi?white:gold);
    box(0,1.21,0,2*w+.05,.13,l*2+.04,taxi?gold:white);
    box(0,.85,l+.02,w,.38,.06,dark);
    for(let j=0;j<5;j++) box((j-2)*.16,.86,l+.062,.05,.28,.03,white);
    for(const s of [-1,1]){
      wheel(s*(w-.075),l-.86,r);
      wheel(s*(w-.075),-l+.91,r);
      for(let a=0;a<=(bus?7:3);a++)
        box(s*(w-.045),(roof+1.34)/2,back+.04+(front-back-.08)*a/(bus?7:3),.13,roof-1.32,.09,taxi?white:tint);
      box(s*(w+.085),1.58,front-.18,.21,.31,.15,dark);
    }
    if(taxi) {
      for(const s of [-1,1]) box(s*.69,2.17,-.45,.06,.23,2.68,dark);
      for(let n=0;n<6;n++) box(0,2.12,-1.7+n*.5,1.5,.06,.065,dark);
      box(0,2.34,-.6,1.25,.38,1.48,0x455f7c);
      for(const s of [-1,1]) box(.41*s,2.55,-.6,.045,.03,1.51,dark);
    } else if(!bus) {
      box(0,1.95,-1.1,2.16,1.79,4.27,0xac4827);
      box(0,2.99,-1.1,2.2,.44,4.31,0x25668b);
      for(const s of [-1,1]) for(let a=0;a<8;a++)
        box(s*1.09,2,-3.12+.57*a,.08,1.65,.08,gold);
      for(let a=0;a<5;a++) box(0,1.4+a*.29,-l-.01,2,.06,.06,a%2?white:gold);
    }
  }
  if(!auto) {
    // Pressed fascia, inset grille, panoramic windscreen and split bumper.
    box(0,1.84,l-.031,2.05,1.17,.153,0x111b21);
    box(0,1.87,l+.055,1.96,.98,.024,0x354f60);
    box(0,1.88,l+.075,.049,1.02,.04,0x14181a);
    box(0,2.58,l+.022,2.09,.27,.096,0x182c32);
    box(0,2.77,l+.122,2.22,.08,.37,0x1c383f);
    box(0,.46,l+.04,2.25,.21,.18,0x393e42);
    box(0,.92,l+.066,1.14,.45,.09,dark);
    for(let k=0;k<5;k++)box(0,.755+k*.076,l+.12,1.09,.026,.026,0x9ca7ab);
    for(const s of [-1,1]){
      box(s*.85,.898,l+.036,.418,.34,.117,dark);
      box(s*.86,.92,l+.108,.341,.13,.045,0xfff8d8);
      box(s*.86,.806,l+.106,.31,.043,.039,gold);
      box(s*.78,.48,l+.139,.246,.063,.036,white);
      box(s*.48,1.47,l+.087,.71,.038,.021,dark);
      box(s*1.185,2.21,l-.084,.36,.05,.084,dark);
      box(s*1.315,2.004,l-.108,.175,.445,.18,dark);
      for(let j=0;j<3;j++) box(s*(.55+j*.165),2.582,l+.076,.094,.068,.033,gold);
      if(!bus) {
        box(s*1.05,1.53,l-.78,.16,.122,1.24,white);
        for(let j=0;j<4;j++) box(s*1.124,1.47+j*.32,-1.14,.05,.039,4.05,0xe3ab59);
      }
    }
  } else {
    box(0,1.73,.94,1.36,.113,.27,gold);
    box(0,.43,-1.29,1.32,.127,.085,dark);
    for(let j=0;j<4;j++)box(0,.65+j*.073,-1.27,.74,.026,.045,dark);
    for(const s of [-1,1]){
      box(s*.698,.7,-.14,.04,.054,1.97,gold);
      box(s*.734,1.39,.89,.21,.03,.039,dark);
      box(s*.838,1.46,.89,.125,.17,.047,dark);
    }
  }
  for(const s of [-1,1]){
    box(s*w*.76,auto?.57:.91,-l-.045,.17,.25,.055,0xd52a20);
    if(!auto) box(s*w*.76,.92,l+.037,.31,.21,.06,0xffefb3);
  }
  box(0,auto?.46:.58,-l-.06,.48,.15,.04,gold);
  box(0,auto?.49:.57,l+.07,.48,.14,.04,gold);
  const geo=mergeGeometries(parts);
  geo.scale(VEHICLE_SCALE,VEHICLE_SCALE,VEHICLE_SCALE);
  const mesh=new THREE.InstancedMesh(geo,new THREE.MeshPhongMaterial({vertexColors:true,shininess:30,specular:0x414a51}),40);
  mesh.count=0;
  mesh.frustumCulled=false;
  return mesh;
}
