'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {pathToFileURL}=require('node:url');
const manifest=require('../../../src/modules/light/manifest.cjs');
const origin='https://lighting:47832',host={origin,version:'0.8.2',fingerprint:'AA:'.repeat(31)+'AA'};
function fixture({confirm=async()=>({response:1}),probe=async()=>host, desk=host}={}){
 const handlers=new Map();let filter,headers,onError,verifier,url=pathToFileURL(manifest.entry).href,current=null,clears=0;
 const session={setCertificateVerifyProc(fn){verifier=fn;},webRequest:{onBeforeRequest(fn){filter=fn;},onBeforeSendHeaders(fn){headers=fn;},onErrorOccurred(fn){onError=fn;}},async closeAllConnections(){},async clearStorageData(){clears++;}};
 const wc=Object.assign(new EventEmitter(),{session,mainFrame:{},getURL:()=>url,isDestroyed:()=>false,stop(){},async loadFile(){url=pathToFileURL(manifest.entry).href;},async loadURL(u){url=u;}});
 const electron={app:{getPath:()=>'.'},ipcMain:{handle:(k,v)=>handlers.set(k,v),removeHandler:k=>handlers.delete(k)},dialog:{showMessageBox:confirm}};
 const adapter=manifest.create({webContents:wc},{electron,inspectHost:probe,createVault:()=>({identity:()=>null}),createConnection:()=>({get current(){return current;},async connect(){return current=desk;},cancel(){current=null;},dispose(){current=null;}})});
 const invoke=(name,...args)=>handlers.get('light:'+name)({sender:wc,senderFrame:wc.mainFrame},...args);
 const allowed=()=>{let result;filter({url:origin+'/api/command',method:'POST',uploadData:[{bytes:Buffer.from(JSON.stringify({op:'play',sceneId:'one',takeover:false}))}]},r=>result=!r.cancel);return result;};
 const request={id:87,url:origin+'/api/command',method:'POST',
 uploadData:[{bytes:Buffer.from('{"op":"play","sceneId":"scene-1"}')}]};
 const filterStep=fn=>{let result;fn(request,r=>{result=!r.cancel});return result;};
 return {adapter,invoke,allowed,handlers,wc,networkError:error=>onError({...request,error}),queue:()=>filterStep(filter),send:()=>filterStep(headers),clears:()=>clears,verify:request=>{let result;verifier(request,r=>result=r);return result;}};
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
