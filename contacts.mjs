// Half width, half length, mass. Mirrors the 0.8-scale Rapier chassis.
// Floor bike mass for multiplayer impacts to limit kicks from much heavier cars.
const shapes=[[.744,2.128,2100],[.752,1.92,1730],[.756,1.952,2300],
  [.36,.84,850],[.36,.84,850],[.36,.84,850],[.992,3.32,16000],[1,4.2,11500]];

function footprint(p){
  const a=p.state,[w,l,m]=p.shape??shapes[a[0]];
  const yaw=Math.atan2(2*(a[4]*a[6]+a[7]*a[5]),1-2*(a[4]**2+a[5]**2));
  const x=Math.sin(yaw),z=Math.cos(yaw);
  return {w,l,m,axes:[[x,z],[z,-x]],vx:a[13]??x*a[8],vz:a[14]??z*a[8],spin:a[15]??0,invI:3/(m*(w*w+l*l))};
}
function radius(body,x,z){
  const [a,b]=body.axes;
  return body.l*Math.abs(x*a[0]+z*a[1])+body.w*Math.abs(x*b[0]+z*b[1]);
}

// Swept separating-axis test. Check the whole interval so fast bikes can't
// jump through a car between two 20 Hz position packets.
export function contact(a,b){
  const p=a.state,q=b.state;
  if(!p||!q||Math.abs(p[2]-q[2])>1.45)return;
  const x=p[1]-q[1],z=p[3]-q[3];
  if(x*x+z*z>30*30)return;
  const u=footprint(a),v=footprint(b);
  const lastA=a.previous??p,lastB=b.previous??q;
  const ox=lastA[1]-lastB[1],oz=lastA[3]-lastB[3];
  let entry=-Infinity,exit=Infinity,nx=0,nz=0;
  let least=Infinity,sx=0,sz=0;
  for(const [dx,dz] of [...u.axes,...v.axes]){
    const limit=radius(u,dx,dz)+radius(v,dx,dz);
    const start=ox*dx+oz*dz,end=x*dx+z*dz,d=end-start;
    const depth=limit-Math.abs(end);
    if(depth<least){least=depth;sx=dx*Math.sign(end||1);sz=dz*Math.sign(end||1);}
    if(Math.abs(d)<1e-7){if(depth<0)return;continue;}
    const t1=(-limit-start)/d,t2=(limit-start)/d;
    if(Math.min(t1,t2)>entry){
      entry=Math.min(t1,t2);nx=-Math.sign(d)*dx;nz=-Math.sign(d)*dz;
    }
    exit=Math.min(exit,Math.max(t1,t2));
    if(entry>exit||exit<0||entry>1)return;
  }
  if(entry<0){
    if(least<=0)return;
    nx=sx;nz=sz;
  }
  // Midpoint of the overlapping contact patch, in the plane of impact.
  // r cross J along the vertical axis turns an off-centre hit into yaw.
  const tx=nz,tz=-nx;
  const t=Math.max(0,entry);
  const tangent=(ox+t*(x-ox))*tx+(oz+t*(z-oz))*tz;
  const ru=radius(u,tx,tz),rv=radius(v,tx,tz);
  const patch=(Math.max(tangent-ru,-rv)+Math.min(tangent+ru,rv))/2;
  const armA=tangent-patch,armB=-patch;
  const frontA=-radius(u,nx,nz),frontB=radius(v,nx,nz);
  const dx=u.vx-v.vx,dz=u.vz-v.vz;
  const inv=1/u.m+1/v.m;
  const closing=Math.max(0,-dx*nx-dz*nz-u.spin*armA+v.spin*armB);
  const normal=Math.min(70*Math.min(u.m,v.m),closing*1.1/(inv+armA**2*u.invI+armB**2*v.invI));
  const slip=dx*tx+dz*tz+u.spin*frontA-v.spin*frontB;
  const friction=Math.max(-.32*normal,Math.min(.32*normal,
    -slip/(inv+frontA**2*u.invI+frontB**2*v.invI)));
  const gap=Math.max(0,-frontA+frontB-x*nx-z*nz+.015);
  // An arcade launch requires a fast vehicle AND substantial normal closure.
  // A fast parallel pass or a slow bumper tap has no vertical impulse.
  const fast=Math.max(Math.hypot(u.vx,u.vz),Math.hypot(v.vx,v.vz));
  const energy=Math.max(0,Math.min(fast-21,closing-13));
  const response=(body,sign,arm,front)=>{
    const opponent=body===u?v:u;
    const heavy=body.m>=10000, ram=opponent.m>=10000&&!heavy;
    if(heavy&&opponent.m<10000)return [0,0,0,0,0,0];
    const crush=ram?Math.min(1,Math.max(0,(closing-5)/21)):0;
    const lift=heavy?0:ram&&closing>9?Math.min(12.5,2+closing*.39):energy>0?Math.min(12.5,(2+energy*.4)*Math.min(1,normal/body.m/10)):0;
    const move=sign*Math.min(3,gap/(inv*body.m));
    const spin=sign*(normal*arm+friction*front)*body.invI;
    return [sign*(normal*nx+friction*tx)/body.m,sign*(normal*nz+friction*tz)/body.m,
      nx*move,nz*move,Math.max(-2.6,Math.min(2.6,spin)),lift,crush];
  };
  return [response(u,1,armA,frontA),response(v,-1,armB,frontB)];
}

export function resolveRoom(room,now){
  const list=[...room].filter(p=>p.state && now-p.received<250);
  for(let i=0;i<list.length;i++){
    const a=list[i];
    for(let j=i+1;j<list.length;j++){
      const b=list[j];
      const prior=a.cooldown.get(b);
      if(prior && (prior.until>now || (prior.a===a.state && prior.b===b.state)))continue;
      const hits=contact(a,b);
      if(!hits)continue;
      a.cooldown.set(b,{until:now+155,a:a.state,b:b.state});
      for(const [k,p] of [a,b].entries()){
        if((k===0?prior?.a:prior?.b)===p.state)continue;
        if(p.ws.readyState===1)p.ws.send(JSON.stringify({hit:hits[k],other:k===0?b.id:a.id,clock:now,style:p.state[0],at:p.state.slice(1,4)}));
      }
    }
  }
  for(const p of list)p.previous=p.state;
}
