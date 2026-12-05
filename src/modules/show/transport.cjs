'use strict';
// Independently implemented transport using the audited PP7 endpoint contract.
const http = require('node:http');
const https = require('node:https');
const observations = /^(?:\/version|\/v1\/(?:playlists|playlist\/(?:active|[a-z0-9-]+)|presentation\/(?:active|slide_index|[a-z0-9-]+)|status\/slide|macros|props|looks|look\/current|stage\/(?:layout_map|layouts|screens)))$/i;
const commands = /^\/v1\/(?:playlist\/[a-z0-9-]+\/[0-9]+\/trigger|presentation\/active\/[0-9]+\/trigger|trigger\/(?:next|previous)|macro\/[a-z0-9-]+\/trigger|prop\/[a-z0-9-]+\/(?:trigger|clear)|look\/[a-z0-9-]+\/trigger|stage\/screen\/[a-z0-9-]+\/layout\/[a-z0-9-]+)$/i;
const images = /^\/v1\/(?:presentation\/[a-z0-9-]+|playlist\/[a-z0-9-]+\/[0-9]+)\/thumbnail\/[0-9]+$/i;
function classify(route) {
 if(typeof route !== 'string' || route.length > 512 || /[\r\n]/.test(route)) return null;
 return commands.test(route)?'command':observations.test(route)?'observe':images.test(route)?'image':null;
}
function endpoint(address, route, port) {
 if(typeof address !== 'string' || address.length > 2048) throw Error('Invalid host');
 const url = new URL(address);
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.pathname!=='/'||url.search||url.hash) throw Error('Invalid host');
 if(port!==undefined){if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid port');url.port=String(port);}
 url.pathname=route;
 return url;
}
async function request(address,route,{signal,allowCommand=false,timeout=3200}={}) {
 const kind=classify(route);
 if(!kind || (kind==='command'&&!allowCommand)) return [0,'Request denied'];
 if(signal?.aborted) return [0,'Cancelled'];
 let url;try{url=endpoint(address,route);}catch{return [0,'Invalid host'];}
 return new Promise(resolve=>{
  let settled=false, timer, req;
  const finish=(code,body)=>{if(settled)return;settled=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);resolve([code,body]);};
  const abort=()=>{finish(0,'Cancelled; dispatched commands may already have executed');req?.destroy();};
  const fail=()=>{finish(0,'ProPresenter request unavailable');req?.destroy();};
  try {
   req=(url.protocol==='https:'?https:http).get(url,{agent:false,headers:{Accept:kind==='image'?'image/png, image/jpeg':'application/json','Cache-Control':'no-store'}},res=>{
    const chunks=[];let size=0;
    res.on('data',chunk=>{if(settled)return;size+=chunk.length;if(size>(kind==='image'?1048576:8388608))fail();else chunks.push(chunk);});
    res.on('error',fail);res.on('aborted',fail);
    res.on('end',()=>{
     if(settled)return;
     const code=res.statusCode||0;
     if(code>=300&&code<400)return finish(0,'Redirect denied');
     const body=Buffer.concat(chunks);
     if(kind!=='image')return finish(code,body.toString('utf8'));
     const mime=String(res.headers['content-type']||'').split(';')[0].trim();
     if(code<200||code>=300||!['image/png','image/jpeg'].includes(mime))return finish(0,'Image unavailable');
     finish(code,'data:'+mime+';base64,'+body.toString('base64'));
    });
   });
   req.on('error',fail);
   timer=setTimeout(fail,timeout);
   signal?.addEventListener('abort',abort,{once:true});
   if(signal?.aborted)abort();
  }catch{fail();}
 });
}
module.exports={classify,endpoint,request};
