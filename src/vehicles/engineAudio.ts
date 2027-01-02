import type {Style,VehicleSpec} from './specs';

// Firing angles over two crank revolutions, with separate exhaust and intake resonances.
const profiles:Record<Style,{idle:number,limit:number,fire:number[],body:number,bark:number,clatter:number,gears:number[] }>={
  pickup:{idle:790,limit:4200,fire:[0,180,360,540],body:118,bark:470,clatter:.44,gears:[.21,.36,.54,.74,1]},
  coupe:{idle:880,limit:7400,fire:[0,120,240,360,480,600],body:156,bark:650,clatter:.08,gears:[.22,.36,.51,.68,.84,1]},
  offroad:{idle:850,limit:4600,fire:[0,180,360,540],body:98,bark:330,clatter:.25,gears:[.19,.34,.53,.75,1]},
  adventure:{idle:1200,limit:8650,fire:[0,360],body:114,bark:490,clatter:.17,gears:[.26,.41,.56,.72,.86,1]},
  naked:{idle:1450,limit:11400,fire:[0,180,360,540],body:209,bark:790,clatter:.06,gears:[.31,.47,.62,.76,.89,1]},
  cruiser:{idle:1100,limit:6800,fire:[0,270],body:88,bark:295,clatter:.12,gears:[.23,.39,.57,.76,1]},
  truck:{idle:610,limit:2350,fire:[0,120,240,360,480,600],body:82,bark:374,clatter:.72,gears:[.12,.2,.3,.41,.53,.67,.83,1]},
  bus:{idle:690,limit:2850,fire:[0,120,240,360,480,600],body:105,bark:282,clatter:.38,gears:[.17,.31,.5,.74,1]}
};
const clamp=(v:number)=>Math.min(1,Math.max(0,v));
const tau=2*Math.PI;

// Bake repeating combustion pulses once. No per-sample JS on the audio thread.
export function combustion(style:Style){
  const p=profiles[style],rate=24000;
  const rpm=p.idle*2,period=Math.round(rate*120/rpm);
  const data=new Float32Array(period*8);
  let seed=73;
  function noise(){seed=Math.imul(seed,1664525)+1013904223|0;return seed/2147483648}
  for(let cycle=0;cycle<8;cycle++)for(const angle of p.fire){
    const start=Math.round((cycle+angle/720+noise()*.0015)*period);
    const amp=1+.09*noise()+.12*Math.cos(angle*tau/720);
    for(let i=0;i<rate*.095;i++){
      const t=i/rate;
      const exhaust=Math.sin(tau*p.body*t+.6*(1-Math.exp(-300*t)))*Math.exp(-62*t);
      const intake=Math.sin(tau*p.bark*t)*Math.exp(-145*t);
      const knock=noise()*Math.exp(-310*t)*p.clatter;
      data[(start+i+data.length)%data.length]+=amp*(1-Math.exp(-2200*t))*(exhaust+.46*intake+knock);
    }
  }
  let power=0;
  for(const sample of data)power+=sample*sample;
  const scale=.36/Math.sqrt(power/data.length);
  for(let i=0;i<data.length;i++)data[i]=Math.tanh(data[i]*scale);
  return {data,rate,rpm:rate*120/period};
}

export function engineAudio(menu:HTMLDialogElement,volume:HTMLInputElement){
  let ctx:AudioContext|undefined,master:GainNode,noise:AudioBuffer;
  const loops=new Map<Style,{buffer:AudioBuffer,rpm:number}>();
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
    let loop=loops.get(spec.style);
    if(!loop){
      const {data,rate,rpm}=combustion(spec.style);
      const buffer=c.createBuffer(1,data.length,rate);
      buffer.getChannelData(0).set(data);
      loop={buffer,rpm};
      loops.set(spec.style,loop);
    }
    const base=loop.rpm;
    const motor=c.createBufferSource(),filter=c.createBiquadFilter(),gain=c.createGain();
    const pan=c.createStereoPanner(),mix=c.createGain();
    motor.buffer=loop.buffer;motor.loop=true;motor.playbackRate.value=p.idle/base;
    filter.Q.value=.35;
    motor.connect(filter).connect(gain).connect(mix);
    mix.gain.value=0;
    mix.connect(pan).connect(master);
    const tyres=c.createBufferSource(),road=c.createBiquadFilter(),rumble=c.createGain();
    tyres.buffer=noise;tyres.loop=true;rumble.gain.value=0;
    road.type='bandpass';
    tyres.connect(road).connect(rumble).connect(mix);
    motor.start();tyres.start();
    let gear=0,shiftEnd=0,lastSpeed=0,lastBrake=-10,braking=false;
    return {spec,seen:frame,
      stop(){
        const now=c.currentTime;
        mix.gain.setTargetAtTime(0,now,.015);
        motor.stop(now+.09);tyres.stop(now+.09);
        motor.onended=()=>pan.disconnect();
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
        tune(motor.playbackRate,rpm/base,spec.heavy ? .14 :spec.bike ? .045 :.08);
        tune(filter.frequency,(410+rpm*.24+load*2400)*(inside&&!spec.bike ? .54 :1));
        tune(gain.gain,(.18+.32*load+.1*revs)*(shifting ? .45 :1),.032);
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
    if(!ctx||ctx.state!=='running'||document.hidden||menu.open||volume.value==='0')return;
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
