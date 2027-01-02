import type {Controls} from './keyboard';
import {VEHICLES} from '../vehicles/specs';

export function touchControls(read:()=>Controls,change:(index:number)=>void,current:()=>number,view:()=>void){
  const pad=document.createElement('div');
  pad.id='touchPad';
  pad.innerHTML=`<div class="turn"><button data-drive="left" aria-label="Steer left">&#10094;</button><button data-drive="right" aria-label="Steer right">&#10095;</button></div>
    <div class="pedals"><button data-drive="stop">Brake<small>Reverse</small></button><button data-drive="gas">Gas</button></div>
    <button data-drive="park">Handbrake</button>
    <div class="tools"><button id="cam">View</button><button id="recover">Reset</button>
    <select aria-label="Choose vehicle">${VEHICLES.map((v,i)=>`<option value="${i}">${v.name}</option>`).join('')}</select></div>`;
  document.body.append(pad);
  const picker=pad.querySelector('select')!;
  picker.value=String(current());
  picker.onchange=()=>{release();change(Number(picker.value));picker.blur()};
  pad.querySelector<HTMLButtonElement>('#cam')!.onclick=view;
  let reset=false;
  pad.querySelector<HTMLButtonElement>('#recover')!.onclick=()=>{release();reset=true};
  const held=new Map<number,HTMLElement>();
  const buttons=Array.from(pad.querySelectorAll<HTMLElement>('[data-drive]'));
  const pressed=(key:string)=>buttons.some(b=>b.dataset.drive===key&&b.classList.contains('held'));
  function paint(){
    const down=new Set(held.values());
    for(const b of buttons)b.classList.toggle('held',down.has(b));
  }
  function release(){held.clear();reset=false;paint()}
  for(const b of buttons){
    b.onpointerdown=e=>{
      if(e.button!==0)return;
      e.preventDefault();b.setPointerCapture(e.pointerId);held.set(e.pointerId,b);paint();
    };
    b.onpointermove=e=>{
      if(!held.has(e.pointerId))return;
      const next=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>('[data-drive]');
      if(next&&next.parentElement===b.parentElement&&held.get(e.pointerId)!==next){
        held.set(e.pointerId,next);paint();
      }
    };
    b.onpointerup=b.onpointercancel=b.onlostpointercapture=e=>{held.delete(e.pointerId);paint()};
    b.oncontextmenu=e=>e.preventDefault();
  }
  window.addEventListener('blur',release);
  window.addEventListener('pagehide',release);
  document.addEventListener('visibilitychange',release);
  for(const dialog of Array.from(document.querySelectorAll('dialog')))new MutationObserver(release).observe(dialog,{attributes:true,attributeFilter:['open']});
  const toggle=document.querySelector<HTMLInputElement>('#touchMode')!;
  return ()=>{
    const controls=read();
    if(!toggle.checked)return controls;
    if(picker.selectedIndex!==current())picker.selectedIndex=current();
    const out={steer:Number(pressed('left'))-Number(pressed('right'))||controls.steer,
      throttle:pressed('stop')?-1:pressed('gas')?1:controls.throttle,
      handbrake:pressed('park')||controls.handbrake,reset:reset||controls.reset};
    reset=false;
    return out;
  };
}

export function setupTouch(){
  const toggle=document.querySelector<HTMLInputElement>('#touchMode')!;
  toggle.checked=(localStorage.getItem('drive.touch')??(navigator.maxTouchPoints>0||matchMedia('(any-pointer:coarse)').matches?'1':'0'))==='1';
  function apply(){window.dispatchEvent(new Event("blur"));document.body.classList.toggle('touch',toggle.checked)}
  toggle.onchange=()=>{apply();localStorage.setItem('drive.touch',toggle.checked?'1':'0')};
  apply();
}
