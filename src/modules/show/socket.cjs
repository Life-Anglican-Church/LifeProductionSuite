'use strict';
const {endpoint}=require('./transport.cjs');
// Socket factory injected for testing; production supplies ws.
function session({address,port,password,mode,layout,createSocket,onEvent,signal,timeout=3500,authorized=()=>false}){
 if(!['logo','stage'].includes(mode)||typeof password!=='string'||password.length>1024)throw Error('Invalid session');
 if(mode==='stage'&&(typeof layout!=='string'||!layout||layout.length>256))throw Error('Invalid layout');
 if(signal?.aborted || (mode==='logo'&&!authorized()))throw Error('Session unavailable');
 const url=endpoint(address,mode==='logo'?'/remote':'/stagedisplay',port);
 url.protocol=url.protocol==='https:'?'wss:':'ws:';
 const ws=createSocket(url,{handshakeTimeout:3200,followRedirects:false,perMessageDeflate:false,maxPayload:1400000});
 let phase='auth',closed=false,sent=false,last=0,timer;
 function finish(kind,value){
  if(closed)return;
  closed=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);
  try{ws.terminate();}catch{}
  onEvent(kind,value);
 }
 function cancel(){finish('cancelled',sent?'Command outcome unknown':'Session cancelled');}
 function deadline(){clearTimeout(timer);timer=setTimeout(()=>finish('error',sent?'Command outcome unknown':'Session timed out'),timeout);}
 function send(data,callback){
  if(closed)return;
  try{ws.send(JSON.stringify(data),err=>{if(closed)return;if(err)finish('error',sent?'Command outcome unknown':'Socket send failed');else callback?.();});}
  catch{finish('error',sent?'Command outcome unknown':'Socket send failed');}
 }
 ws.on('open',()=>{
  if(closed)return;
  if(mode==='logo'&&!authorized())return cancel();
  send(mode==='logo'?{action:'authenticate',protocol:'701',password}:{acn:'ath',ptl:610,pwd:password});
 });
 ws.on('message',raw=>{
  if(closed)return;
  let data;try{data=JSON.parse(raw);}catch{return finish('error','Invalid socket response');}
  if(!data||typeof data!=='object')return;
  if(mode==='logo'){
   if(phase!=='auth'||data.action!=='authenticate')return;
   if(![1,'1',true].includes(data.authenticated)||![1,'1',true].includes(data.controller))return finish('error','Controller authentication rejected');
   if(!authorized()||signal?.aborted)return cancel();
   phase='sent';sent=true;
   send({action:'clearToLogo'},()=>{try{ws.close(1000);}catch{finish('error','Command outcome unknown');}});
   return;
  }
  if(phase==='auth'&&data.acn==='ath'){
   if(![1,'1',true].includes(data.ath))return finish('error','Stage authentication rejected');
   phase='layouts';deadline();send({acn:'asl'});
  }else if(phase==='layouts'&&data.acn==='asl'){
   const matches=(Array.isArray(data.ary)?data.ary:[]).filter(x=>x&&(x.nme===layout||String(x.uid).toLowerCase()===layout.toLowerCase()));
   if(matches.length!==1||typeof matches[0].uid!=='string'||!/^[a-z0-9-]{1,80}$/i.test(matches[0].uid))return finish('error','Stage layout missing or ambiguous');
   phase='frames';deadline();send({acn:'fv',uid:matches[0].uid});if(!closed)onEvent('waiting','Waiting for stage frames');
  }else if(phase==='frames'&&data.RVLiveStream_action==='RVLiveStream_frameData'){
   const frame=data.RVLiveStream_frameData;
   if(typeof frame!=='string'||frame.length>1390000||!/^\/9j\/[a-z0-9+/=]+$/i.test(frame))return;
   deadline();const now=Date.now();if(now-last>=125){last=now;onEvent('frame','data:image/jpeg;base64,'+frame);}
  }
 });
 ws.on('error',()=>finish('error',sent?'Command outcome unknown':'Socket unavailable'));
 ws.on('close',code=>finish(mode==='logo'&&sent&&code===1000?'submitted':'error',sent?'Command dispatched; output not verified':'Socket disconnected'));
 deadline();signal?.addEventListener('abort',cancel,{once:true});if(signal?.aborted)cancel();
 return cancel;
}
module.exports={session};
