import {advanceDiscoveries,startDiscovery,rollUfo,strike} from './explore.mjs';
import {draw} from './rewards.mjs';
import {existsSync,readFileSync} from 'node:fs';
const packed=new URL('./dist/data/network/manifest.json',import.meta.url);
const routes=JSON.parse(readFileSync(existsSync(packed)?packed:new URL('./public/data/network/manifest.json',import.meta.url),'utf8'));
const roads=new Map(routes.map(m=>[m.name,m.road]));
function distance(a,b){return Math.hypot(a[1]-b[1],a[2]-b[2],a[3]-b[3])}
function activity(room,now){
  const active=[...room].filter(p=>p.state&&now-p.received<1600);
  const sec=now/1000;
  room.seed ??= Math.floor(Math.random()*2147483647);
  room.activity ??= Math.random()**3;
  if(!room.weather||sec>=room.weather[1]+36){
    // Exponential waits have no deadline even in a busy room.
    const wait=-Math.log1p(-Math.random())/(.00008+.018*room.activity);
    room.weather=[Math.floor(Math.random()*5),sec+6+wait];
    if(Math.random()<.35)room.activity=Math.random()**3;
  }
  const players=[];
  const allStuck=active.length>0&&active.every(p=>p.stuck);
  for(const p of active){
    if(p.tug){
      const helper=active.find(q=>q.id===p.tug[0]);
      if(!helper||helper.stuck||Math.abs(helper.state[8])>3||distance(helper.state,p.state)>135)p.tug=null;
      else if(sec>=p.tug[1]+5){
        p.stuck=false;p.tug=null;p.saved=sec;
      }
    }
    if(p.stuck&&!p.tug&&allStuck){
      p.stuck=false;p.saved=sec;
    }
    if(p.stuck||p.tug||p.buff?.[1]>sec-15||p.saved>sec-4)
      players.push([p.id,!!p.stuck,p.tug??null,p.buff??null,p.saved??0]);
  }
  room.discoveries??=[];
  advanceDiscoveries(room.discoveries,sec,id=>active.find(p=>p.id===id)?.state.slice(1,4));
  const eligible=active.filter(p=>!p.stuck&&!p.tug&&!active.some(q=>q.tug?.[0]===p.id)&&
    !(room.guide?.nav&&(room.guide.driver===p||room.guide.nav===p))&&now-p.received<500);
  rollUfo(room.discoveries,sec,sec-(room.lastRoll??sec),eligible.map(p=>({id:p.id,route:p.state[11],pos:p.state.slice(1,4)})));
  room.lastRoll=sec;
  return {discoveries:room.discoveries,seed:room.seed,weather:room.weather,players};
}
function act(room,p,a){
  const t=performance.now()/1000,s=p.state;
  if(!s||t-p.received/1000>.6||t-(p.actionAt??-1)<.08)return;
  p.actionAt=t;
  if(a.action==='clear'){p.stuck=false;p.tug=null;return}
  if(a.action==='sos'&&!p.tug&&t-(p.saved??-10)>2){p.stuck=true;return}
  if(p.stuck||[...room].some(q=>q.tug?.[0]===p.id))return;
  if(a.action==='strike'){
    strike(room.discoveries??[],p.id,t,s.slice(1,4));
    return;
  }
  if(a.action==='discover'&&a.site&&room.seed!==undefined){
    if(room.guide?.nav&&(room.guide.driver===p||room.guide.nav===p))return;
    const map=routes.find(m=>m.name===a.site.route);
    startDiscovery(room.discoveries??=[],map,room.seed,a.site,p.id,s.slice(1,4),s[8],t);
    return;
  }
  if(a.action==='tow'&&Math.abs(s[8])<2){
    const q=[...room].find(q=>q.id===a.target&&q.stuck&&!q.tug&&t-q.received/1000<1.6);
    if(q&&distance(q.state,s)<=120)q.tug=[p.id,t,...q.state.slice(1,4)];
  }
  if(a.action==='spin'&&Math.abs(s[8])<1.5&&!(p.buff?.[1]+15>t)){
    const road=roads.get(s[11]),i=12+Math.round((s[12]-12)/200)*200;
    const point=road?.[i];
    if(point&&Math.hypot(s[1]-point[0],s[2]-point[1],s[3]-point[2])<17)
      p.buff=[draw(),t+2.8+25];
  }
}
import {resolveRoom} from './contacts.mjs';
import {WebSocketServer,WebSocket} from 'ws';

