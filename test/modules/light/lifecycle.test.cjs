'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {pathToFileURL}=require('node:url');
const manifest=require('../../../src/modules/light/manifest.cjs');
const origin='https://lighting:47832',host={origin,version:'0.8.2',fingerprint:'AA:'.repeat(31)+'AA'};
function fixture({confirm=async()=>({response:1}),probe=async()=>host, desk=host,monitorOnly=false,autoAuth=true}={}){
 const handlers=new Map();let filter,headers,onError,onCompleted,verifier,url=pathToFileURL(manifest.entry).href,current=null,clears=0;
 const session={setCertificateVerifyProc(fn){verifier=fn;},webRequest:{onBeforeRequest(fn){filter=fn;},onBeforeSendHeaders(fn){headers=fn;},onErrorOccurred(fn){onError=fn;},onCompleted(fn){onCompleted=fn;}},async closeAllConnections(){},async clearStorageData(){clears++;}};
 const wc=Object.assign(new EventEmitter(),{id:6,session,mainFrame:{},getURL:()=>url,isDestroyed:()=>false,stop(){},async loadFile(){url=pathToFileURL(manifest.entry).href;},async loadURL(u){
  wc.emit('did-start-navigation',{url:u,isMainFrame:true});
  url=u;
  if(autoAuth)stateResponse(200);
 }});
 let stateId=8;
 function stateResponse(statusCode,{defer=false,endpoint='/api/state'}={}){
  const state={id:stateId++,webContentsId:6,url:origin+endpoint,method:'GET'};
  filter(state,()=>{});
  const finish=()=>onCompleted({...state,statusCode});
  if(defer)return finish;
  finish();
 }
 const electron={app:{getPath:()=>'.'},ipcMain:{handle:(k,v)=>handlers.set(k,v),removeHandler:k=>handlers.delete(k)},dialog:{showMessageBox:confirm}};
 const adapter=manifest.create({webContents:wc},{electron,monitorOnly,inspectHost:probe,createVault:()=>({identity:()=>null}),createConnection:()=>({get current(){return current;},async connect(){return current=desk;},cancel(){current=null;},dispose(){current=null;}})});
 const invoke=(name,...args)=>handlers.get('light:'+name)({sender:wc,senderFrame:wc.mainFrame},...args);
 const allowed=()=>filterStep(filter);
 const request={id:87,webContentsId:6,url:origin+'/api/command',method:'POST',
 requestHeaders:{Origin:origin,'Content-Type':'application/json'},
 uploadData:[{bytes:Buffer.from('{"op":"play","sceneId":"scene-1"}')}]};
 const filterStep=(fn,options)=>{let result;fn({...request,...options},r=>{result=!r.cancel});return result;};
 return {adapter,invoke,allowed,handlers,wc,networkError:error=>onError({...request,error}),queue:options=>filterStep(filter,options),send:options=>filterStep(headers,options),complete:stateResponse,clears:()=>clears,verify:request=>{let result;verifier(request,r=>result=r);return result;}};
}
test('explicit playback activation and synchronous suspend revoke commands',async()=>{
 const f=fixture();await f.adapter.mount({});await f.adapter.resume();await f.invoke('connect',origin);
 assert.equal(f.allowed(),false);assert.equal(await f.invoke('activate','playback'),true);assert.equal(f.allowed(),true);assert.equal(f.clears(),1);
 await assert.rejects(f.invoke('status'));
 const pending=f.adapter.suspend();assert.equal(f.allowed(),false);assert.equal(f.adapter.verifiedOrigin(),null);await pending;
 await f.adapter.resume();assert.equal(f.allowed(),false);await f.adapter.dispose();assert.equal(f.handlers.size,0);assert.equal(f.allowed(),false);
});
test('observation never authorizes playback and foreign sender cannot connect',async()=>{
 const f=fixture();await f.adapter.mount({});await f.adapter.resume();
 await assert.rejects(f.handlers.get('light:connect')({sender:{},senderFrame:f.wc.mainFrame},origin));
 await f.invoke('connect',origin);assert.equal(await f.invoke('activate'),true);assert.equal(f.allowed(),false);await f.adapter.dispose();
});

test('suspending during native confirmation prevents stale activation',async()=>{
 let approve;const f=fixture({confirm:()=>new Promise(resolve=>{approve=resolve;})});
 await f.adapter.mount({});await f.adapter.resume();await f.invoke('connect',origin);
 const pending=f.invoke('activate','playback');await f.adapter.suspend();await f.adapter.resume();approve({response:1});
 assert.equal(await pending,false);assert.equal(f.allowed(),false);assert.equal(f.adapter.verifiedOrigin(),null);await f.adapter.dispose();
});
test('declined native confirmation never arms',async()=>{
 const f=fixture({confirm:async()=>({response:0})});await f.adapter.mount({});await f.adapter.resume();await f.invoke('connect',origin);
 assert.equal(await f.invoke('activate','playback'),false);assert.equal(f.allowed(),false);assert.equal(f.clears(),0);await f.adapter.dispose();
});

