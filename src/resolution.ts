// Scale relative to a pixel budget so a resize preserves the quality level.
export function adaptiveResolution(quality:'low'|'medium'|'high'){
  const budget={low:720000,medium:1440000,high:2200000}[quality];
  const minimum={low:.72,medium:.76,high:.86}[quality];
  let scale=quality==='high'?1:.9;
  let previous=NaN,elapsed=0,count=0,slow=0,fast=0;
  function reset(){
    previous=NaN;
    elapsed=count=slow=fast=0;
  }
  function sample(time:number,paused:boolean){
    if(paused){reset();return}
    const dt=time-previous;
    previous=time;
    // A suspended tab or loading stall says little about sustained GPU load.
    if(!(dt>0)||dt>150){elapsed=count=slow=fast=0;return}
    elapsed+=dt;
    count++;
    if(elapsed<600)return;
    const fps=count*1000/elapsed;
    elapsed=count=0;
    slow=fps<49?slow+1:0;
    fast=fps>=57?fast+1:0;
    if(slow>=2&&scale>minimum){
      scale=Math.max(minimum,scale-.05);
      reset();
    }else if(fast>=2&&scale<1){
      scale=Math.min(1,scale+.06);
      reset();
    }
  }
  return {sample,reset,ratio(width:number,height:number,dpr:number){
    return Math.min(dpr,Math.sqrt(budget/Math.max(1,width*height)))*scale;
  }};
}
