type Signal={from:number,description?:RTCSessionDescriptionInit,ice?:RTCIceCandidateInit};
export type VoiceMessage={members?:[number,string][],signal?:Signal};
export function voiceChat(ui:HTMLElement,send:(msg:object)=>void){
  const box=document.createElement('fieldset');
  box.innerHTML=`<legend>Room voice</legend><button id="listen">Join audio</button>
    <button id="mic">Mic off</button><button id="ptt" hidden>Hold T to talk</button>
    <output></output><div id="voicePeers"></div>`;
  ui.querySelector('article')!.append(box);
  const button=(id:string)=>box.querySelector<HTMLButtonElement>('#'+id)!;
  const listen=button('listen'),mic=button('mic'),ptt=button('ptt'),note=box.querySelector('output')!;
  const badge=document.createElement('button');
  badge.id='talkBadge';badge.hidden=true;document.body.append(badge);
  let joined=false,track:MediaStreamTrack|undefined,owner=0,request=0,pending=false;
  const peers=new Map<number,{pc:RTCPeerConnection,audio:HTMLAudioElement,row:HTMLButtonElement,queue:RTCIceCandidateInit[]}>();
  function update(){
    mic.textContent=pending?'Cancel':track?'Mic on':'Mic off';
    mic.disabled=!owner;
    listen.textContent=joined?'Leave audio':'Join audio';
    ptt.hidden=!track;
    badge.hidden=!track;
    badge.textContent=track?.enabled?'Mic live - mute':'Muted - hold T';
    badge.classList.toggle('live',!!track?.enabled);
    mic.setAttribute('aria-pressed',String(!!track));
  }
  function remove(id:number){
    const p=peers.get(id);if(!p)return;
    peers.delete(id);p.pc.close();p.audio.pause();p.audio.srcObject=null;p.row.remove();
  }
  function routeTrack(pc:RTCPeerConnection){
    const line=pc.getTransceivers().find(t=>t.receiver.track.kind==='audio');
    if(line)void line.sender.replaceTrack(track??null).catch(()=>note.textContent='Mic connection failed. Rejoin audio.');
  }
  function enable(on:boolean){
    if(track)track.enabled=on;
    update();
  }
  function stop(){
    held=false;request++;pending=false;track?.stop();track=undefined;
    peers.forEach(p=>routeTrack(p.pc));update();
  }
  function leave(){
    joined=false;peers.forEach((_,id)=>remove(id));stop();note.textContent='';
  }
  function join(){
    if(!window.RTCPeerConnection){note.textContent='Voice unavailable in this browser.';return}
    if(!joined){joined=true;send({join:true})}
    note.textContent='Waiting for friends to join audio.';update();
  }
  listen.onclick=()=>{
    if(joined){send({join:false});leave()}else join();
  };
  mic.onclick=async()=>{
    if(track||pending){stop();note.textContent='Mic off. Listening only.';return}
    if(!navigator.mediaDevices?.getUserMedia){note.textContent='Use HTTPS and a browser with microphone support.';return}
    if(!joined)join();if(!joined)return;
    const token=++request;pending=true;update();
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
      if(token!==request||!joined){stream.getTracks().forEach(t=>t.stop());return}
      track=stream.getAudioTracks()[0];track.onended=()=>{if(token===request)stop()};
      pending=false;peers.forEach(p=>routeTrack(p.pc));
      note.textContent='Live mic. Tap the badge to mute or switch to hold T.';
    }catch{
      if(token===request){pending=false;note.textContent='Check microphone permission and your input device.'}
    }
    update();
  };
  let held=false;
  badge.onclick=()=>{held=false;enable(!track?.enabled)};
  ptt.onclick=()=>{enable(false);note.textContent='Hold T to speak. Tap Muted to use an open mic.'};
  window.addEventListener('keydown',e=>{
    if(!track||track.enabled||e.repeat||e.code!=='KeyT'||e.ctrlKey||e.altKey||e.metaKey||e.target instanceof HTMLInputElement)return;
    held=true;enable(true);
  });
  function release(){if(held){held=false;enable(false)}}
  window.addEventListener('keyup',e=>{if(e.code==='KeyT')release()});
  window.addEventListener('blur',release);
  window.addEventListener('pagehide',()=>{if(joined)send({join:false});leave()});
  function add(id:number,name:string){
    const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});
    const audio=new Audio(),row=document.createElement('button');
    box.querySelector('#voicePeers')!.append(row);
    peers.set(id,{pc,audio,row,queue:[]});
    function label(){row.textContent=name+' - '+(audio.muted?'Unmute':pc.connectionState==='connected'?'Mute':pc.connectionState)}
    label();pc.onconnectionstatechange=()=>{
      label();
      if(pc.connectionState==='failed')note.textContent='Voice connection failed. Try rejoining audio.';
    };
    row.onclick=()=>{audio.muted=!audio.muted;label();if(!audio.muted)void audio.play().catch(()=>{})};
    pc.ontrack=e=>{
      audio.srcObject=new MediaStream([e.track]);
      const play=()=>void audio.play().catch(()=>{
        note.textContent='Tap here to hear audio.';
        note.onclick=()=>{peers.forEach(p=>{if(p.audio.srcObject)void p.audio.play().catch(()=>{})});note.textContent='Room audio enabled.'};
      });
      e.track.onunmute=play;play();
    };
    pc.onicecandidate=e=>{if(e.candidate&&peers.get(id)?.pc===pc)send({to:id,ice:e.candidate.toJSON()})};
    if(owner<id){
      pc.addTransceiver('audio',{direction:'sendrecv'});routeTrack(pc);
      void pc.setLocalDescription().then(()=>{
        if(peers.get(id)?.pc===pc)send({to:id,description:pc.localDescription});
      }).catch(()=>{if(joined)note.textContent='Could not start voice.'});
    }
  }
  async function signal(s:Signal){
    const p=peers.get(s.from);if(!p)return;
    const {pc,queue}=p;
    if(s.ice){if(pc.remoteDescription)await pc.addIceCandidate(s.ice);else queue.push(s.ice);return}
    if(!s.description)return;
    await pc.setRemoteDescription(s.description);
    if(s.description.type==='offer'){
      const line=pc.getTransceivers().find(t=>t.receiver.track.kind==='audio');
      if(!line)return;
      line.direction='sendrecv';routeTrack(pc);
      await pc.setLocalDescription();
      if(peers.get(s.from)===p)send({to:s.from,description:pc.localDescription});
    }
    for(const ice of queue.splice(0))await pc.addIceCandidate(ice);
  }
  update();
  return {
    room(id:number){owner=id;held=false;leave()},
    receive(msg:VoiceMessage){
      if(!joined)return;
      if(msg.members){
        const members=msg.members;
        peers.forEach((_,id)=>{if(!members.some(([other])=>other===id))remove(id)});
        for(const [id,name] of members)if(id!==owner&&!peers.has(id))add(id,name);
        note.textContent=peers.size?'Tap a connected driver to mute them.':'Waiting for friends to join audio.';
      }
      if(msg.signal)void signal(msg.signal).catch(()=>{if(joined)note.textContent='Voice negotiation failed. Try rejoining audio.'});
    }
  };
}
