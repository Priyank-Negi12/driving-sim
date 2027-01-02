import regions from './engineLoops.json';
import type {Style,VehicleSpec} from './specs';

// Idle playback speed and upper-register pitch are tuned to each recording.
const profiles:Record<Style,{idle:number,limit:number,rates:[number,number],gears:number[] }>={
  pickup:{idle:790,limit:4200,rates:[.98,1.95],gears:[.21,.36,.54,.74,1]},
  coupe:{idle:880,limit:7400,rates:[.86,1.56],gears:[.22,.36,.51,.68,.84,1]},
  offroad:{idle:850,limit:4600,rates:[1,1.47],gears:[.19,.34,.53,.75,1]},
  adventure:{idle:1200,limit:8650,rates:[.91,2.12],gears:[.26,.41,.56,.72,.86,1]},
  naked:{idle:1450,limit:11400,rates:[1,3.18],gears:[.31,.47,.62,.76,.89,1]},
  cruiser:{idle:1100,limit:6800,rates:[.94,1.78],gears:[.23,.39,.57,.76,1]},
  truck:{idle:610,limit:2350,rates:[.76,1.55],gears:[.12,.2,.3,.41,.53,.67,.83,1]},
  bus:{idle:690,limit:2850,rates:[.91,1.87],gears:[.17,.31,.5,.74,1]}
};
const clamp=(v:number)=>Math.min(1,Math.max(0,v));
const engineURL=new URL('./engines.wav',import.meta.url).href;
export function engineAudio(menu:HTMLDialogElement,volume:HTMLInputElement){
  let ctx:AudioContext|undefined,master:GainNode,noise:AudioBuffer;
  let bank:AudioBuffer|undefined,loading=false;
  async function load(c:AudioContext){
    loading=true;
    try{
      const response=await fetch(engineURL);
      if(!response.ok)throw Error('Engine samples '+response.status);
      bank=await c.decodeAudioData(await response.arrayBuffer());
    }catch(error){console.warn('Vehicle sounds unavailable',error)}
    finally{loading=false}
  }
  const voices=new Map<number,ReturnType<typeof voice>>();
  let frame=0;
  function levels(){
    if(!ctx)return;
    const gain=document.hidden||menu.open?0:Number(volume.value)/100;
    master.gain.setTargetAtTime(gain,ctx.currentTime,.04);
  }
  function unlock(){
    if(!window.AudioContext)return;
    if(!ctx){
      ctx=new AudioContext();
      master=ctx.createGain();
      master.gain.value=0;
      master.connect(ctx.destination);
      noise=ctx.createBuffer(1,24000,24000);
      const samples=noise.getChannelData(0);
      for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
      levels();
    }
    if(!bank&&!loading)void load(ctx);
    if(ctx.state!=='running')void ctx.resume().catch(()=>{});
  }
  window.addEventListener('pointerdown',unlock);
  window.addEventListener('keydown',unlock);
  window.addEventListener('touchend',unlock);
  document.addEventListener('visibilitychange',levels);
  new MutationObserver(levels).observe(menu,{attributes:true,attributeFilter:['open']});
  volume.addEventListener('input',levels);

  function voice(c:AudioContext,spec:VehicleSpec){
    const p=profiles[spec.style];
    const filter=c.createBiquadFilter(),gain=c.createGain();
    const pan=c.createStereoPanner(),mix=c.createGain();
    filter.Q.value=.35;
    filter.connect(gain).connect(mix);
    // WAV frame offsets refer to the original 24 kHz recording, even after browser resampling.
    const [idle,drive]=regions[spec.style].map(([a,b])=>{
      const source=c.createBufferSource(),level=c.createGain();
      source.buffer=bank!;
      source.loop=true;
      source.loopStart=a/24000;
      source.loopEnd=b/24000;
      level.gain.value=0;
      source.connect(level).connect(filter);
      source.start(0,source.loopStart);
      return {source,level};
    });
    mix.gain.value=0;
    mix.connect(pan).connect(master);
    const tyres=c.createBufferSource(),road=c.createBiquadFilter(),rumble=c.createGain();
    tyres.buffer=noise;tyres.loop=true;rumble.gain.value=0;
    road.type='bandpass';
    tyres.connect(road).connect(rumble).connect(mix);
    tyres.start();
    let gear=0,shiftEnd=0,lastSpeed=0,lastBrake=-10,braking=false;
    return {spec,seen:frame,
      stop(){
        const now=c.currentTime;
        mix.gain.setTargetAtTime(0,now,.015);
        idle.source.stop(now+.09);drive.source.stop(now+.09);tyres.stop(now+.09);
        tyres.onended=()=>pan.disconnect();
      },
      play(speed:number,throttle:number|undefined,brake:boolean,dirt:boolean,inside:boolean,level:number,side:number){
        const now=c.currentTime,v=Math.abs(speed),fraction=v/spec.maxSpeed;
        const load=throttle===undefined?(v>lastSpeed+.008 ? .85 :v>.8 ? .32 :0):
          brake||speed*throttle<-.5?0:Math.abs(throttle);
        const before=gear;
        if(speed<0)gear=0;
        else if(now>=shiftEnd){
          while(gear<p.gears.length-1&&fraction>p.gears[gear]*(.74+.22*load))gear++;
          while(gear>0&&fraction<p.gears[gear-1]*.61)gear--;
        }
        if(before!==gear)shiftEnd=now+(spec.heavy ? .27 :spec.bike ? .075 :.14);
        const shifting=now<shiftEnd;
        const revs=clamp(fraction/(speed<-.5 ? .27 :p.gears[gear]));
        const rpm=Math.max(p.idle+(p.limit-p.idle)*load*.14,p.limit*revs)+Math.sin(now*12)*p.idle*.014;
        const tune=(param:AudioParam,value:number,t=.07)=>param.setTargetAtTime(value,now,t);
        const normalized=clamp((rpm-p.idle)/(p.limit-p.idle));
        const blend=clamp((normalized-.025)*2.25+load*.17);
        const lag=spec.heavy ? .16 : spec.bike ? .055 : .09;
        tune(idle.source.playbackRate,p.rates[0]*(1+normalized*1.8),lag);
        tune(drive.source.playbackRate,.64+(p.rates[1]-.64)*normalized,lag);
        tune(idle.level.gain,Math.cos(blend*Math.PI/2),lag);
        tune(drive.level.gain,Math.sin(blend*Math.PI/2),lag);
        tune(filter.frequency,(1400+normalized*1800+load*3800)*(inside&&!spec.bike ? .46 :1));
        tune(gain.gain,(.21+.33*load+.14*revs)*(shifting ? .52 :1),.045);
        tune(road.frequency,dirt?250:510+v*12);
        tune(rumble.gain,clamp(v/28)*(dirt ? .19 :.08)+(brake&&v>6 ? .14 :0));
        tune(mix.gain,level);tune(pan.pan,side);
        if(spec.heavy&&braking&&!brake&&now-lastBrake>1.2){
          const air=c.createBufferSource(),hiss=c.createGain(),high=c.createBiquadFilter();
          air.buffer=noise;high.type='highpass';high.frequency.value=1700;
          hiss.gain.setValueAtTime(.14,now);
          hiss.gain.exponentialRampToValueAtTime(.0001,now+.62);
          air.connect(high).connect(hiss).connect(mix);
          air.start();air.stop(now+.65);lastBrake=now;
        }
        braking=brake&&(v>1||braking);lastSpeed=v;
      }
    };
  }
  function play(id:number,spec:VehicleSpec,speed:number,level:number,side:number,throttle?:number,brake=false,dirt=false,inside=false){
    if(!bank||!ctx||ctx.state!=='running'||document.hidden||menu.open||volume.value==='0')return;
    let v=voices.get(id);
    if(!v||v.spec!==spec){
      v?.stop();
      v=voice(ctx,spec);
      voices.set(id,v);
    }
    v.seen=frame;
    v.play(speed,throttle,brake,dirt,inside,level,side);
  }
  return {play,finish(){
    for(const [id,v] of voices)if(v.seen!==frame){v.stop();voices.delete(id)}
    frame++;
  }};
}
