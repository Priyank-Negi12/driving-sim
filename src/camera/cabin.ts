import * as T from 'three';
import type {Car} from '../vehicles/car';
import {driverModel} from '../vehicles/carModel';
import {eyePoint} from './followCamera';

export function createCabin(renderer:T.WebGLRenderer){
  const scene=new T.Scene(),eye=new T.PerspectiveCamera(73,1,.018,9);
  const light=new T.DirectionalLight(0xffecd4,2.25);
  light.position.set(-3,6,-2);
  scene.add(light,new T.HemisphereLight(0xeaf5ff,0xbfc1c3,1.9));
  const cache=new Map<string,ReturnType<typeof driverModel>>();
  const canvas=document.createElement('canvas');canvas.width=768;canvas.height=232;
  const ctx=canvas.getContext('2d')!,tex=new T.CanvasTexture(canvas);
  tex.colorSpace=T.SRGBColorSpace;
  const display=new T.Mesh(new T.PlaneGeometry(.38,.112),new T.MeshBasicMaterial({map:tex,toneMapped:false}));
  display.position.z=.005;
  let last='',active:ReturnType<typeof driverModel>|undefined;
  function gauge(cx:number,f:number,label:string){
    ctx.save();ctx.translate(cx,116);
    ctx.lineWidth=6;ctx.strokeStyle='#546678';ctx.beginPath();ctx.arc(0,0,99,0,Math.PI*2);ctx.stroke();
    for(let i=0;i<=24;i++){
      ctx.save();ctx.rotate(-2.32+i*4.64/24);
      ctx.fillStyle=i>20?'#ff6437':'#c7ddec';ctx.fillRect(-2,-90,4,i%4?8:17);ctx.restore();
    }
    ctx.fillStyle='#eeece7';ctx.font='bold 23px system-ui';ctx.fillText(label,0,63);
    ctx.rotate(-2.32+4.64*f);ctx.fillStyle='#ff8642';ctx.fillRect(-4,-76,8,87);ctx.restore();
  }
  return (car:Pick<Car,"spec"|"speed"|"damage"|"mesh"|"visualFrame"|"steeringAngle">,camera:T.PerspectiveCamera,passenger=false)=>{
    const {style,bike,heavy}=car.spec;
    const skin=style+'/'+car.spec.color;
    let model=cache.get(skin);
    if(!model){model=driverModel(car.spec);cache.set(skin,model)}
    if(active!==model){
      if(active)scene.remove(active.root);
      scene.add(model.root);active=model;model.instrument.add(display);
      display.scale.set(bike?(style==='cruiser'?.39:.59):1,style==='cruiser'?.47:bike?.84:1,1);
    }
    if(bike)model.control.rotation.y=car.steeringAngle;
    else model.control.rotation.z=car.steeringAngle*(heavy?5:3.5);
    const speed=Math.round(Math.abs(car.speed)*3.6),gear=car.speed<-.4?'R':'D';
    const key=style+gear+speed+'/'+car.damage;
    if(last!==key){
      last=key;
      const fraction=Math.min(1,Math.abs(car.speed)/car.spec.maxSpeed);
      ctx.fillStyle='#09121a';ctx.fillRect(0,0,768,232);ctx.textAlign='center';
      if(!bike){gauge(120,fraction,'KM/H');gauge(648,1-car.damage,'BODY')}
      ctx.fillStyle=heavy?'#ffd385':style==='naked'?'#aeff56':'#75eada';
      ctx.font='bold 31px system-ui';ctx.fillText(car.spec.name.toUpperCase(),384,42,bike?660:278);
      ctx.fillStyle='#fff';ctx.font='bold 114px system-ui';ctx.fillText(String(speed),384,152);
      ctx.font='bold 34px system-ui';ctx.fillText(gear+'   KM/H',384,205);
      tex.needsUpdate=true;
    }
    eye.aspect=camera.aspect;eye.fov=camera.fov;eye.updateProjectionMatrix();
    eyePoint(eye.position,style,passenger);
    // Transform the world view back into the same local frame as the mesh.
    eye.quaternion.copy(car.mesh.quaternion).multiply(car.visualFrame.quaternion).invert().multiply(camera.quaternion);
    renderer.autoClear=false;renderer.clearDepth();renderer.render(scene,eye);renderer.autoClear=true;
  };
}
