import {attachRooms} from './rooms.mjs';
export default {
  plugins:[{name:'driving-rooms',
    configureServer({httpServer}) {if(httpServer)attachRooms(httpServer);},
    configurePreviewServer({httpServer}) {if(httpServer)attachRooms(httpServer);}
  }]
};
