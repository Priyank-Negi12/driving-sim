import type {multiplayer,RadioState} from './multiplayer';
import {weddingVolume} from './world/baraatAudio';
import './radio.css';

const stations=[
  ['Highway Beats',new URL('./radio0.mp3',import.meta.url).href],
  ['Himalayan Sunset',new URL('./radio1.mp3',import.meta.url).href],
  ['Baraat FM',new URL('./world/baraat.wav',import.meta.url).href]
];
function parseLink(raw:string){
  const url=new URL(raw.trim());
  const host=url.hostname.replace(/^(www|m|music)\./,'');
  if(!['youtube.com','youtu.be'].includes(host)||url.protocol!=='https:')throw Error();
  const video=host==='youtu.be'?url.pathname.slice(1):url.searchParams.get('v')||url.pathname.match(/^\/(shorts|embed)\/([\w-]+)/)?.[2];
  const list=url.searchParams.get('list');
  if(list&&/^[\w-]{10,100}$/.test(list))return 'list:'+list;
  if(video&&/^[\w-]{11}$/.test(video))return 'yt:'+video;
  throw Error();
}
type Player={
  destroy():void;playVideo():void;pauseVideo():void;nextVideo():void;
  getDuration():number;previousVideo():void;setShuffle(on:boolean):void;setLoop(on:boolean):void;getCurrentTime():number;getPlayerState():number;getVideoData():{video_id?:string,title?:string,author?:string};
  seekTo(t:number,allow:boolean):void;setVolume(n:number):void
};
type YouTube={Player:new(el:HTMLElement,options:object)=>Player};
let api:Promise<YouTube>|undefined;
function youtube(){
  return api??=new Promise<YouTube>((resolve,reject)=>{
    const w=window as Window & {YT?:YouTube,onYouTubeIframeAPIReady?:()=>void};
    if(w.YT?.Player)return resolve(w.YT);
    w.onYouTubeIframeAPIReady=()=>resolve(w.YT!);
    const script=document.createElement('script');
    script.src='https://www.youtube.com/iframe_api';
    script.onerror=()=>{api=undefined;reject()};
    document.head.append(script);
  });
}
export function setupRadio(net:ReturnType<typeof multiplayer>){
  const root=document.createElement('aside');
  root.id='driveRadio';
  root.innerHTML=`<button id="radioOpen">Radio - H</button>
    <div id="musicDock"><div id="miniRadio" hidden>
      <button id="musicMove" aria-label="Move music player" title="Drag or use arrow keys">&#10303;</button>
      <button id="miniTitle" aria-label="Open radio controls"></button>
      <button id="rewind" aria-label="Back 10 seconds">&#8630;10</button>
      <button id="miniPlay" aria-label="Play"></button>
      <button id="advance" aria-label="Forward 10 seconds">10&#8631;</button>
      <input type="range" id="miniSeek" aria-label="Playback position" min="0" max="1" step=".1" value="0">
      <time id="miniTime"></time><button id="musicHome" aria-label="Reset music position" title="Reset position">&#8634;</button></div>
    </div>
    <section hidden>
    <header>INDIA DRIVE &nbsp; / &nbsp; FM <button id="radioClose" aria-label="Close radio panel">Minimize</button></header>
    <div id="radioStation"></div><small id="radioArtist"></small>
    <div class="line"><small id="elapsed"></small><input id="seek" type="range" min="0" step=".1" value="0" aria-label="Seek"><small id="duration"></small></div>
    <div class="line"><button id="prev">Prev</button><button id="radioPlay">Play</button><button id="radioNext">Next</button><button id="shuffle">Shuffle</button><button id="repeat">Repeat</button></div>
    <label class="line">Volume<input id="volume" aria-label="Radio volume" type="range" min="0" max="100"></label>
    <div id="radioMenu"><select aria-label="Choose station">${stations.map(([name],i)=>'<option value="fm'+i+'">'+name+'</option>').join('')}</select>
    <form><input type="url" placeholder="YouTube video or playlist URL" aria-label="YouTube link" required><button>Load</button></form>
    <div class="line"><select id="saved" aria-label="Saved YouTube links"></select><button id="save">Save</button><button id="remove">Remove</button></div>
    <input id="files" hidden type="file" accept="audio/mpeg,.mp3" multiple>
    <div class="line"><button id="local">Local MP3s</button><a target="_blank" rel="noopener noreferrer" href="https://open.spotify.com/">Spotify &#8599;</a><a target="_blank" rel="noopener noreferrer" href="https://music.apple.com/">Apple Music &#8599;</a></div>
    <small>Use public links you have permission to share.</small></div>

    <div id="radioDJ"></div><button id="radioHost">Become DJ</button> <button id="radioFollow">Listen together</button>
    <small role="status"></small></section><div id="radioVideo" hidden><div id="ytFloat"><div id="ytGrip"><button id="ytMove" aria-label="Move YouTube player" title="Drag or use arrow keys">&#10303; &nbsp; Move</button><button id="ytMin" title="Dock video without pausing" aria-label="Dock video without pausing">&#8601;</button><button id="ytHide" title="Hide and pause" aria-label="Hide and pause">&#8722;</button><button id="ytHome" aria-label="Reset video position" title="Reset position">&#8634;</button></div><div id="ytFrame"></div></div></div>`;
  document.body.append(root);
  const q=<T extends HTMLElement=HTMLElement>(selector:string)=>root.querySelector<T>(selector)!;
  const panel=q('section'),video=q('#radioVideo'),toggle=q('#radioOpen'),status=q('[role=status]');
  function draggable(dock:HTMLElement,floating:HTMLElement,move:HTMLElement,home:HTMLElement,positionKey:string){
    let savedPosition=localStorage.getItem(positionKey)?.split(',').map(Number);
    let drag:{id:number,x:number,y:number}|undefined;
    function bounds(){
      return [Math.max(0,innerWidth-floating.offsetWidth),Math.max(0,innerHeight-floating.offsetHeight)];
    }
    function place(x:number,y:number){
      const [w,h]=bounds();
      if(floating.id==='miniRadio'&&!video.hidden&&!drag){
        const v=q('#ytFloat').getBoundingClientRect();
        const left=v.left-floating.offsetWidth-3,right=v.right+3;
        const above=v.top-floating.offsetHeight-3,below=v.bottom+3;
        if(x>left&&x<right&&y>above&&y<below){
          const nearest=[[left,y],[right,y],[x,above],[x,below]]
            .filter(([a,b])=>a>=0&&a<=w&&b>=0&&b<=h)
            .sort(([a,b],[c,d])=>Math.hypot(a-x,b-y)-Math.hypot(c-x,d-y))[0];
          if(nearest)[x,y]=nearest;
        }
      }
      floating.style.left=Math.round(Math.max(0,Math.min(x,w)))+'px';
      floating.style.top=Math.round(Math.max(0,Math.min(y,h)))+'px';
      if(floating.id==='ytFloat'&&!drag)positionMusic();
    }
    function position(){
      if(floating.hidden||dock.hidden||drag)return;
      const [w,h]=bounds(),rect=dock.getBoundingClientRect();
      if(floating.id==='ytFloat'&&video.classList.contains('docked')){
        place(4,document.body.classList.contains('touch')?56:4);
        return;
      }
      if(savedPosition?.length===2&&savedPosition.every(Number.isFinite))
        place(savedPosition[0]*w,savedPosition[1]*h);
      else place(rect.left,rect.top);
    }
    function remember(){
      const [w,h]=bounds(),rect=floating.getBoundingClientRect();
      savedPosition=[rect.left/(w||1),rect.top/(h||1)];
      localStorage.setItem(positionKey,savedPosition.join(','));
    }
    move.onpointerdown=e=>{
      if(drag||e.button!==0)return;
      const rect=floating.getBoundingClientRect();
      drag={id:e.pointerId,x:e.clientX-rect.left,y:e.clientY-rect.top};
      move.setPointerCapture(e.pointerId);
      e.preventDefault();
    };
    move.onpointermove=e=>{
      if(drag?.id===e.pointerId)place(e.clientX-drag.x,e.clientY-drag.y);
    };
    move.onlostpointercapture=e=>{
      if(drag?.id!==e.pointerId)return;
      drag=undefined;if(!floating.hidden&&!dock.hidden){remember();position()}
    };
    move.onkeydown=e=>{
      if(!e.key.startsWith('Arrow'))return;
      e.stopPropagation();e.preventDefault();
      const rect=floating.getBoundingClientRect(),step=e.shiftKey?40:10;
      place(rect.left+(e.key==='ArrowRight'?step:e.key==='ArrowLeft'?-step:0),
        rect.top+(e.key==='ArrowDown'?step:e.key==='ArrowUp'?-step:0));
      remember();
    };
    home.onclick=()=>{savedPosition=undefined;localStorage.removeItem(positionKey);position()};
    window.addEventListener('resize',position);
    new ResizeObserver(position).observe(dock);
    return position;
  }
  const positionVideo=draggable(video,q('#ytFloat'),q('#ytMove'),q('#ytHome'),'indiaDriveVideoPosition');
  const positionMusic=draggable(q('#musicDock'),q('#miniRadio'),q('#musicMove'),q('#musicHome'),'indiaDriveMusicPosition');

  const select=q<HTMLSelectElement>('select'),input=q<HTMLInputElement>('input[type=url]'),slider=q<HTMLInputElement>('#volume');
  const play=q<HTMLButtonElement>('#radioPlay'),next=q('#radioNext'),host=q('#radioHost'),follow=q('#radioFollow');
  const seek=q<HTMLInputElement>('#seek'),saved=q<HTMLSelectElement>('#saved'),files=q<HTMLInputElement>('#files');
  const audio=new Audio();
  let library:File[]=[],objectUrl='',shuffle=false,repeat=false,scrub=false;
  const local=()=>src.startsWith('file:');
  const native=()=>fm()||local();
  const title=()=>ready?player?.getVideoData()?.title:undefined;
  const links:Record<string,string>=JSON.parse(localStorage.getItem('radioLinks')||'{}');
  function listLinks(){
    saved.replaceChildren(new Option('Saved YouTube links',''));
    for(const [value,label] of Object.entries(links))saved.add(new Option(label,value));
    localStorage.setItem('radioLinks',JSON.stringify(links));
  }
  listLinks();
  saved.onchange=()=>{if(saved.value)void load(saved.value)};
  q('#save').onclick=()=>{
    if(!/^(yt|list):/.test(src)){status.textContent='Load a YouTube link first.';return}
    links[src]=(src.startsWith('list:')?'Playlist - ':'')+(title()||src);
    listLinks();saved.value=src;status.textContent='Saved in this browser.';
  };
  q('#remove').onclick=()=>{if(saved.value){delete links[saved.value];listLinks()}};
  q('#local').onclick=()=>files.click();
  files.onchange=()=>{
    if(!files.files?.length||mine()||listener)return;
    library=Array.from(files.files);files.value='';void load('file:0');
  };
  function modes(){
    audio.loop=!!listener||repeat||fm()&&!shuffle;
    if(ready&&src.startsWith('list:')){player?.setShuffle(shuffle);player?.setLoop(repeat)}
    q('#shuffle').setAttribute('aria-pressed',String(shuffle));
    q('#repeat').setAttribute('aria-pressed',String(repeat));
  }
  q('#shuffle').onclick=()=>{shuffle=!shuffle;modes()};
  q('#repeat').onclick=()=>{repeat=!repeat;modes()};
  seek.oninput=()=>{scrub=true};
  seek.onchange=()=>{
    scrub=false;if(listener)return;
    if(native())audio.currentTime=+seek.value;else if(ready)player?.seekTo(+seek.value,true);
    lastSent='';
  };
  seek.onblur=()=>{scrub=false};
  const clock=(t:number)=>Number.isFinite(t)?Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0'):'--:--';
  slider.value=localStorage.getItem('driveVolume')??'45';
  select.value=localStorage.getItem('driveStation')??'fm0';
  if(!select.value)select.selectedIndex=0;
  let src='',player:Player|undefined,ready=false,generation=0,listener=0,wasHost=false;
  let previous:RadioState|null=null,lastSent='',lastTime=0,volume=-1;
  const mine=()=>!!net.id&&net.radio?.id===net.id;
  const fm=()=>src.startsWith('fm');
  const playing=()=>native()?!audio.paused:!video.hidden&&ready&&player?.getPlayerState()===1;
  function setVolume(){
    const level=Math.round(+slider.value*(1-.74*weddingVolume));
    if(level===volume)return;
    volume=level;audio.volume=level/100;
    if(ready)player?.setVolume(level);
  }
  slider.oninput=()=>{localStorage.setItem('driveVolume',slider.value);setVolume()};
  function reset(){
    generation++;audio.pause();audio.onloadedmetadata=null;audio.removeAttribute('src');audio.load();
    if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl=''}
    scrub=false;if(!select.value)select.selectedIndex=0;player?.destroy();player=undefined;ready=false;
    q('#ytFrame').replaceChildren();video.hidden=true;src='';volume=-1;status.textContent='';
  }
  function blocked(){status.textContent='Tap Play or press play in the video to start audio.'}
  q('#ytMin').onclick=()=>{
    const docked=video.classList.toggle('docked');
    const label=docked?'Restore video':'Dock video without pausing';
    const button=q('#ytMin');
    button.setAttribute('aria-label',label);button.title=label;
    button.innerHTML=docked?'&#8599;':'&#8601;';
    if(docked)show(false);
    positionVideo();
  };
  const hiddenVideo=()=>!!src&&!native()&&!!video.hidden;
  q('#ytHide').onclick=()=>{
    if(ready)player?.pauseVideo();
    video.hidden=true;lastSent='';show(false);
  };
  function transport(start:boolean){
    if(hiddenVideo())return;
    if(native()){
      if(start)void audio.play().catch(blocked);
      else audio.pause();
    }else if(ready){
      if(start)player?.playVideo();else player?.pauseVideo();
    }
  }
  function sync(r:RadioState,force=false){
    if(hiddenVideo())return;
    const position=r.pos+(r.playing?Math.max(0,net.time-r.at):0);
    if(fm()){
      if(Number.isFinite(audio.duration)){
        const target=position%audio.duration;
        if(Math.abs(audio.currentTime-target)>.65)audio.currentTime=target;
      }
    }else if(ready&&player&&Math.abs(player.getCurrentTime()-position)>1.8)player.seekTo(position,true);
    if(force&&playing()!==r.playing)transport(r.playing);
  }
  async function load(value:string,start=true){
    reset();src=value;const token=generation;lastSent='';
    modes();
    if(native()){
      select.value=value;
      audio.src=local()?(objectUrl=URL.createObjectURL(library[+value.slice(5)])):stations[+value[2]][1];setVolume();
      audio.onloadedmetadata=()=>{if(listener&&net.radio)sync(net.radio)};
      if(start)transport(true);
      return;
    }
    select.selectedIndex=-1;video.hidden=false;status.textContent='Loading YouTube...';
    const el=document.createElement('div');q('#ytFrame').append(el);positionVideo();
    try{
      const yt=await youtube();if(token!==generation)return;
      const list=value.startsWith('list:');
      player=new yt.Player(el,{width:'100%',height:'100%',videoId:list?undefined:value.slice(3),
        playerVars:{playsinline:1,origin:location.origin,...(list?{listType:'playlist',list:value.slice(5)}:{})},
        events:{
          onReady:()=>{if(token!==generation)return;ready=true;modes();volume=-1;setVolume();status.textContent='';
            if(listener&&net.radio)sync(net.radio,true);else if(start)transport(true)},
          onError:()=>{if(token===generation)status.textContent='Video unavailable or embedding disabled. Try another link.'},
          onStateChange:(e:{data:number})=>{if(token===generation&&hiddenVideo()&&e.data===1){player?.pauseVideo();return}if(token===generation&&e.data===0&&repeat&&!listener&&src.startsWith('yt:')){player?.seekTo(0,true);player?.playVideo()}},
          onAutoplayBlocked:blocked
        }});
    }catch{status.textContent='YouTube unavailable. Try an FM station.'}
  }
  function choose(){
    localStorage.setItem('driveStation',select.value);
    void load(select.value);
  }
  select.onchange=choose;
  q('form').onsubmit=e=>{
    e.preventDefault();
    try{const link=parseLink(input.value);input.blur();void load(link)}
    catch{status.textContent='Enter a valid HTTPS YouTube video or playlist link.'}
  };
  function skip(d:number){
    if(listener)return;
    if(src.startsWith('list:')){if(hiddenVideo()){video.hidden=false;positionVideo()}if(ready)d>0?player?.nextVideo():player?.previousVideo();return}
    if(src.startsWith('yt:')){
      const queue=Object.keys(links);
      if(queue.length){
        const i=queue.indexOf(src);
        const jump=shuffle&&queue.length>1?1+Math.floor(Math.random()*(queue.length-1)):d;
        void load(queue[(i+jump+queue.length)%queue.length]);return;
      }
    }
    const count=local()?library.length:stations.length;
    const i=local()?+src.slice(5):select.selectedIndex;
    const jump=shuffle&&count>1?1+Math.floor(Math.random()*(count-1)):d;
    const to=(i+jump+count)%count;
    if(local())void load('file:'+to);
    else{select.selectedIndex=to;choose()}
  }
  next.onclick=()=>skip(1);q('#prev').onclick=()=>skip(-1);
  audio.onended=()=>{if(native()&&!listener)skip(1)};
  audio.onerror=()=>{if(native())status.textContent='Audio unavailable. Choose another track.'};
  play.onclick=()=>{
    if(hiddenVideo()){
      video.hidden=false;positionVideo();
      if(listener&&net.radio){
        if(net.radio.src!==src)void load(net.radio.src,net.radio.playing);
        else sync(net.radio,true);
      }else transport(true);
      refresh();return;
    }
    status.textContent='';
    if(listener&&net.radio){sync(net.radio,true);return}
    if(!src){if(!select.value)select.selectedIndex=0;choose()}else transport(!playing());
  };
  host.onclick=()=>{if(mine())net.tune('leave');else if(net.connected&&!net.radio)net.tune('claim')};
  follow.onclick=()=>{
    if(listener){listener=0;reset()}
    else if(net.radio&&!mine()){listener=net.radio.id;previous=net.radio;void load(previous.src,previous.playing)}
    refresh();
  };
  const mini=q('#miniRadio'),bar=q<HTMLInputElement>('#miniSeek'),pause=q('#miniPlay');
  let dragging=false;
  function jump(pos:number){
    if(listener||bar.disabled)return;
    const target=Math.min(+bar.max,Math.max(0,pos));
    if(native())audio.currentTime=target;else if(ready)player?.seekTo(target,true);
    bar.value=String(target);lastSent='';
  }
  bar.oninput=()=>{dragging=true;q('#miniTime').textContent=clock(+bar.value)};
  bar.onchange=()=>{dragging=false;jump(+bar.value);bar.blur()};
  bar.onblur=()=>{dragging=false};
  q('#rewind').onclick=()=>jump(+bar.value-10);
  q('#advance').onclick=()=>jump(+bar.value+10);
  pause.onclick=()=>play.click();
  q('#miniTitle').onclick=()=>show(true);
  function show(open:boolean){
    panel.hidden=!open;toggle.hidden=open;toggle.setAttribute('aria-label','Open radio controls');refresh();
    if(!open){input.blur();root.scrollTop=0}
  }
  document.addEventListener('pointerdown',e=>{
    if(!panel.hidden&&src&&e.target instanceof Element&&e.target.closest('[data-drive]'))show(false);
  },true);
  toggle.onclick=()=>show(true);
  q('#radioClose').onclick=()=>show(false);
  root.addEventListener('keydown',e=>{if(e.target===input||e.code==='Space'||e.code.startsWith('Arrow')&&(e.target instanceof HTMLSelectElement||e.target instanceof HTMLInputElement))e.stopPropagation()});
  input.onfocus=()=>window.dispatchEvent(new Event('blur'));
  window.addEventListener('keydown',e=>{
    if(!panel.hidden&&src&&['KeyW','ArrowUp'].includes(e.code)&&!(e.target instanceof HTMLInputElement))show(false);
    if(e.code==='KeyH'&&!e.repeat&&(!(e.target instanceof HTMLInputElement)||e.target===bar)&&!document.querySelector('dialog[open]'))show(!!panel.hidden);
  });
  function refresh(){
    const r=net.radio;
    host.hidden=net.seat?.driver===net.id||local()||!net.connected||!!r&&!mine();
    host.textContent=net.seat?(mine()?'Stop sharing':'Share ride radio'):mine()?'End broadcast':'Become DJ';
    follow.hidden=!r||mine();
    follow.textContent=listener?'Stop listening':net.seat?'Listen to passenger':'Listen together';
    q('#radioMenu').hidden=!!listener;next.hidden=!!listener;
    q('#radioDJ').textContent=!net.connected?'Join multiplayer to DJ':r?'DJ - '+r.name:'DJ seat open';
    if(net.seat)q('#radioDJ').textContent=net.seat.rider===net.id?'Private radio with '+net.seat.name:r?net.seat.name+' is sharing music':'Waiting for passenger radio';
    const file=local()?library[+src.slice(5)].name.replace(/\.mp3$/i,'').split(' - '):[];
    q('#radioStation').textContent=local()?file.at(-1)!:fm()?stations[+src[2]][0]:title()||(src?'YouTube':'Choose a station');
    q('#radioArtist').textContent=local()?(file.length>1?file[0]:'On this device'):fm()?'India Drive FM':ready?player?.getVideoData()?.author||'YouTube':'';
    const length=native()?audio.duration:ready?player!.getDuration():0;
    const at=native()?audio.currentTime:ready?player!.getCurrentTime():0;
    seek.disabled=hiddenVideo()||!!listener||!Number.isFinite(length)||!length;
    if(!scrub){seek.max=String(length||1);seek.value=String(at||0)}
    q('#elapsed').textContent=clock(+seek.value);q('#duration').textContent=clock(length);
    q('#local').hidden=mine();
    for(const id of ['#prev','#repeat','#shuffle'])q(id).hidden=!!listener;
    if(local()&&net.connected)q('#radioDJ').textContent='Switch to FM or YouTube to host';
    play.textContent=hiddenVideo()?'Restore':listener?'Re-sync':playing()?'Pause':'Play';
    toggle.textContent=r&&!mine()&&!listener?'DJ live - H':'Radio - H';
    next.textContent='Next';
    mini.hidden=!panel.hidden||!src;toggle.hidden=!panel.hidden||!!src;
    if(!mini.hidden){
      positionMusic();
      q('#miniTitle').textContent=hiddenVideo()?'Video paused':q('#radioStation').textContent||'Radio';
      pause.setAttribute('aria-label',play.textContent!);
      pause.innerHTML=hiddenVideo()?'&#9654;':listener?'Sync':playing()?'&#10074;&#10074;':'&#9654;';
      bar.disabled=seek.disabled;
      q<HTMLButtonElement>('#rewind').disabled=q<HTMLButtonElement>('#advance').disabled=bar.disabled;
      if(!dragging){bar.max=String(length||1);bar.value=String(at||0)}
      q('#miniTime').textContent=clock(+bar.value)+' / '+clock(length);
    }
  }
  setInterval(()=>{
    const r=net.radio;
    if(listener&&listener!==r?.id){listener=0;reset()}
    if(listener&&r&&!hiddenVideo()){
      if(src!==r.src)void load(r.src,r.playing);
      else sync(r,previous!==r);
      previous=r;
    }
    if(mine()&&local())net.tune('leave');
    if(mine()&&src&&!local()){
      const id=ready?player?.getVideoData()?.video_id:undefined;
      const track=fm()?src:id?'yt:'+id:'';
      if(!track&&r?.playing)net.tune('set',r.src,r.pos,false);
      const pos=fm()?audio.currentTime:ready?player!.getCurrentTime():0;
      const key=track+playing();
      if(track&&(key!==lastSent||net.time-lastTime>4)){
        net.tune('set',track,pos,playing());lastTime=net.time;lastSent=key;
      }
    }else if(wasHost)lastSent='';
    wasHost=mine();setVolume();
    refresh();
  },500);
  refresh();
}
