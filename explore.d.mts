import type {Manifest} from './src/world/chunkFormat';
export type Request={route:string,kind:number,i:number,sign:number};
export type Activity=Request&{members:number[],start:number,end:number,x:number,y:number,z:number,result:string,last:number,yaw?:number};
export function candidates(m:Manifest,seed:number,kind:number):Generator<{i:number,sign:number,distance:number,yaw:number,x:number,y:number,z:number}>;
export function destination(m:Manifest,i:number):{index:number,name:string};
export function startDiscovery(events:Activity[],m:Manifest,seed:number,request:Request,id:number,pos:number[],speed:number,now:number):void;
export function advanceDiscoveries(events:Activity[],now:number,position:(id:number)=>number[]|undefined):void;
