// Local figures face +Z. All joint phases use shared encounter time.
type Draw=(x:number,y:number,z:number,w:number,h:number,l:number,c:number,roll?:number,pitch?:number)=>void;
const gold=0xffbf34,ivory=0xffefd1,red=0xc7183a,ink=0x211823;
const cloth=[0xf43c74,0xff9122,0x00998a,0x992eaf,0x245fc0,0xd32832];
export function performers(box:Draw,round:Draw){
  function guest(t:number,n:number,role='dance',seat=0){
    const officer=role==='worker',band=role==='drum',groom=role==='groom';
    const beat=t*Math.PI*4+n*1.4,sway=Math.sin(beat*.5);
    const skin=[0xb96c42,0x88482d,0xe09c66][n%3];
    const dress=groom?ivory:officer?0xff7315:band?red:cloth[n%6];
    const bounce=role==='dance'?.12:.025;
    const y=seat+bounce*(1+Math.sin(beat))*.5;
    const x=.07*sway;
    box(x,1+y,0,.39,.62,.27,dress,-sway*.1);
    box(x,1.08+y,.01,.4,.065,.285,officer?ivory:gold);
    if(!officer&&!band)box(x,.84+y,0,.46,.35,.33,dress);
    round(x,1.48+y,0,.315,.36,.305,skin);
    round(x,1.6+y,-.02,.34,.19,.32,ink);
    if(n%2||officer||groom||band){
      round(x,1.66+y,0,.4,.25,.37,officer?gold:band?ivory:red);
      box(x,1.68+y,.17,.3,.04,.04,gold,.2);
    }else{
      round(x,1.42+y,-.14,.37,.45,.28,dress);
      box(x-.09,1.18+y,.15,.09,.49,.05,gold,.33);
    }
    if(groom){
      round(x,1.87+y,.1,.08,.32,.09,ivory,-.26);
      for(const d of [-1,1])round(x+d*.085,1.16+y,.16,.09,.49,.11,red,-d*.3);
    }
    if(band){
      round(x,.94+y,.34,.7,.42,.42,0x963715);
      for(const d of [-1,1])round(x+.32*d,.94+y,.34,.06,.39,.39,ivory);
    }
    for(const d of [-1,1]){
      const step=d*.14*Math.sin(beat*.5);
      const leg=groom?.35:.11;
      box(d*leg,seat+.4,step,.14,.68,.16,officer?0x223959:ivory,0,step*1.4);
      box(d*leg,seat+.085+Math.max(0,step*.58),step*1.5+.04,.15,.12,.25,ink);
      const angle=band||groom?-.95:officer?(d>0?.45+.55*sway:-1.15):.35+.8*Math.sin(beat*.5+d);
      const elbow=x+d*(.18+.29*Math.cos(angle)),ey=1.22+y+.29*Math.sin(angle);
      box((x+d*.18+elbow)/2,(1.22+y+ey)/2,0,.31,.13,.14,dress,d*angle);
      const a=band?1.32+step*3:groom?1.85:officer?.45:step*2;
      box(elbow,ey+.16*Math.cos(a),.16*Math.sin(a),.105,.34,.11,skin,0,a);
      const hand=ey+.32*Math.cos(a),z=.32*Math.sin(a);
      round(elbow,hand,z,.14,.14,.14,skin);
      if(band)box(elbow,hand+.07,z+.08,.035,.31,.035,gold,0,-.7);
      if(officer&&d>0)box(elbow,hand+.16,z,.31,.28,.035,red,.2);
    }
  }
  function animal(t:number,type:'horse'|'yak'|'goat',n=0){
    const horse=type==='horse',goat=type==='goat',stride=t*5+n;
    const c=horse?0xfff7e8:goat?(n%2?0xd6a071:ivory):0x49312b;
    const y=1.05+.035*Math.cos(stride*2);
    round(0,y,0,.72,.78,1.86,c);
    round(0,y+.27,.62,.55,horse?1.24:.65,.58,c,0,.48);
    round(0,y+(horse?.72:.27),1,.43,.54,.78,c,0,.39);
    round(0,y+(horse?.56:.12),1.32,.4,.31,.34,horse?0xa28273:ink);
    box(0,y-.19,-.93,.13,.88,.14,horse?0xd0b89b:ink,.24*Math.sin(stride),.26);
    for(const d of [-1,1]){
      round(d*.19,y+(horse?.8:.33),1.13,.07,.085,.09,ink);
      round(d*.15,y+(horse?1:.56),.88,.11,.29,.12,c,-d*.3);
      if(!horse){
        box(d*.34,y+.4,1,.42,.095,.11,ivory,d*.3);
        box(d*.56,y+.56,1,.085,.32,.09,ivory,-d*.3);
        if(!goat)for(let j=0;j<9;j++)box(d*.27,y-.23,j*.16-.65,.16,.68+.1*Math.sin(j),.17,c);
      }
      for(const e of [-1,1]){
        const swing=.25*d*e*Math.sin(stride),lift=Math.max(0,.17*d*e*Math.cos(stride));
        box(d*.21,.56+lift,e*.59+swing*.5,.155,.97,.19,c,0,-swing);
        box(d*.21,.1+lift,e*.59+swing,.185,.17,.23,ink);
      }
      if(horse){
        box(d*.35,y,.01,.08,.66,.94,red);
        box(d*.36,y-.27,.01,.09,.08,.98,gold);
        for(let j=0;j<6;j++)round(d*.39,y-.35,j*.16-.4,.1,.14,.1,j%2?red:gold);
        box(d*.22,y+.73,1,.035,.07,.66,red,0,.32);
      }
    }
    if(horse){
      round(0,y+1.12,.95,.16,.47,.17,red);
      guest(t,1,'groom',y+.57);
    }
  }
  return {guest,animal};
}
