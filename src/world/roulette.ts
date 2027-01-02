
import './roulette.css';
import {draw,menu,tiers} from '../../rewards.mjs';
const colors=['#c7dbde','#62bfff','#d194ff','#ffc447'];
export const spinTime=2.8;
export function roulette(){
  const panel=document.createElement('section');
  panel.id='dhabaRoll';
  panel.hidden=true;
  panel.innerHTML='<header>CHAI DHABA &nbsp; / &nbsp; ROULETTE</header><div><main></main></div><strong aria-live="polite"></strong><small></small><button aria-label="Toggle roulette sound"></button>';
  document.body.append(panel);
  const reel=panel.querySelector('main')!,title=panel.querySelector('strong')!,detail=panel.querySelector('small')!,sound=panel.querySelector('button')!;
  const cue=new Audio(new URL('./dhaba.wav',import.meta.url).href);
  cue.volume=.42;
  function mute(value:boolean){
    cue.muted=value;
    sound.textContent=value?'Sound off':'Sound on';
    sound.setAttribute('aria-pressed',String(!value));
  }
  mute(localStorage.getItem('dhabaMute')==='1');
  sound.onclick=()=>{mute(!cue.muted);localStorage.setItem('dhabaMute',cue.muted?'1':'0')};
  let last=-1,shown=false,requested=-Infinity;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  return {
    arm(){
      // Unlock playback on the tap, but wait for the server before rolling.
      requested=performance.now();
      cue.currentTime=0;cue.volume=0;
      void cue.play().catch(()=>{});
    },
    update(meal:[number,number]|null|undefined,now:number){
      const end=meal?.[1]??0,t=now-end+25+spinTime;
      if(!meal||t<0||t>5.5){
        if(!panel.hidden){panel.hidden=true;cue.pause()}
        return;
      }
      const k=meal[0],tier=menu[k][1];
      if(last!==end){
        last=end;shown=false;panel.hidden=false;panel.classList.remove('won','legend');
        title.textContent='Rolling the menu';detail.textContent='Which dish will land?';
        panel.style.setProperty('--accent','#ffd889');
        // The server result occupies the centre slot at rest.
        reel.innerHTML=Array.from({length:26},(_,i)=>{
          const [name,rank,icon]=menu[i===23?k:draw()];
          return '<b style="color:'+colors[rank]+'">'+icon+'<span>'+name+'</span></b>';
        }).join('');
        if(performance.now()-requested<6000&&t<spinTime){
          cue.currentTime=t;cue.volume=.42;void cue.play().catch(()=>{});
        }
      }
      if(shown)return;
      const left=Math.max(0,1-t/spinTime);
      reel.style.transform='translateX('+(-23+(reduced.matches?Math.ceil(left*4):21*left**2.2))*100+'%)';
      if(t>=spinTime){
        shown=true;panel.style.setProperty('--accent',colors[tier]);
        panel.classList.add('won');panel.classList.toggle('legend',tier===3);
        title.textContent=tiers[tier]+' / '+menu[k][0];
        detail.textContent=menu[k][3]+'  /  25 s';
      }
    }
  };
}