// One cooperating pair per room. Other drivers remain in free roam.
const cues=['Left','Right','Straight','Turn around','Slow down','Stop'];
function raceUpdate(room,result=''){
  const g=room.guide;
  for(const p of room){
    if(p.ws.readyState!==1)continue;
    const role=g?.driver===p?'driver':g?.nav===p?'navigator':'';
    const mode=g?{role,driver:g.driver.id,name:g.driver.name,nav:g.nav?.id,
      count:g.count,end:g.end,result:role?result:'',
      target:role==='navigator'&&!result?g.points[g.count]:undefined}:null;
    p.ws.send(JSON.stringify({mode}));
  }
  if(result)room.guide=null;
}
function guideCommand(room,p,cmd){
  const g=room.guide;
  if(cmd==='drive'&&!g&&p.state){
    room.guide={driver:p,count:0};raceUpdate(room);
  }else if(cmd==='navigate'&&g&&!g.nav&&p!==g.driver){
    const a=g.driver.state,road=roads.get(a[11]),i=a[12];
    if(!road?.[i])return;
    const step=Math.min(125,Math.floor(Math.max(i,road.length-1-i)/4));
    const dir=i<step*3?1:i+step*3>=road.length?-1:Math.random()<.5?-1:1;
    g.points=[1,2,3].map((n)=>road[i+dir*(step*n-Math.floor(Math.random()*step*.28))]);
    g.end=performance.now()/1000+180;g.nav=p;raceUpdate(room);
  }else if(g&&(g.driver===p||g.nav===p)&&cmd==='quit')raceUpdate(room,'Round ended');
  else if(g?.nav===p&&cues.includes(cmd)&&performance.now()-(g.lastCue??-1000)>300){
    g.lastCue=performance.now();
    if(g.driver.ws.readyState===1)g.driver.ws.send(JSON.stringify({cue:cmd}));
  }
}
function guideTick(room){
  const g=room.guide;
  if(!g?.nav)return;
  const now=performance.now()/1000;
  if(now>=g.end){raceUpdate(room,'Time up');return}
  const a=g.driver.state,[x,y,z]=g.points[g.count];
  if(Math.hypot(a[1]-x,a[3]-z)<14&&Math.abs(a[2]-y)<5){
    g.count++;
    raceUpdate(room,g.count===3?'Finished in '+Math.ceil(180+now-g.end)+'s':'');
  }
}
function tell(p,data){
  if(p.ws.readyState===1)p.ws.send(JSON.stringify(data));
}
function unseat(p){
  const d=p.driver??p,r=d.rider;
  if(!r)return;
  d.rider=null;r.driver=null;d.cabin=null;
  for(const who of [d,r])tell(who,{seat:null,notice:'Ride ended'});
}
function seatRequest(room,p,cmd,target){
  if(cmd==='exit'){unseat(p);return}
  const other=[...room].find(q=>q.id===target&&q!==p);
  if(!other)return;
  if(cmd==='decline'&&other.requested===p){
    other.requested=null;tell(other,{notice:'Ride declined'});return;
  }
  const available=q=>q.state&&!q.stuck&&!q.tug&&!q.driver&&!q.rider&&
    q!==room.guide?.driver&&q!==room.guide?.nav&&performance.now()-q.received<1600;
  if(!available(p)||!available(other)){tell(p,{notice:'Seat unavailable. Try again in free roam.'});return}
  if(cmd==='ask'){
    if(Date.now()-(p.askedAt??0)<2000)return;
    p.requested=other;p.askedAt=Date.now();
    tell(other,{request:{id:p.id,name:p.name}});
    tell(p,{notice:'Ride requested. Waiting for '+other.name});return;
  }
  if(cmd!=='accept'||other.requested!==p||Date.now()-other.askedAt>30000)return;
  other.requested=p.requested=null;
  other.driver=p;p.rider=other;other.state=other.previous=null;
  tell(p,{seat:{driver:p.id,rider:other.id,name:other.name}});
  tell(other,{seat:{driver:p.id,rider:other.id,name:p.name,pose:p.state}});
}
export function attachRooms(server) {
  const sockets=new WebSocketServer({noServer:true,maxPayload:12288,perMessageDeflate:false});
  const rooms=new Map();
  let serial=0;
  server.on('upgrade',(req,socket,head)=>{
    const url=new URL(req.url,'http://localhost');
    if(url.pathname!=='/drive')return;
    const code=url.searchParams.get('room')||'';
    const name=(url.searchParams.get('name')||'Driver').replace(/[^\p{L}\p{N} _-]/gu,'').trim().slice(0,18)||'Driver';
    if(!/^[A-Z0-9]{6}$/.test(code)||sockets.clients.size>=256){socket.destroy();return;}
    sockets.handleUpgrade(req,socket,head,ws=>{
      ws.on('error',()=>ws.terminate());
      const room=rooms.get(code)??new Set();
      if(room.size>=8){ws.close(4001,'Room full');return;}
      rooms.set(code,room);
      const id=++serial;
      const player={ws,id,name,state:null,alive:true,cooldown:new WeakMap(),previous:null};
      room.add(player);
      ws.send(JSON.stringify({id,clock:performance.now()}));
      for(const e of room.recent??[])if(performance.now()/1000-e.time<48)ws.send(e.event);
      const broadcastDJ=()=> {
        const packet=JSON.stringify({radio:room.radio??null});
        for(const peer of room)if(peer.ws.readyState===1)peer.ws.send(packet);
      };
      if(room.radio)ws.send(JSON.stringify({radio:room.radio}));
      function roster(){
        const listeners=[...room].filter(p=>p.voice);
        const packet=JSON.stringify({voice:{members:listeners.map(p=>[p.id,p.name])}});
        for(const p of listeners)if(p.ws.readyState===1)p.ws.send(packet);
      }
      if(room.guide)raceUpdate(room);
      let tick=0;
      ws.on('pong',()=>{player.alive=true;});
      ws.on('message',(bytes,binary)=>{
        const now=Date.now();
        if(binary)return;

        let a;
        try{a=JSON.parse(bytes.toString());}catch{return;}
        if(Number.isFinite(a?.ping)&&now-(player.pingTime??0)>500){
          player.pingTime=now;
          ws.send(JSON.stringify({ping:a.ping,clock:performance.now()}));
          return;
        }
        if(a?.voice){
          const {join,to,ice,description}=a.voice;
          if(typeof join==='boolean'){
            if(player.voice!==join){player.voice=join;roster()}
            return;
          }
          if(!player.voice)return;
          const peer=[...room].find(p=>p.id===to&&p!==player&&p.voice);
          if(!peer||peer.ws.readyState!==1)return;
          const signal={from:id};
          if(ice&&typeof ice.candidate==='string'&&ice.candidate.length<1500)signal.ice=ice;
          else if(description?.type===(id<to?'offer':'answer')&&typeof description.sdp==='string'
            &&description.sdp.includes('m=audio')&&!/m=(video|application)/.test(description.sdp))signal.description=description;
          else return;
          peer.ws.send(JSON.stringify({voice:{signal}}));return;
        }
        if(bytes.length>512)return;
        if(typeof a?.seat==='string'){
          if(a.seat==='accept'&&[player.id,a.target].includes(room.radio?.id)){
            tell(player,{notice:'End the room DJ broadcast before pairing.'});return;
          }
          seatRequest(room,player,a.seat,a.target);return;
        }
        if((player.driver||player.rider)&&typeof a?.guide==='string')return;
        if(typeof a?.guide==='string'){guideCommand(room,player,a.guide);return}
        if(Number.isInteger(a?.streak)&&a.streak>0&&a.streak<10000){
          if(a.streak>(player.best??0))player.best=a.streak;
          return;
        }
        if(a?.radio){
          if(now-(player.lastRadio??0)<100)return;
          player.lastRadio=now;
          const {op,src,pos,playing}=a.radio;
          if(player.driver||player.rider){
            const d=player.driver;
            if(!d||!a.radio.cabin)return;
            if(op==='claim'&&!d.cabin)d.cabin={id,name,src:'fm0',pos:0,playing:false,at:performance.now()/1000};
            else if(op==='leave')d.cabin=null;
            else if(op==='set'&&d.cabin&&typeof src==='string'&&/^(fm[012]|yt:[a-zA-Z0-9_-]{11})$/.test(src)
              &&typeof playing==='boolean'&&Number.isFinite(pos)&&pos>=0&&pos<86400)
              d.cabin={id,name,src,pos,playing,at:performance.now()/1000};
            else return;
            for(const who of [d,player])tell(who,{cabin:d.cabin});return;
          }
          if(a.radio.cabin)return;
          if(op==='claim'&&!room.radio){
            room.radio={id,name,src:'fm0',pos:0,playing:false,at:performance.now()/1000};
          }else if(room.radio?.id!==id)return;
          else if(op==='leave')room.radio=null;
          else if(op==='set'&&typeof src==='string'&&/^(fm[012]|yt:[a-zA-Z0-9_-]{11})$/.test(src)
            &&typeof playing==='boolean'&&Number.isFinite(pos)&&pos>=0&&pos<86400){
            room.radio={id,name,src,pos,playing,at:performance.now()/1000};
          }else return;
          broadcastDJ();return;
        }
        if(player.driver)return;
        if(typeof a?.action==='string'){act(room,player,a);return;}
        if(Array.isArray(a?.recoil)){
          const [key,time,...v]=a.recoil;
          const clock=performance.now()/1000;
          if(!player.state||now-player.at>350||now-(player.lastBump??0)<45||
            typeof key!=='string'||!/^\d{1,2}:-?1:-?\d{1,12}$/.test(key)||
            !Number.isFinite(time)||Math.abs(time-clock)>.65||(v.length!==5&&v.length!==6&&v.length!==7)||
            !v.every(Number.isFinite)||v.some((x,i)=>Math.abs(x)>(i<2?75:i===5?13:i===6?1:5)))return;
          player.lastBump=now;
          const event=JSON.stringify({recoil:a.recoil});
          room.recent=(room.recent??[]).filter(e=>clock-e.time<48).slice(-31);
          room.recent.push({time,event});
          for(const other of room)if(other!==player&&other.ws.readyState===1)other.ws.send(event);
          return;
        }
        if(now-tick<30)return;
        tick=now;
        // style, position, quaternion, speed, lean, steering, stage and road sample
        if(!Array.isArray(a)||![13,16,17,18].includes(a.length)||
          (a.length===18&&!(a[17]===0||a[17]===1&&a[0]<=2))||
          (a.length>=17&&(a[16]<0||a[16]>1))||!a.slice(13).every(x=>Number.isFinite(x)&&Math.abs(x)<160)||!a.slice(0,11).every(Number.isFinite))return;
        if(!Number.isInteger(a[0])||a[0]<0||a[0]>7||
          a.slice(1,4).some(x=>Math.abs(x)>100000)||
          Math.abs(Math.hypot(...a.slice(4,8))-1)>.02||
          Math.abs(a[8])>150||Math.abs(a[9])>1||Math.abs(a[10])>1||
          typeof a[11]!=='string'||!(/^[a-z_]{3,32}$/).test(a[11])||
          !Number.isInteger(a[12])||a[12]<0||a[12]>50000)return;
        const p=player.state;
        const received=performance.now();
        if(received-player.received>200)player.previous=null;
        player.received=received;
        if(p&&(a[0]!==p[0]||Math.hypot(a[1]-p[1],a[3]-p[3])>Math.min(14,1+(now-(player.at??now))*.16)))player.previous=null;
        player.at=now;
        player.state=a;

      });
      ws.on('close',()=>{
        unseat(player);room.delete(player);
        for(const p of room)if(p.requested===player)p.requested=null;
        guideCommand(room,player,'quit');
        if(player.voice)roster();
        if(room.radio?.id===id){room.radio=null;broadcastDJ()}
        if(!room.size)rooms.delete(code);
      });
    });
  });
  const physics=setInterval(()=>{
    for(const room of rooms.values())if(room.size>1)resolveRoom(room,performance.now());
  },1000/60);
  physics.unref();
  const broadcast=setInterval(()=>{
    for(const room of rooms.values()){
      for(const p of room)if(p.rider&&performance.now()-p.received>2500)unseat(p);
      guideTick(room);
      const drivers=[];
      for(const p of room) if(p.state && performance.now()-p.received<1600)drivers.push([p.id,p.name,p.state]);
      const leader=[...room].reduce((best,p)=>(p.best??0)>(best?.best??0)?p:best,null);
      const frame=JSON.stringify({drivers,occupants:room.size,leader:leader?[leader.name,leader.best]:null,roam:activity(room,performance.now())});
      for(const {ws} of room)if(ws.readyState===WebSocket.OPEN && ws.bufferedAmount<32768)ws.send(frame);
    }
  },66);
  const heartbeat=setInterval(()=>{
    for(const room of rooms.values())for(const p of room){
      if(!p.alive){p.ws.terminate();continue;}
      p.alive=false;p.ws.ping();
    }
  },20000);
  broadcast.unref();heartbeat.unref();
  server.on('close',()=>{clearInterval(physics);clearInterval(broadcast);clearInterval(heartbeat);sockets.close();});
}
