export const tiers=['Common','Rare','Epic','Legendary'];
export const odds=[55,27,14,4];
export const menu=[
  ['Turbo chai',1,'\u2615','+55% power',1.55,1],
  ['Butter naan',0,'\ud83e\uded3','48% less grip',1,.52],
  ['Mountain grip',1,'\u26f0\ufe0f','+60% grip',1,1.6],
  ['Heavy lunch',0,'\ud83c\udf5b','45% less power',.55,1],
  ['Double espresso',2,'\u26a1','+90% power / 24% less grip',1.9,.76],
  ['Sweet lassi',0,'\ud83e\udd5b','+20% grip',1,1.2],
  ['Ginger tea',0,'\ud83c\udf75','+20% power',1.2,1],
  ['Aloo paratha',0,'\ud83e\udd54','+10% power and grip',1.1,1.1],
  ['Drift dosa',1,'\ud83e\udd5e','+65% power / 35% less grip',1.65,.65],
  ['Rally rajma',1,'\ud83e\uded8','+35% power and grip',1.35,1.35],
  ['Storm samosa',2,'\ud83c\udf2a\ufe0f','No crosswind or weather slip / +65% power',1.65,1,'storm'],
  ['Jalebi rush',2,'\ud83c\udf00','Triple power pulses every 4s',1.25,1.25,'rush'],
  ['Rocket roti',3,'\ud83d\ude80','Full throttle fires rocket bursts',2.6,1.45,'rocket'],
  ['Moon momo',3,'\ud83c\udf19','Auto jumps and floaty landings',1.8,1.25,'moon'],
  ['Chaos curry',3,'\ud83c\udf36\ufe0f','Cycles rockets, jumps and ice drifts',2,1,'chaos']
];
const groups=tiers.map((_,tier)=>menu.flatMap((dish,i)=>dish[1]===tier?[i]:[]));
export function draw(random=Math.random){
  let roll=random()*100;
  for(const [tier,chance] of odds.entries()){
    if(roll<chance){
      const pool=groups[tier];
      return pool[Math.floor(random()*pool.length)];
    }
    roll-=chance;
  }
  throw new RangeError('Invalid roulette draw');
}
