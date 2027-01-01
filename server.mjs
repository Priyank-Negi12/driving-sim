import http from 'node:http';
import {fileURLToPath} from 'node:url';
import sirv from 'sirv';
import {attachRooms} from './rooms.mjs';
const files=sirv(fileURLToPath(new URL('./dist/',import.meta.url)),{etag:true,single:false});
const server=http.createServer((req,res)=>{
  if(req.url==='/health'){res.end('ok');return;}
  files(req,res);
});
attachRooms(server);
server.listen(Number(process.env.PORT||5184),process.env.HOST||'0.0.0.0',()=>{
  console.log('India Drive on port',server.address().port);
});
