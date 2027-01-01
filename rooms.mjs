import {resolveRoom} from './contacts.mjs';
import {WebSocketServer,WebSocket} from 'ws';

export function attachRooms(server) {
  const sockets=new WebSocketServer({noServer:true,maxPayload:512,perMessageDeflate:false});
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
        if(Array.isArray(a?.recoil)){
          const [key,time,...v]=a.recoil;
          const clock=performance.now()/1000;
          if(!player.state||now-player.at>350||now-(player.lastBump??0)<45||
            typeof key!=='string'||!/^\d{1,2}:-?1:-?\d{1,12}$/.test(key)||
            !Number.isFinite(time)||Math.abs(time-clock)>.65||(v.length!==5&&v.length!==6)||
            !v.every(Number.isFinite)||v.some((x,i)=>Math.abs(x)>(i<2?75:i===5?13:5)))return;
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
        if(!Array.isArray(a)||![13,16].includes(a.length)||!a.slice(13).every(x=>Number.isFinite(x)&&Math.abs(x)<160)||!a.slice(0,11).every(Number.isFinite))return;
        if(!Number.isInteger(a[0])||a[0]<0||a[0]>5||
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
        room.delete(player);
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
      const drivers=[];
      for(const p of room) if(p.state && performance.now()-p.received<1600)drivers.push([p.id,p.name,p.state]);
      const frame=JSON.stringify({drivers});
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
