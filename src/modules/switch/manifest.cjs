'use strict';
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const entry=path.join(__dirname,'index.html');
const {SwitchEngine}=require('./engine.cjs');
const {request}=require('./transport.cjs');
const {createStorage}=require('./storage.cjs');
const {randomUUID}=require('node:crypto');
const {boothPairing}=require('../../connections.cjs');
function create({webContents,owner},deps={}){
 const {ipcMain,app,safeStorage,dialog}=require('electron');
 const storage=deps.storage||createStorage(app.getPath('userData'),safeStorage);
 const requestBooth=deps.request||request;
 const supervised=deps.supervised===true&&!deps.monitorOnly&&!deps.simulator;
 const monitorOnly=!(supervised||deps.simulator);
 let confirming=false;
 const transport=(host,code,session,action,body,options)=>{
  if(monitorOnly&&action!=='state')throw Error('Booth control locked');
  return requestBooth(host,code,session,action,body,options);
 };
 const enabled=()=>deps.enabled?.()??true;
 let probe, visible=false;
 const engine=new SwitchEngine(transport,view=>{if(!webContents.isDestroyed()&&!webContents.isCrashed()&&!webContents.mainFrame?.detached)webContents.send('switch:view',{...view,monitorOnly,supervised,enabled:enabled()});});
 engine.simulator=!!deps.simulator;
 const saved=storage.load();if(saved){engine.host=saved.host;engine.token=saved.token;}
 const channels=[];let mounted=false,disposed=false;
 function handle(name,fn){const channel='switch:'+name;ipcMain.handle(channel,(event,...args)=>{
  if(disposed||event.sender!==webContents||event.senderFrame!==webContents.mainFrame||event.senderFrame?.url!==pathToFileURL(entry).href)throw Error('Invalid switch sender');
  return fn(...args);
 });channels.push(channel);}
 return {
  async mount(){if(mounted||disposed)return;mounted=true;
   handle('snapshot',()=>({...engine.snapshot(),monitorOnly,supervised,enabled:enabled()}));
   handle('pair',async(host,code)=>{if(!supervised||!engine.active)throw Error('Module inactive');await engine.pair(host,code);return storage.save(engine.host,engine.token);});
   handle('command',async(action,source)=>{
    if(monitorOnly||!visible||!enabled())return false;
    if(action!=='arm'||!supervised)return engine.command(action,source);
    if(confirming||!engine.state||engine.snapshot().waiting||engine.armed)return false;
    const before=engine.epoch;
    const parent=owner?.();
    if(parent?.isDestroyed())return false;
    const options={type:'warning',title:'LifeSWITCH · Supervised control',message:'Arm booth controls?',
     detail:'Confirm the booth operator is ready and verify Preview and Program on the multiview.',
     buttons:['Cancel','Arm controls'],defaultId:0,cancelId:0};
    confirming=true;
    try{
     const answer=parent?await dialog.showMessageBox(parent,options):await dialog.showMessageBox(options);
     return answer.response===1&&visible&&enabled()&&!disposed&&before===engine.epoch&&await engine.command('arm');
    }finally{confirming=false;}
   });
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
  async resume(options){visible=true;if(!disposed&&enabled())await engine.resume(options);},
  deactivate(){if(visible){visible=false;probe?.abort();void engine.deactivate().catch(()=>{});}},
  async suspend(){visible=false;probe?.abort();await engine.suspend();},
  async dispose(){if(disposed)return;disposed=true;probe?.abort();for(const c of channels)ipcMain.removeHandler(c);await engine.suspend();}
 };
}
module.exports={entry,preload:path.join(__dirname,'preload.cjs'),create};
