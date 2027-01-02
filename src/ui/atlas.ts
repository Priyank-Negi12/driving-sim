import {spans,title} from '../world/crossings';
import {drawChannels} from '../world/water';
import type { Manifest } from '../world/chunkFormat';

type Marker={yaw?:number,name:string,x:number,z:number,id:number};
export function atlas(maps:Manifest[], drivers:()=>Marker[],net:ReturnType<typeof import("../multiplayer").multiplayer>){
  const launch=document.createElement('button');
  launch.textContent='Map · M';
  document.querySelector('#convoy')!.prepend(launch);
  launch.style.marginRight='6px';
  const panel=document.createElement('dialog');
  panel.id='atlas';
  panel.innerHTML=`<canvas aria-label="Roads, towns and live drivers"></canvas>
    <header><b>Road map</b><select aria-label="Find landmark"><option value="">Find landmark</option></select><button>All roads</button><button>Players</button><button aria-label="Zoom in">+</button><button aria-label="Zoom out">−</button><button>Close</button></header>
    <aside></aside><footer>↑ N　·　<span style="color:#9cdcff">Bridge</span>　<span style="color:#d6b3ff">Tunnel</span>　·　Drag to pan　·　M to return</footer>`;
  document.body.append(panel);
  const canvas=panel.querySelector('canvas')!,ctx=canvas.getContext('2d')!;
  const roster=panel.querySelector('aside')!;
  const [all,group,plus,minus,close]=Array.from(panel.querySelectorAll('button'));
  const points=maps.flatMap(m=>m.road.map(([x,,z])=>({x,z})));
  const roads=maps.map(m=>{
    const path=new Path2D();
    m.road.forEach(([x,,z],i)=>i?path.lineTo(x,z):path.moveTo(x,z));
    return path;
  });
  let x=0,z=0,s=1,follow:number|undefined,signature='',next=0;
  function fit(list:{x:number,z:number}[],span:number){
    let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
    for(const p of list){l=Math.min(l,p.x);r=Math.max(r,p.x);t=Math.min(t,p.z);b=Math.max(b,p.z);}
    x=(l+r)/2;z=(t+b)/2;
    s=Math.min(innerWidth*.68/Math.max(span,r-l),innerHeight*.65/Math.max(span,b-t));
    follow=undefined;next=0;
  }
  const select=panel.querySelector('select')!;
  const destinations:{x:number,z:number}[][]=[];
  for(const m of maps){
    const section=document.createElement('optgroup');
    section.label=m.name.replaceAll('_',' ').toUpperCase();
    const locations=[...m.landmarks.map(l=>({name:l.name,start:l.roadIndex,end:l.roadIndex})),
      ...spans(m).filter(f=>f.name||f.kind==='tunnel').map(f=>({...f,name:title(f)}))];
    for(const f of locations.sort((a,b)=>a.start-b.start)){
      section.append(new Option(f.name,String(destinations.length)));
      destinations.push(m.road.slice(f.start,f.end+1).map(([x,,z])=>({x,z})));
    }
    select.append(section);
  }
  select.onchange=()=>{if(select.value!=='')fit(destinations[Number(select.value)],240);select.value='';select.blur();};
  const controls=document.createElement('nav');
  controls.style.cssText='position:absolute;bottom:55px;left:50%;transform:translateX(-50%);width:92%;text-align:center';
  panel.append(controls);
  const countdown=document.createElement('b');controls.append(countdown);
  for(const cue of ['Left','Right','Straight','Turn around','Slow down','Stop']){
    const btn=document.createElement('button');btn.textContent=cue;
    btn.onclick=()=>{net.command(cue);btn.blur()};controls.append(btn);
  }
  let goal:number[]|undefined;
  function mode(){
    const g=net.mode;
    launch.disabled=g?.role==='driver'&&!!g.nav;
    if(launch.disabled&&panel.open)panel.close();
    if(g?.target!==goal){
      if(goal&&!g?.target&&panel.open)panel.close();
      goal=g?.target;
      if(goal&&!panel.open)toggle();
      if(goal)focusGoal();
    }
  }
  function focusGoal(){
    const driver=drivers().find(v=>v.id===net.mode?.driver);
    if(goal&&driver)fit([driver,{x:goal[0],z:goal[2]}],180);
  }
  function toggle(){
    if(launch.disabled)return;
    if(panel.open){panel.close();return;}
    window.dispatchEvent(new Event('blur'));
    panel.showModal();fit(drivers(),145);focusGoal();draw();
  }
  launch.onclick=close.onclick=toggle;
  window.addEventListener('keydown',e=>{
    if(document.querySelector('#home[open]'))return;
    if(e.target instanceof HTMLInputElement)return;
    if(e.target===select&&e.code!=='KeyM'){e.stopImmediatePropagation();return;}
    if(e.code==='KeyM'&&!e.repeat){e.preventDefault();toggle();}
    if(panel.open&&e.code!=='Escape'&&e.code!=='KeyT')e.stopImmediatePropagation();
  },true);
  all.onclick=()=>fit(points,1);group.onclick=()=>goal?focusGoal():fit(drivers(),145);
  function zoom(f:number,dx=0,dy=0){
    const n=Math.max(.001,Math.min(32,s*f));
    x+=dx*(1/s-1/n);z+=dy*(1/s-1/n);s=n;next=0;
  }
  plus.onclick=()=>zoom(1.8);minus.onclick=()=>zoom(1/1.8);
  canvas.onwheel=e=>{e.preventDefault();zoom(e.deltaY<0?1.3:1/1.3,e.clientX-innerWidth/2,e.clientY-innerHeight/2);};
  let px=0,py=0;
  canvas.onpointerdown=e=>{px=e.clientX;py=e.clientY;canvas.setPointerCapture(e.pointerId)};
  canvas.onpointermove=e=>{
    if(!canvas.hasPointerCapture(e.pointerId))return;
    follow=undefined;x-=(e.clientX-px)/s;z-=(e.clientY-py)/s;px=e.clientX;py=e.clientY;next=0;
  };
  function draw(){
    if(!panel.open||performance.now()<next)return;
    next=performance.now()+85;
    const list=drivers(),focus=list.find(p=>p.id===follow);
    if(focus){x=focus.x;z=focus.z;}
    const key=JSON.stringify(list.map(p=>[p.id,p.name]));
    if(signature!==key){
      signature=key;roster.replaceChildren();
      for(const p of list){
        const btn=document.createElement('button');btn.textContent=p.name;
        btn.onclick=()=>{follow=p.id;s=3;next=0;};roster.append(btn);
      }
    }
    const w=innerWidth,h=innerHeight,d=Math.min(2,devicePixelRatio);
    if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){
      canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);
    }
    ctx.setTransform(d,0,0,d,0,0);ctx.fillStyle='#0d1015';ctx.fillRect(0,0,w,h);
    const u=(a:number)=>w/2+(a-x)*s,v=(b:number)=>h/2+(b-z)*s;
    const gap=10**Math.floor(Math.log10(450/s));
    ctx.fillStyle='#21262c';
    for(let a=u(0)%(gap*s);a<w;a+=gap*s)ctx.fillRect(a,0,1,h);
    for(let b=v(0)%(gap*s);b<h;b+=gap*s)ctx.fillRect(0,b,w,1);
    ctx.save();ctx.translate(u(0),v(0));ctx.scale(s,s);ctx.lineJoin='round';ctx.lineCap='round';
    drawChannels(ctx,x,z,w/s,h/s,s);
    for(const border of [true,false]){
      ctx.lineWidth=(Math.max(2.5,s*7)+(border?3:0))/s;
      ctx.strokeStyle=border?'#454849':'#ffce81';
      for(const road of roads)ctx.stroke(road);
    }
    if(s>.12)for(const m of maps)for(let i=12;i<m.road.length;i+=200){
      const [a,,b]=m.road[i];label(a,b,'Dhaba','#ffba59');
    }
    if(s>.018)for(const m of maps)for(const f of spans(m)){
      const [a,,b]=m.road[f.start];
      if(Math.abs(u(a)-w/2)>w/2+1000*s||Math.abs(v(b)-h/2)>h/2+1000*s)continue;
      ctx.strokeStyle=f.kind==='tunnel'?'#c294ff':'#7ac9ff';
      ctx.lineWidth=Math.max(5,s*7.4)/s;
      ctx.beginPath();
      for(let i=f.start;i<=f.end;i++)ctx.lineTo(m.road[i][0],m.road[i][2]);
      ctx.stroke();
    }
    ctx.restore();
    controls.hidden=!goal;
    if(goal&&net.mode){
      const driver=list.find(v=>v.id===net.mode!.driver);
      const tx=u(goal[0]),tz=v(goal[2]);
      ctx.strokeStyle='#ff6d49';ctx.lineWidth=4;ctx.beginPath();ctx.arc(tx,tz,15,0,Math.PI*2);ctx.stroke();
      ctx.fillStyle='#ffba68';ctx.font='bold 16px system-ui';ctx.fillText('Gate '+(net.mode.count+1),tx-23,tz-23);
      if(driver){
        ctx.save();ctx.translate(u(driver.x),v(driver.z));ctx.rotate(-(driver.yaw??0));
        ctx.fillStyle='#56ffe0';ctx.beginPath();ctx.moveTo(0,29);ctx.lineTo(-9,10);ctx.lineTo(9,10);ctx.fill();ctx.restore();
      }
      countdown.textContent=Math.ceil((net.mode.end??0)-net.time)+'s / '+(driver?Math.round(Math.hypot(driver.x-goal[0],driver.z-goal[2]))+' m':'Waiting');
    }
    ctx.font='600 13px system-ui';ctx.lineWidth=4;ctx.strokeStyle='#0d1015';
    const labels:number[][]=[];
    function label(a:number,b:number,text:string,color:string,driver=false){
      const px=u(a),py=v(b);
      if(px<0||px>w||py<0||py>h)return;
      let yy=py-11;
      const left=Math.min(px+9,w-ctx.measureText(text).width-10);
      while(labels.some(([i,j])=>Math.abs(left-i)<120&&Math.abs(yy-j)<19)){
        if(!driver)return; yy+=21;
      }
      labels.push([left,yy]);ctx.fillStyle=color;
      ctx.beginPath();ctx.arc(px,py,driver?7:3,0,Math.PI*2);ctx.stroke();ctx.fill();
      ctx.strokeText(text,left,yy);ctx.fillText(text,left,yy);
    }
    for(const p of list)label(p.x,p.z,p.name,p.id?'#63eee1':'#ffbe56',true);
    if(s>.12)for(const m of maps)for(let i=12;i<m.road.length;i+=200){
      const [a,,b]=m.road[i];label(a,b,'Dhaba','#ffba59');
    }
    if(s>.018)for(const m of maps)for(const f of spans(m)){
      if(!f.name&&f.kind!=='tunnel'&&s<.55)continue;
      const [a,,b]=m.road[Math.floor((f.start+f.end)/2)];
      label(a,b,title(f),f.kind==='tunnel'?'#d6b3ff':'#9cdcff');
    }
    for(const m of maps)for(const l of m.landmarks){
      const [a,,b]=m.road[l.roadIndex];label(a,b,l.name,'#e1edef');
    }
  }
  return {draw,mode,get open(){return panel.open;}};
}
