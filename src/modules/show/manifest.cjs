'use strict';
const path=require('node:path');
const {fileURLToPath}=require('node:url');
const {createController}=require('./controller.cjs');
const {createStore,validate}=require('./pairing.cjs');
const {session}=require('./socket.cjs');
const entry=path.join(__dirname,'index.html');
const preload=path.join(__dirname,'preload.cjs');
function create({id,webContents},deps={}){
 const electron=deps.electron||require('electron');
 const store=deps.store||createStore({directory:path.join(electron.app.getPath('userData'),'modules','show'),safeStorage:electron.safeStorage});
 const socketFactory=deps.createSocket||((url,options)=>new (require('ws'))(url,options));
 let mounted=false,disposed=false,visible=false,config=null,timer=null,stageCancel=null,logoCancel=null,revision=0,operation=null,pairing=false;
 const handlers=new Map();
 function emit(channel,value){if(!disposed&&!webContents.isDestroyed()&&!webContents.isCrashed?.()&&!webContents.mainFrame?.detached)webContents.send('suite:show:'+channel,value);}
 const controller=createController({transport:deps.transport,onState:s=>emit('state',s)});
 function stopSockets(){stageCancel?.();logoCancel?.();stageCancel=null;logoCancel=null;}
 function stop(){visible=false;revision++;clearInterval(timer);timer=null;controller.suspend();stopSockets();}
 function trusted(event){
  try{return event.sender===webContents&&event.senderFrame===webContents.mainFrame&&fileURLToPath(event.senderFrame.url)===entry;}catch{return false;}
 }
 function handle(name,fn){
  const channel='suite:show:'+name;
  electron.ipcMain.handle(channel,async(event,...args)=>{
   if(disposed||!trusted(event))throw Error('Request denied');
   try{return await fn(...args);}catch{return {error:'Show operation unavailable'};}
  });handlers.set(channel,true);
 }
 async function poll(){const token=controller.sessionToken();const values=await controller.poll();if(values&&visible&&token===controller.sessionToken())emit('snapshot',{values,fingerprint:controller.fingerprint()});}
 function publicConfig(){return config?{address:config.address,remotePort:config.remotePort,stagePort:config.stagePort,hasRemotePassword:!!config.remotePassword,hasStagePassword:!!config.stagePassword}:null;}
 return {
  async mount(){
   if(disposed||mounted)return;mounted=true;
   try{config=await store.load();if(disposed){config=null;return;}controller.configure(config);}catch{config=null;if(disposed)return;emit('notice','Saved pairing unavailable');}
   handle('status',()=>({state:controller.state(),config:publicConfig(),simulator:!!deps.simulator}));
   handle('pair',async(value)=>{
    if(deps.simulator||!visible||pairing)return {error:'Pairing unavailable'};
    const next=validate(value);pairing=true;revision++;controller.configure(null);stopSockets();
    try{await store.save(next);if(disposed)return {error:'Module disposed'};config=next;controller.configure(config);if(visible)await poll();return {config:publicConfig()};}
    catch{if(!disposed)controller.configure(config);return {error:'Pairing could not be saved'};}finally{pairing=false;}
   });
   handle('forget',async()=>{if(deps.simulator||!visible||pairing)return false;pairing=true;revision++;controller.configure(null);stopSockets();config=null;try{await store.clear();return true;}catch{emit('notice','Saved pairing could not be removed; retry before closing.');return false;}finally{pairing=false;}});
   handle('arm',()=>!pairing&&!operation&&controller.arm());
   handle('disarm',()=>{controller.disarm();logoCancel?.();logoCancel=null;return true;});
   handle('observe',route=>controller.observe(route));
   handle('command',async(route,fingerprint,target)=>{if(operation||pairing)return [0,'Another operation pending'];const lock={};operation=lock;try{return await controller.command(route,fingerprint,target);}finally{if(operation===lock)operation=null;}});
   handle('logo',async(expected)=>{
    if(operation||pairing||!config?.remotePassword||logoCancel||!controller.authorized()||expected!==controller.fingerprint())return false;
    const lock={};operation=lock;const token=controller.sessionToken();
    try{await poll();
    if(logoCancel||!controller.authorized(token)||expected!==controller.fingerprint())return false;
    let completed=false;const cancel=session({address:config.address,port:config.remotePort,password:config.remotePassword,mode:'logo',createSocket:socketFactory,signal:controller.sessionSignal(),authorized:()=>controller.authorized(token)&&controller.fingerprint()===expected,onEvent:(kind,message)=>{completed=true;logoCancel=null;if(operation===lock)operation=null;controller.disarm();emit('logo',{kind,message});}});
    if(!completed)logoCancel=cancel;return true;
    }finally{if(!logoCancel&&operation===lock)operation=null;}
   });
   handle('stage',layout=>{
    if(!visible||pairing||!config?.stagePassword)return false;
    stageCancel?.();stageCancel=null;
    stageCancel=session({address:config.address,port:config.stagePort,password:config.stagePassword,mode:'stage',layout,createSocket:socketFactory,onEvent:(kind,message)=>{if(visible)emit('stage',{kind,message});}});
    return true;
   });
   handle('stage-close',()=>{stageCancel?.();stageCancel=null;return true;});
  },
  async resume(){if(disposed||visible)return;visible=true;controller.resume();timer=setInterval(()=>void poll(),1050);void poll();},
  async suspend(){if(visible)stop();},
  async dispose(){if(disposed)return;stop();disposed=true;controller.dispose();for(const channel of handlers.keys())electron.ipcMain.removeHandler(channel);handlers.clear();config=null;}
 };
}
module.exports={entry,preload,create};
