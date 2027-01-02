export let weddingVolume=0;
export function baraatAudio(){
  let context:AudioContext|undefined,clip:AudioBuffer|undefined,source:AudioBufferSourceNode|undefined;
  let gain:GainNode|undefined,origin=-1,loading=false;
  const url=new URL('./baraat.wav',import.meta.url);
  const mute=document.createElement('button');
  mute.hidden=true;
  mute.style.cssText='position:fixed;left:16px;top:26%;z-index:5;background:#132932;color:#ffdc84;border:1px solid #ffc568;border-radius:10px;padding:10px';
  document.body.append(mute);
  let muted=localStorage.getItem('baraatMute')==='1';
  function unlock(){
    if(!window.AudioContext||muted)return;
    context??=new AudioContext();
    if(context.state==='suspended')void context.resume().catch(()=>{});
  }
  window.addEventListener('pointerdown',unlock);
  window.addEventListener('keydown',unlock);
  mute.onclick=()=>{muted=!muted;localStorage.setItem('baraatMute',muted?'1':'0');unlock()};
  function stop(){source?.stop();source?.disconnect();source=undefined}
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
  return (time:number,start:number,volume:number)=>{
    weddingVolume=muted||!source?0:volume;
    if(mute.hidden!==(volume<=.001))mute.hidden=volume<=.001;
    const label=muted?'Music off':'Music on';
    if(!mute.hidden&&mute.textContent!==label)mute.textContent=label;
    if(muted||!context||document.hidden||volume<=0){if(source)stop();return}
    const ctx=context;
    if(!clip&&!loading){
      loading=true;
      fetch(url).then(r=>r.arrayBuffer()).then(b=>ctx.decodeAudioData(b)).then(b=>clip=b).catch(()=>{mute.hidden=true});
    }
    if(!clip||ctx.state!=='running')return;
    if(!gain){gain=ctx.createGain();gain.gain.value=0;gain.connect(ctx.destination)}
    if(!source||origin!==start){
      stop();origin=start;
      source=ctx.createBufferSource();source.buffer=clip;source.loop=true;
      source.connect(gain);source.start(0,(time-start)%clip.duration);
    }
    gain.gain.setTargetAtTime(.68*volume,ctx.currentTime,.08);
  };
}