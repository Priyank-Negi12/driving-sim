import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {VEHICLE_SCALE} from '../vehicles/specs';

type Kind='hatch'|'sedan'|'van'|'taxi';
// Profiles run from tail to nose. Dimensions are metres before game scaling.
const shapes={
  hatch:[.865,1.995,1.25,.316,1.5,-1.94,-1.52,.39,1.19,0x267e91],
  sedan:[.89,2.28,1.34,.326,1.46,-1.71,-.91,.42,1.26,0x97322b],
  van:[.87,2.32,1.42,.34,2.04,-2.28,-2.16,1.14,1.92,0xd79941],
  taxi:[.925,2.22,1.36,.363,1.89,-2.17,-1.96,.62,1.23,0xf1eee5]
};
export function coachwork(kind:Kind,color?:number) {
  const [w,l,axle,r,roof,back,rear,front,screen,stock]=shapes[kind];
  const paint=color??stock;
  const taxi=kind==='taxi',van=kind==='van',tall=taxi||van;
  const glass=0x233747,trim=0x151a21,chrome=0xa4b3bc,red=0xec2027,white=0xfff3cd;
  const belt=tall?1.14:.956;
  const parts:THREE.BufferGeometry[]=[];
  function piece(g:THREE.BufferGeometry,color:number) {
    const pos=g.attributes.position,colors=new Float32Array(pos.count*3),c=new THREE.Color(color);
    for(let k=0;k<pos.count;k++) {
      const value=color===glass?.55+1.75*(pos.getY(k)-belt)/(roof-belt):1;
      colors[k*3]=c.r*value;colors[k*3+1]=c.g*value;colors[k*3+2]=c.b*value;
    }
    g.setAttribute('color',new THREE.BufferAttribute(colors,3));
    g.deleteAttribute('uv');
    parts.push(g);
  }
  function box(x:number,y:number,z:number,a:number,b:number,d:number,color:number,yaw=0) {
    piece(new THREE.BoxGeometry(a,b,d).rotateY(yaw).translate(x,y,z),color);
  }
  function rod(a:number[],b:number[],radius:number,color:number){
    const p=new THREE.Vector3(...a),q=new THREE.Vector3(...b);
    const g=new THREE.CylinderGeometry(radius,radius,p.distanceTo(q),6);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),q.clone().sub(p).normalize()));
    piece(g.translate(...p.lerp(q,.5).toArray()),color);
  }
  // Sharp creases across the body, continuous normals along each panel.
  function skin(rows:number[][][],color:number){
    const vertices:number[]=[],indices:number[]=[];
    for(let c=1;c<rows[0].length;c++) {
      for(let j=0;j<rows.length;j++){
        const i=vertices.length/3;
        vertices.push(...rows[j][c-1],...rows[j][c]);
        if(j)indices.push(i-2,i-1,i,i,i-1,i+1);
      }
    }
    for(const end of [0,rows.length-1]){
      const row=rows[end],start=vertices.length/3;
      for(const p of row) vertices.push(...p);
      for(let q=1;q<row.length-1;q++)
        indices.push(start,start+q+(end?0:1),start+q+(end?1:0));
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    g.setIndex(indices);g.computeVertexNormals();piece(g,color);
  }
  const ring=(half:number[][],z:number)=>[...half,...half.slice(0,-1).reverse().map(([x,y])=>[-x,y])]
    .map(([x,y])=>[x,y,z]);
  const width=(z:number)=>w*(1-(tall?.055:.116)*Math.pow(Math.abs(z/l),9));
  const stations=Array.from({length:53},(_,k)=>-l+2*l*k/52);
  const arch=r+.052;
  skin(stations.map(z=>{
    const x=width(z),d=Math.abs(Math.abs(z)-axle);
    const base=d<arch?r+Math.sqrt(arch*arch-d*d):.215;
    const shoulder=belt-(z>0?(van?.19:.14):.025)*Math.pow(z/l,6);
    return ring([[0,.2],[x-.27,.2],[x-.27,base],[x-.026,base],[x,.54*base+.46*shoulder],
      [x-.007,shoulder-.08],[x-.05,shoulder-.012],[x*.66,shoulder+.014],[0,shoulder+.029]],z);
  }),paint);
  const topWidth=w*(tall?.856:.76);
  function cabin(z:number,h:number,b:number){
    const x=width(z)*.929;
    return ring([[0,belt-.055],[x,belt-.055],[x,belt+.017],[b+.025,h-.022],[b*.87,h],[0,h+.02]],z);
  }
  skin([cabin(back,belt+.065,w*.81),cabin((back+rear)/2,(roof+belt)/2+.061,topWidth+.059),
    cabin(rear,roof-.06,topWidth),cabin((front+rear)/2,roof-.025,topWidth),
    cabin(front,roof-.065,topWidth),cabin((front+screen)/2,(roof+belt)/2+.055,topWidth+.058),
    cabin(screen,belt+.056,w*.803)],glass);
  skin([rear-.08,rear+.15,(rear+front)/2,front-.12,front+.06].map((z,k)=>{
    const h=roof-[.063,.012,0,.015,.066][k];
    return ring([[0,h-.055],[topWidth+.034,h-.055],[topWidth+.035,h-.008],[topWidth*.8,h+.018],[0,h+.032]],z);
  }),paint);
  for(const s of [-1,1]){
    const edge=(z:number)=>s*width(z)*.935;
    for(const [a,b,rad,color] of [[back,rear,.072,paint],[screen,front,.044,paint],
      [front-.62,front-.69,.057,trim],...(tall?[[rear+.65,rear+.67,.048,trim]]:[])]) {
      rod([edge(a),belt,a],[s*(topWidth+.018),roof-.034,b],rad,color);
    }
    rod([edge(back),belt,back],[edge(screen),belt,screen],.021,chrome);
    rod([s*topWidth,roof-.018,rear],[s*topWidth,roof-.018,front],.024,trim);
    for(const d of [-1,1]){
      const z=d*axle,x=s*(w-.089);
      const cyl=(radius:number,len:number,offset:number,color:number)=>
        piece(new THREE.CylinderGeometry(radius,radius,len,18).rotateZ(Math.PI/2).translate(x+s*offset,r,z),color);
      cyl(r,.208,0,0x111419);cyl(.65*r,.015,.106,chrome);cyl(.56*r,.018,.11,trim);
      cyl(.19*r,.024,.12,chrome);
      for(let j=0;j<6;j++){
        const a=j*Math.PI/3;
        piece(new THREE.BoxGeometry(.018,r*.45,.036).rotateX(a).translate(x+s*.126,
          r+Math.cos(a)*r*.37,z+Math.sin(a)*r*.37),chrome);
      }
      piece(new THREE.TorusGeometry(arch,.03,4,14,Math.PI).rotateY(Math.PI/2)
        .translate(s*(w-.012),r,z),tall?trim:paint);
    }
    box(s*(w-.018),.215,0,.076,.089,axle*2-arch*2,tall?trim:paint);
    for(const z of [-.81,.02]){
      box(s*(w+.009),belt-.14,z,.038,.042,.194,chrome);
      box(s*(w-.001),belt-.35,z-.17,.012,.64,.013,trim);
    }
    rod([s*w*.91,belt+.046,front+.21],[s*(w+.115),belt+.127,front+.16],.032,trim);
    box(s*(w+.116),belt+.139,front+.16,.183,.115,.115,paint);
    box(s*(w+.116),belt+.139,front+.098,.15,.083,.013,chrome);
    if(taxi) box(s*w,belt-.25,0,.017,.067,3.68,0xfcb624);
    if(van) box(s*w*.968,1.39,-.94,.03,.72,2.23,paint);
    for(const d of [-1,1]){
      const z=l*d,face=d>0;
      const lamp=face?white:red;
      box(s*w*.661,belt-(face?.273:.156),z,.48,.174,.07,trim,-s*d*.1);
      box(s*w*.671,belt-(face?.255:.136),z+d*.039,.416,.095,.046,lamp,-s*d*.1);
      box(s*w*.735,belt-(face?.313:.197),z+d*.067,.28,.029,.018,face?chrome:white);
      box(s*w*.717,.404,z+d*.034,.177,.054,.04,face?white:red);
    }
  }
  box(0,.396,l,w*1.24,.205,.075,trim);
  box(0,belt-.253,l,w*.799,.187,.089,trim);
  for(const y of [-.181,-.247,-.32]) box(0,belt+y,l+.052,w*.816,.017,.018,chrome);
  box(0,.269,-l,w*1.68,.115,.085,trim);
  box(0,belt-.15,-l-.01,w*.98,.035,.047,chrome);
  for(const d of [-1,1])box(0,.523,d*(l+.055),.479,.121,.03,tall?0xffbb22:0xeeeae2);
  if(taxi){
    for(const s of [-1,1])box(s*.67,roof+.112,-.69,.05,.12,2.38,trim);
    for(let j=0;j<5;j++)box(0,roof+.105,-1.74+j*.52,1.36,.05,.06,chrome);
    box(0,roof+.31,-.89,1.245,.34,1.51,0x35526f);
    for(const s of [-1,1])box(s*.42,roof+.49,-.89,.045,.023,1.5,trim);
  }
  const geo=mergeGeometries(parts);
  geo.scale(VEHICLE_SCALE,VEHICLE_SCALE,VEHICLE_SCALE);
  const mesh=new THREE.InstancedMesh(geo,new THREE.MeshPhongMaterial({
    vertexColors:true,specular:0x515865,shininess:47}),48);
  mesh.count=0;
  mesh.frustumCulled=false;
  return mesh;
}
