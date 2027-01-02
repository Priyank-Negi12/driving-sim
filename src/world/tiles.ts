// Production groups nearby survey tiles to keep the file count and request
// overhead small. Each tile is copied before its shoreline is shaped.
const packs=new Map<string,Promise<Map<number,Float32Array>>>();
async function fetchPack(id:string) {
  const response=await fetch('/data/network/p_'+id+'.bin');
  if(!response.ok || !response.body)throw Error('Missing terrain pack '+id);
  const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
  const bytes=await new Response(stream).arrayBuffer();
  const view=new DataView(bytes),out=new Map<number,Float32Array>();
  for(let k=0;k<bytes.byteLength;k+=4+4225*4) {
    const i=view.getInt16(k,true),j=view.getInt16(k+2,true);
    out.set(i*10000+j,new Float32Array(bytes,k+4,4225));
  }
  return out;
}
export async function packedTile(i:number,j:number) {
  const id=Math.floor(i/5)+'_'+Math.floor(j/5);
  if(!packs.has(id)){
    if(packs.size>=48) packs.delete(packs.keys().next().value!);
    packs.set(id,fetchPack(id).catch(e=>{packs.delete(id);throw e;}));
  }
  const data=(await packs.get(id)!).get(i*10000+j);
  if(!data) throw Error('Missing terrain tile '+i+','+j);
  return data.slice();
}
