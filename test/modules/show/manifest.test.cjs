'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {create,entry}=require('../../../src/modules/show/manifest.cjs');
function fixture(){
 const handlers=new Map(),events=[],calls=[];
 const mainFrame={url:pathToFileURL(entry).href};
 const webContents={mainFrame,isDestroyed:()=>false,send:(...args)=>events.push(args)};
 const electron={ipcMain:{handle:(k,v)=>{assert(!handlers.has(k));handlers.set(k,v);},removeHandler:k=>handlers.delete(k)}};
 const config={address:'http://127.0.0.1:50001',remotePort:50002,stagePort:50003,remotePassword:'secret',stagePassword:'secret2'};
 const store={load:async()=>config,save:async()=>{},clear:async()=>{}};
 const transport=async(address,route,options)=>{calls.push({route,options});return [200,JSON.stringify(route==='/version'?{api_version:1}:{})];};
 const adapter=create({id:'show',webContents},{electron,store,transport});
 const invoke=(name,...args)=>handlers.get('suite:show:'+name)({sender:webContents,senderFrame:mainFrame},...args);
 return {adapter,handlers,events,calls,invoke,webContents,mainFrame};
}
test('mount is idempotent, IPC rejects foreign senders and secrets are not returned',async()=>{
 const f=fixture();
 try{
  await f.adapter.mount();const count=f.handlers.size;await f.adapter.mount();assert.equal(f.handlers.size,count);
  const status=await f.invoke('status');assert.equal(status.config.hasRemotePassword,true);assert.equal(JSON.stringify(status).includes('secret'),false);
  const handler=f.handlers.get('suite:show:status');
  await assert.rejects(()=>handler({sender:{},senderFrame:f.mainFrame}));
  await assert.rejects(()=>handler({sender:f.webContents,senderFrame:{url:f.mainFrame.url}}));
 }finally{await f.adapter.dispose();}
 assert.equal(f.handlers.size,0);
});
test('resume observes without arming; suspension denies production commands',async()=>{
 const f=fixture();
 try{
  await f.adapter.mount();await f.adapter.resume();
  for(let i=0;i<20&&!(await f.invoke('status')).state.connected;i++)await new Promise(r=>setTimeout(r,5));
  assert.equal((await f.invoke('status')).state.connected,true);
  assert.equal((await f.invoke('status')).state.armed,false);
  assert.equal(await f.invoke('arm'),true);
  await f.adapter.suspend();await f.adapter.suspend();
  assert.equal((await f.invoke('status')).state.armed,false);
  assert.equal((await f.invoke('command','/v1/trigger/next','bad'))[0],0);
  await f.adapter.resume();assert.equal((await f.invoke('status')).state.armed,false);
  assert.equal(f.calls.some(x=>x.options.allowCommand),false);
 }finally{await f.adapter.dispose();}
});