test('renderer crash immediately revokes playback and navigation',async()=>{
 const f=fixture();await f.adapter.mount({});await f.adapter.resume();await f.invoke('connect',origin);await f.invoke('activate','playback');
 assert.equal(f.allowed(),true);f.wc.emit('render-process-gone');assert.equal(f.allowed(),false);assert.equal(f.adapter.verifiedOrigin(),null);
 await f.adapter.dispose();assert.equal(f.wc.listenerCount('render-process-gone'),0);
});

test('certificate callback denies absent certificates and unrelated hosts',async()=>{
 const f=fixture();await f.adapter.mount({});await f.adapter.resume();await f.invoke('connect',origin);
 assert.equal(f.verify({hostname:'lighting'}),-2);await f.invoke('activate');
 assert.equal(f.verify({hostname:'other',certificate:{data:'invalid'}}),-2);assert.equal(f.verify({hostname:'lighting'}),-2);
 await f.adapter.suspend();assert.equal(f.verify({hostname:'lighting'}),-2);await f.adapter.dispose();
});

test('revocation between upload and headers prevents a queued request from reaching the network',async()=>{
 const f=fixture();await f.adapter.mount({});await f.adapter.resume();await f.invoke('connect',origin);
 await f.invoke('activate','playback');
 assert.equal(f.queue(),true);
 f.adapter.deactivate();
 assert.equal(f.send(),false);
 await f.adapter.dispose();
 assert.equal(f.wc.listenerCount('before-input-event'),0);
});
test('re-probes the pinned host before loading or sending stored cookies',async()=>{
 const f=fixture({probe:async()=>({...host,fingerprint:'BB:'.repeat(31)+'BB'})});
 await f.adapter.mount({});await f.adapter.resume();await f.invoke('connect',origin);
 assert.equal(await f.invoke('activate','playback'),false);
 assert.equal(f.adapter.verifiedOrigin(),null);
 assert.equal(f.clears(),0);
 await f.adapter.dispose();
});

test('an unverified protocol version cannot arm even with a matching certificate',async()=>{
 const desk={...host,version:'1.2.3'};
 const f=fixture({desk,probe:async()=>desk});await f.adapter.mount({});await f.adapter.resume();
 await f.invoke('connect',origin);
 assert.equal(await f.invoke('activate','playback'),false);
 assert.match((await f.invoke('status')).reason,/observation only/);
 assert.equal(f.allowed(),false);
 assert.equal(await f.invoke('activate'),true);
 assert.equal(f.allowed(),false);
 await f.adapter.dispose();
});

test('transport loss disarms immediately but expected client blocking does not',async()=>{
 const f=fixture();await f.adapter.mount({});await f.adapter.resume();await f.invoke('connect',origin);
 assert.equal(await f.invoke('activate','playback'),true);
 f.networkError('net::ERR_BLOCKED_BY_CLIENT');
 assert.equal(f.allowed(),true);
 f.networkError('net::ERR_CONNECTION_RESET');
 assert.equal(f.allowed(),false);
 assert.equal(f.adapter.verifiedOrigin(),null);
 await f.adapter.dispose();
});

test('POST approval is single-use and bound to sender, endpoint, origin and method', async () => {
 const f=fixture();await f.adapter.mount({});await f.adapter.resume();await f.invoke('connect',origin);
 assert.equal(await f.invoke('activate','playback'),true);
 assert.equal(f.queue({webContentsId:77}),false);
 assert.equal(f.queue({id:undefined}),false);
 assert.equal(f.queue(),true);
 assert.equal(f.send({url:origin+'/api/login'}),false);
 assert.equal(f.send(),false);
 assert.equal(f.queue(),true);
 assert.equal(f.send({requestHeaders:{Origin:'https://different:47832','Content-Type':'application/json'}}),false);
 assert.equal(f.queue(),true);
 assert.equal(f.send({requestHeaders:{Origin:origin,'Content-Type':'text/plain'}}),false);
 assert.equal(f.queue(),true);
 assert.equal(f.send(),true);
 assert.equal(f.send(),false);
 await f.adapter.dispose();
});

test('operator approval only authorizes commands after authentication and expires with the session', async () => {
 const f=fixture({autoAuth:false});await f.adapter.mount({});await f.adapter.resume();await f.invoke('connect',origin);
 assert.equal(await f.invoke('activate','playback'),true);
 assert.equal(f.allowed(),false);
 f.complete(401);
 assert.equal(f.adapter.verifiedOrigin(),origin);
 const old=f.complete(401,{defer:true});
 f.complete(200);
 old();
 assert.equal(f.allowed(),true);
 f.complete(401,{endpoint:'/api/events?clientId=window'});
 assert.equal(f.adapter.verifiedOrigin(),null);
 assert.equal(f.allowed(),false);
 await f.adapter.dispose();
});

test('a renderer navigation or reload cannot keep the prior approval', async () => {
 const f=fixture();await f.adapter.mount();await f.adapter.resume();await f.invoke('connect',origin);
 assert.equal(await f.invoke('activate','playback'),true);
 f.wc.emit('did-start-navigation',{url:origin+'/',isMainFrame:true,isSameDocument:false});
 assert.equal(f.allowed(),false);
 assert.equal(f.adapter.verifiedOrigin(),null);
 await f.adapter.dispose();
});
