import {build} from 'vite';
import {readFileSync,writeFileSync,mkdirSync,copyFileSync,existsSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';

await build({build:{copyPublicDir:false}});
const root='public/data/network/',dest='dist/data/network/';
mkdirSync(dest,{recursive:true});
const manifest=JSON.parse(readFileSync(root+'manifest.json','utf8'));
const groups=new Map();
for(const m of manifest){
  copyFileSync(root+m.name+'.bin',dest+m.name+'.bin');
  for(const [x,z] of m.chunks){
    const key=Math.floor(x/5)+'_'+Math.floor(z/5);
    if(!groups.has(key)) groups.set(key,[]);
    groups.get(key).push([x,z]);
  }
}
for(const [id,tiles] of groups) {
  const data=Buffer.concat(tiles.map(([x,z])=>{
    const raw=readFileSync(root+'c_'+x+'_'+z+'.bin');
    if(raw.length!==65*65*4) throw Error('Bad tile '+x+','+z);
    const header=Buffer.alloc(4);
    header.writeInt16LE(x,0);header.writeInt16LE(z,2);
    return Buffer.concat([header,raw]);
  }));
  const packed=gzipSync(data,{level:5});
  if(!gunzipSync(packed).equals(data)) throw Error('Invalid terrain pack '+id);
  writeFileSync(dest+'p_'+id+'.bin',packed);
}
for(const name of ['manifest.json','water-grid.bin'])copyFileSync(root+name,dest+name);
mkdirSync('dist/models',{recursive:true});
for(const name of ['pickup','coupe','offroad','adventure','naked','cruiser','tree','rock']) {
  const path='models/'+name+'.glb';
  if(existsSync('public/'+path)) copyFileSync('public/'+path,'dist/'+path);
}
console.log(groups.size,'terrain packs, verified lossless');

copyFileSync('credits.html','dist/credits.html');
