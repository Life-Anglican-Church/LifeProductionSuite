'use strict';
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const entry=path.join(__dirname,'index.html');
const {SwitchEngine}=require('./engine.cjs');
const {request}=require('./transport.cjs');
const {createStorage}=require('./storage.cjs');
const {randomUUID}=require('node:crypto');
const {boothPairing}=require('../../connections.cjs');
function create({webContents},deps={}){
 const {ipcMain,app,safeStorage}=require('electron');
 const storage=deps.storage||createStorage(app.getPath('userData'),safeStorage);
 const requestBooth=deps.request||request;
 const transport=(host,code,session,action,body,options)=>{
  if(deps.monitorOnly&&action!=='state')throw Error('Booth control locked');
  return requestBooth(host,code,session,action,body,options);
 };
 const enabled=()=>deps.enabled?.()??true;
 let probe, visible=false;
 const engine=new SwitchEngine(transport,view=>{if(!webContents.isDestroyed()&&!webContents.isCrashed()&&!webContents.mainFrame?.detached)webContents.send('switch:view',{...view,monitorOnly:!!deps.monitorOnly,enabled:enabled()});});
 engine.simulator=!!deps.simulator;
 const saved=storage.load();if(saved){engine.host=saved.host;engine.token=saved.token;}
 const channels=[];let mounted=false,disposed=false;
 function handle(name,fn){const channel='switch:'+name;ipcMain.handle(channel,(event,...args)=>{
  if(disposed||event.sender!==webContents||event.senderFrame!==webContents.mainFrame||event.senderFrame?.url!==pathToFileURL(entry).href)throw Error('Invalid switch sender');
  return fn(...args);
 });channels.push(channel);}
 return {
  async mount(){if(mounted||disposed)return;mounted=true;
   handle('snapshot',()=>({...engine.snapshot(),monitorOnly:!!deps.monitorOnly,enabled:enabled()}));
   handle('pair',async(host,code)=>{if(deps.simulator||deps.monitorOnly||!engine.active)throw Error('Module inactive');await engine.pair(host,code);return storage.save(engine.host,engine.token);});
   handle('command',(action,source)=>!deps.monitorOnly&&engine.command(action,source));
   handle('disarm',()=>engine.disarm());
  },
  connections:{
   cancel:()=>probe?.abort(),
   status:()=>({config:engine.host?{host:engine.host}:null,enabled:enabled(),connected:!!engine.state,boothSimulator:engine.simulator,diagnostic:engine.message}),
   async configure(value){
    const credentials=boothPairing({host:value?.host,code:value?.code||((value?.host===engine.host)?engine.token:undefined)});
    if(probe)throw Error('A booth check is in progress.');
    const task=new AbortController();probe=task;
    try{
     let state;
     try{state=await transport(credentials.host,credentials.code,randomUUID(),'state',undefined,{signal:task.signal});}
     catch{throw Error('Booth authentication failed. Verify port 8765, the address and pairing code.');}
     if(disposed||task.signal.aborted)throw Error('Booth check cancelled.');
     if(!Object.hasOwn(state??{},'state')||typeof state.simulator!=='boolean')throw Error('The host did not return compatible booth status.');
     if(!storage.save(credentials.host,credentials.code))throw Error('Windows protected storage could not save this pairing.');
     await engine.pair(credentials.host,credentials.code);
     return state.state?'Booth authenticated. No control lease requested.':'Booth authenticated. Its switcher is unavailable.';
    }finally{probe=null;}
   },
   async change(){
    if(!enabled())await engine.suspend();
    else if(visible){await engine.resume();await engine.refresh();}
   }
  },
  async resume(){visible=true;if(!disposed&&enabled())await engine.resume();},
  async suspend(){visible=false;probe?.abort();await engine.suspend();},
  async dispose(){if(disposed)return;disposed=true;probe?.abort();for(const c of channels)ipcMain.removeHandler(c);await engine.suspend();}
 };
}
module.exports={entry,preload:path.join(__dirname,'preload.cjs'),create};
