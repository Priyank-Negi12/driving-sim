import {parking} from '../../explore.mjs';
import {VEHICLES,type VehicleSpec} from './specs';

// The same parking paint is used by the restored car, its cockpit and remote drivers.
const variants=new Map<number,VehicleSpec>();
for(const slot of parking){
  const base=VEHICLES[slot.vehicle];
  const garage=slot.kind===4;
  const power=garage?1.35:1.45;
  variants.set(slot.vehicle,{
    ...base,tuned:true,color:slot.color,name:base.name+(garage?' · Tuned':' · Restored'),
    engineForce:base.engineForce*power,maxSpeed:base.maxSpeed*Math.sqrt(power),
    grip:base.grip*(garage?1.15:1)
  });
}

export function vehicleSpec(index:number,tuned:boolean){
  return (tuned&&variants.get(index))||VEHICLES[index];
}

export function garage(storage:Pick<Storage,'getItem'|'setItem'>){
  const unlocked=new Set<number>();
  const key=(index:number)=>'drive.unlock.'+VEHICLES[index].style;
  for(const index of variants.keys()){
    if(storage.getItem(key(index))==='1')unlocked.add(index);
  }
  return {
    select(index:number){return vehicleSpec(index,unlocked.has(index))},
    unlock(index:number){
      if(!variants.has(index))return;
      unlocked.add(index);
      try{storage.setItem(key(index),'1')}catch{ /* Keep the unlock for this session if storage is full. */ }
    }
  };
}
