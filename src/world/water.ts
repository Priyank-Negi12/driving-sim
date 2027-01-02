import * as THREE from 'three';
// World-space waves share vertices across tile edges. Flat normals give
// each triangle its own subdued reflection without sampling a noise texture.
function flowMaterial(time:{value:number}){
  const mat=new THREE.MeshStandardMaterial({color:0x407f84,flatShading:true,
    roughness:.74,metalness:0,emissive:0x102527});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.uTime=time;
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
      uniform float uTime;
      attribute vec2 flow;
      varying vec2 current;
      varying vec2 riverPoint;
      varying float level;
      attribute float wet;
      varying float shore;
      varying float tone;`).replace('#include <begin_vertex>',`#include <begin_vertex>
      shore=wet;
      vec2 p=position.xz;
      current=flow;
      riverPoint=p;level=position.y;
      float t=uTime*.52;
      float ripple=sin(dot(p,vec2(.37,.21))-t)+.6*cos(dot(p,vec2(-.17,.43))+t);
      transformed.y+=.065*ripple*wet;
      tone=sin(dot(p,vec2(.42,-.33)))+.5*ripple;`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      uniform float uTime;
      varying vec2 current;
      varying vec2 riverPoint;
      varying float level;
      varying float shore; varying float tone;
      float facets(vec2 p){
        return sin(p.x*.83+p.y*.62)+cos(p.x*.48-p.y*1.1)+.55*sin(p.x*1.8+p.y*.41);
      }`).replace('#include <color_fragment>',`#include <color_fragment>

      // Crossfade two wrapped phases so bends never stretch the ripples.
      float a=fract(uTime*.23);
      float b=fract(a+.5);
      // Project the interpolated current onto the downhill half-plane of
      // this triangle. On flats retain the surveyed channel direction.
      vec2 dx=dFdx(riverPoint),dz=dFdy(riverPoint);
      float det=dx.x*dz.y-dx.y*dz.x;
      vec2 gradient=vec2(dFdx(level)*dz.y-dFdy(level)*dx.y,
        dFdy(level)*dx.x-dFdx(level)*dz.x)/(abs(det)<1e-8?1.:det);
      float grade=length(gradient);
      vec2 down=-gradient/max(.000001,grade);
      vec2 direction=current-down*min(0.,dot(current,down));
      vec2 drift=direction*6.+down*min(5.,grade*38.)*length(current);
      if(shore<.5)discard;
      float wave=mix(facets(riverPoint-drift*a),facets(riverPoint-drift*b),abs(a*2.-1.));
      diffuseColor.rgb*=.95+.075*tone+.055*wave;
      diffuseColor.rgb+=vec3(.072,.102,.098)*smoothstep(1.44,1.95,wave)*length(current);
      diffuseColor.rgb=mix(vec3(.20,.36,.32),diffuseColor.rgb,smoothstep(.48,.83,shore));`);
  };
  return mat;
}

// Each record is one surveyed wet vertex on the terrain's 4 m grid.
// Duplicate references on tile borders so the two meshes share a shoreline.
const tiles=new Map<number,number[]>();
const key=(i:number,j:number)=>i*10000+j;
let data:DataView;
export async function loadWater() {
  const r=await fetch('/data/network/water-grid.bin');
  if(!r.ok || r.headers.get('content-type')?.includes('html')) throw Error('Run hydrology.py');
  data=new DataView(await r.arrayBuffer());
  tiles.clear();fields.clear();
  for(let k=0;k<data.byteLength;k+=10) {
    const x=data.getInt16(k,true),z=data.getInt16(k+2,true);
    // One extra row supplies neighbouring bank elevations at each boundary.
    for(let i=Math.floor((x-2)/64);i<=Math.floor((x+1)/64);i++)
      for(let j=Math.floor((z-2)/64);j<=Math.floor((z+1)/64);j++){
        const id=key(i,j);
        if(!tiles.has(id)) tiles.set(id,[]);
        tiles.get(id)!.push(k);
      }
  }
}

type Field={height:Float32Array,wet:Uint8Array,flow:Float32Array};
const fields=new Map<number,Field>();
function field(i:number,j:number) {
  const id=key(i,j), list=tiles.get(id);
  if(!list) return;
  if(fields.has(id)) return fields.get(id)!;
  if(fields.size>96) fields.delete(fields.keys().next().value!);
  const height=new Float32Array(4225),wet=new Uint8Array(4225),flow=new Float32Array(8450);
  const weights=new Uint8Array(4225);
  for(const k of list) {
    const x=data.getInt16(k,true)-64*i,z=data.getInt16(k+2,true)-64*j;
    const y=data.getFloat32(k+4,true);
    for(let r=Math.max(0,z-1);r<=Math.min(64,z+1);r++)
      for(let c=Math.max(0,x-1);c<=Math.min(64,x+1);c++) {
        const b=r*65+c;
        if(x===c && z===r) {
          wet[b]=1;
          height[b]=y;
          weights[b]=1;
          flow[b*2]=data.getInt8(k+8)/127;
          flow[b*2+1]=data.getInt8(k+9)/127;
        } else if(!wet[b]) {height[b]+=y;weights[b]++;}
      }
  }
  for(let b=0;b<4225;b++) if(weights[b]) height[b]/=weights[b]; else height[b]=NaN;
  const f={height,wet,flow};
  fields.set(id,f);
  return f;
}

