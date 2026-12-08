'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {create,entry}=require('../../../src/modules/show/manifest.cjs');
function fixture(overrides={}){
 const handlers=new Map(),events=[],calls=[];
 const mainFrame={url:pathToFileURL(entry).href};
 const webContents={mainFrame,isDestroyed:()=>false,send:(...args)=>events.push(args)};
 const electron={ipcMain:{handle:(k,v)=>{assert(!handlers.has(k));handlers.set(k,v);},removeHandler:k=>handlers.delete(k)}};
 const config={address:'http://127.0.0.1:50001',remotePort:50002,stagePort:50003,remotePassword:'secret',stagePassword:'secret2'};
 const store={load:async()=>config,save:async()=>{},clear:async()=>{}};
 const transport=async(address,route,options)=>{calls.push({route,options});return [200,JSON.stringify(route==='/version'?{api_version:1}:{})];};
 const adapter=create({id:'show',webContents},{electron,store,transport,...overrides});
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

test('dispose during asynchronous mount never registers late IPC handlers',async()=>{
 let release;
 const f=fixture({store:{load:()=>new Promise(r=>release=r)}});
 const mounting=f.adapter.mount();
 await f.adapter.dispose();release(null);await mounting;
 assert.equal(f.handlers.size,0);
});
test('forget blocks concurrent pairing and preview while deleting credentials',async()=>{
 let release;
 const config={address:'http://127.0.0.1:50001',remotePort:50002,stagePort:50003,remotePassword:'secret',stagePassword:'secret2'};
 const f=fixture({store:{load:async()=>config,clear:()=>new Promise(r=>release=r),save:async()=>assert.fail('Unexpected save')}});
 try{
  await f.adapter.mount();await f.adapter.resume();
  const deleting=f.invoke('forget');
  assert.equal((await f.invoke('pair',config)).error,'Pairing unavailable');
  assert.equal(await f.invoke('stage','Preview'),false);
  assert.equal(await f.invoke('arm'),false);
  release();assert.equal(await deleting,true);
  assert.equal((await f.invoke('status')).config,null);
 }finally{release?.();await f.adapter.dispose();}
});
test('failed deletion leaves adapter disconnected and reports failure',async()=>{
 const f=fixture({store:{load:async()=>null,clear:async()=>{throw Error('Disk error');}}});
 try{
  await f.adapter.mount();await f.adapter.resume();
  assert.equal(await f.invoke('forget'),false);
  assert.equal((await f.invoke('status')).state.configured,false);
  assert(f.events.some(([channel,message])=>channel==='suite:show:notice'&&message.includes('could not be removed')));
 }finally{await f.adapter.dispose();}
});

test('synchronous deactivation revokes arming and aborts the active session before cleanup',async()=>{
 const f=fixture();
 try{
  await f.adapter.mount();await f.adapter.resume();
  for(let i=0;i<20&&!(await f.invoke('status')).state.connected;i++)await new Promise(r=>setTimeout(r,5));
  assert.equal(await f.invoke('arm'),true);
  const signal=f.calls.at(-1).options.signal;
  f.adapter.deactivate();
  assert.equal(signal.aborted,true);
  assert.equal((await f.invoke('status')).state.visible,false);
  assert.equal((await f.invoke('status')).state.armed,false);
  assert.equal(await f.invoke('arm'),false);
  assert.equal((await f.invoke('command','/v1/trigger/next','bad'))[0],0);
  await f.adapter.suspend();await f.adapter.resume();
  assert.equal((await f.invoke('status')).state.armed,false);
  assert.equal(f.calls.some(x=>x.options.allowCommand),false);
 }finally{await f.adapter.dispose();}
});
