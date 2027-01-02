import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// One vertex-coloured mesh per moving body part.
export function yeti(root:T.Group){
  const snow=0xfff8e6,ice=0xc4d6df,shade=0x879fac,skin=0x344459,black=0x141926;
  const material=new T.MeshStandardMaterial({vertexColors:true,flatShading:true,roughness:1});
  const parts:T.BufferGeometry[]=[];
  function shape(color:number,x:number,y:number,z:number,w:number,h:number,d:number,roll=0,point=false){
    const geo=point?new T.ConeGeometry(1,2,6).toNonIndexed():new T.IcosahedronGeometry(1,1);
    const c=new T.Color(color),rgb=[];
    for(let i=0;i<geo.attributes.position.count;i++)rgb.push(c.r,c.g,c.b);
    geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    parts.push(geo.scale(w,h,d).rotateZ(roll).translate(x,y,z));
  }
  function joint(parent:T.Object3D,x:number,y:number,z:number){
    const mesh=new T.Mesh(mergeGeometries(parts),material);
    parts.splice(0).forEach(p=>p.dispose());
    mesh.position.set(x,y,z);
    parent.add(mesh);
    return mesh;
  }
  function fringe(y:number,w:number,z:number,count:number){
    for(let i=0;i<count;i++){
      const t=i/(count-1)*2-1;
      shape(i%2?ice:snow,w*t,y+.16*t*t,z-.17*t*t,.15,.23+.05*(i%3),.14,Math.PI+t*.32,true);
    }
  }
  shape(shade,0,-.25,0,.62,.78,.48);
  shape(ice,0,.27,-.07,.91,.82,.61);
  shape(snow,0,.43,.09,.94,.65,.56);
  fringe(-.5,.46,.38,7);
  fringe(.01,.69,.52,9);
  fringe(.28,.75,.56,10);
  const chest=joint(root,0,1.86,0);

  shape(ice,0,0,0,.62,.61,.5);
  shape(snow,0,.15,.04,.58,.53,.47);
  fringe(-.32,.42,.42,7);
  shape(skin,0,.02,.35,.45,.44,.27);
  shape(black,0,-.15,.57,.29,.155,.085);
  shape(skin,0,-.25,.51,.3,.11,.13);
  shape(black,0,.015,.62,.15,.084,.09);
  for(const s of [-1,1]){
    shape(black,s*.18,.135,.558,.174,.112,.058);
    shape(0xffa019,s*.17,.13,.611,.082,.052,.026,s*.22);
    shape(black,s*.17,.13,.635,.019,.045,.009);
    shape(snow,s*.2,.244,.57,.241,.079,.09,s*.3);
    shape(snow,s*.223,-.13,.645,.046,.125,.043,s*.12,true);
    for(let i=0;i<3;i++)shape(snow,s*(.42+i*.04),.14-i*.13,.32,.145,.26,.14,Math.PI+s*.49,true);
    shape(ice,s*.23,.54,0,.15,.23,.14,-s*.38,true);
  }
  const head=joint(chest,0,.88,.34);
  const limbs=[-1,1].map(s=>{
    shape(ice,0,-.41,0,.305,.57,.31);
    shape(skin,0,-.93,.11,.32,.19,.46);
    fringe(-.62,.19,.21,4);
    for(let i=-1;i<=1;i++)shape(black,i*.15,-.986,.44,.08,.085,.14);
    const leg=joint(root,s*.34,1.11,0);
    shape(ice,s*.13,-.41,0,.35,.68,.36,s*.24);
    shape(snow,0,0,0,.42,.41,.45);
    fringe(-.18,.3,.31,5);
    shape(shade,s*.23,-.96,.14,.33,.51,.35);
    fringe(-.89,.22,.43,4);
    shape(skin,s*.22,-1.35,.29,.31,.32,.3);
    for(let i=-1;i<=1;i++)shape(black,s*.22+i*.146,-1.53,.427,.086,.165,.126);
    shape(skin,s*.02,-1.33,.51,.12,.18,.1);
    const arm=joint(chest,s*.86,.5,0);
    return {s,arm,leg};
  });
  const shadow=new T.Mesh(new T.CircleGeometry(1,22),new T.MeshBasicMaterial({color:0x101427,transparent:true,opacity:.33,depthWrite:false}));
  shadow.rotation.x=-Math.PI/2;
  shadow.position.y=.034;
  shadow.scale.set(1.18,.77,1);
  root.add(shadow);
  return (time:number,age:number,active:boolean,done:boolean)=>{
    const run=active&&!done&&age>1.8;
    const roar=active&&!done&&!run?Math.sin(Math.PI*T.MathUtils.clamp(age/1.8,0,1)):0;
    const step=run?Math.sin((age-1.8)*10):0;
    chest.position.y=1.86+(run ? .14*step*step:.035*Math.sin(time*2));
    chest.rotation.set(run ? .24:-roar*.17,step*.23,step*.06);
    head.rotation.set(run?-.19:-roar*.31,run?-step*.21:.29*Math.sin(time*1.3),0);
    for(const {s,arm,leg} of limbs){
      leg.rotation.x=s*step*.64;
      arm.rotation.set(-.12-s*step*.86-.7*roar+.055*Math.sin(time*2),0,s*(.085+roar*2.1));
    }
  };
}