export function waterAt(x:number,z:number):number|null {
  const i=Math.floor(x/256),j=Math.floor(z/256),f=field(i,j);
  if(!f) return null;
  const u=x/4-i*64,v=z/4-j*64,a=u%1,b=v%1,k=Math.floor(v)*65+Math.floor(u);
  const interp=(h:Uint8Array|Float32Array)=>a+b<=1?
    h[k]*(1-a-b)+h[k+1]*a+h[k+65]*b:
    h[k+66]*(a+b-1)+h[k+65]*(1-a)+h[k+1]*(1-b);
  return interp(f.wet)>.5?interp(f.height):null;
}

// Carve wet cells and seat dry perimeter vertices above the identical water plane.
// At crossings the separate road ribbon remains solid above the channel.
export function shapeBanks(i:number,j:number,h:Float32Array) {
  const f=field(i,j);
  if(!f) return h;
  for(let b=0;b<h.length;b++) {
    const y=f.height[b];
    if(!Number.isFinite(y)) continue;
    if(f.wet[b]) h[b]=y-.85;
    else h[b]=Math.min(h[b]+1.2,y+.85);
  }
  return h;
}

export function distantBanks(i:number,j:number,h:Float32Array) {
  if(!tiles.has(key(i,j))) return h;
  const grid=new Float32Array(4225);
  for(let r=0;r<=64;r++) for(let c=0;c<=64;c++) {
    const x=Math.min(15,c>>2),z=Math.min(15,r>>2),a=c/4-x,b=r/4-z,k=z*17+x;
    grid[r*65+c]=a+b<=1?h[k]*(1-a-b)+h[k+1]*a+h[k+17]*b:
      h[k+18]*(a+b-1)+h[k+1]*(1-b)+h[k+17]*(1-a);
  }
  return shapeBanks(i,j,grid);
}

let material:THREE.MeshStandardMaterial;
const time={value:0};
export function waterTile(i:number,j:number) {
  const f=field(i,j);
  if(!f) return;
  const positions=new Float32Array(4225*3),indices:number[]=[];
  for(let b=0;b<4225;b++) {
    positions[3*b]=256*i+4*(b%65);
    positions[3*b+1]=Number.isFinite(f.height[b])?f.height[b]:0;
    positions[3*b+2]=256*j+4*Math.floor(b/65);
    if(b%65===64 || b>=4160) continue;
    if(f.wet[b]||f.wet[b+65]||f.wet[b+1]) indices.push(b,b+65,b+1);
    if(f.wet[b+1]||f.wet[b+65]||f.wet[b+66]) indices.push(b+1,b+65,b+66);
  }
  if(!indices.length) return;
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.BufferAttribute(positions,3));
  geo.setAttribute('wet',new THREE.BufferAttribute(f.wet,1));
  geo.setAttribute('flow',new THREE.BufferAttribute(f.flow,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  // Exclude unused vertices from bounds to keep distant water frustum culled.
  const bounds=new THREE.Box3(),point=new THREE.Vector3();
  for(const b of indices) bounds.expandByPoint(point.fromArray(positions,b*3));
  geo.boundingSphere=bounds.getBoundingSphere(new THREE.Sphere());
  const mesh=new THREE.Mesh(geo,material??=flowMaterial(time));
  mesh.onBeforeRender=()=>{time.value=performance.now()/1000};
  return mesh;
}

// Only draw the local lattice while the full-screen map is open and zoomed in.
export function drawChannels(ctx:CanvasRenderingContext2D,x:number,z:number,w:number,h:number,s:number){
  if(s<.18)return;
  ctx.fillStyle='#245765';
  for(let i=Math.floor((x-w/2)/256);i<=Math.floor((x+w/2)/256);i++)
    for(let j=Math.floor((z-h/2)/256);j<=Math.floor((z+h/2)/256);j++){
      const list=tiles.get(key(i,j));
      if(list)for(const k of list)ctx.fillRect(4*data.getInt16(k,true)-2,4*data.getInt16(k+2,true)-2,4.5,4.5);
    }
}
