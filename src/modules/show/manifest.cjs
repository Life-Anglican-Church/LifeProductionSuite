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
 let mounted=false,disposed=false,visible=false,config=null,timer=null,stageCancel=null,logoCancel=null,revision=0;
 const handlers=new Map();
 function emit(channel,value){if(!disposed&&!webContents.isDestroyed())webContents.send('suite:show:'+channel,value);}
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
   try{config=await store.load();controller.configure(config);}catch{emit('notice','Saved pairing unavailable');}
   handle('status',()=>({state:controller.state(),config:publicConfig()}));
   handle('pair',async(value)=>{
    if(!visible)return {error:'Module hidden'};
    const next=validate(value);const rev=++revision;controller.disarm();stopSockets();
    await store.save(next);
    if(disposed||rev!==revision)return {error:'Pairing changed; reopen module'};
    config=next;controller.configure(config);await poll();return {config:publicConfig()};
   });
   handle('forget',async()=>{if(!visible)return false;revision++;controller.configure(null);stopSockets();config=null;await store.clear();return true;});
   handle('arm',()=>controller.arm());
   handle('disarm',()=>{controller.disarm();logoCancel?.();logoCancel=null;return true;});
   handle('observe',route=>controller.observe(route));
   handle('command',(route,fingerprint,target)=>logoCancel?[0,'Logo command pending']:controller.command(route,fingerprint,target));
   handle('logo',async(expected)=>{
    if(!config?.remotePassword||logoCancel||!controller.authorized()||expected!==controller.fingerprint())return false;
    const token=controller.sessionToken();await poll();
    if(logoCancel||!controller.authorized(token)||expected!==controller.fingerprint())return false;
    logoCancel=session({address:config.address,port:config.remotePort,password:config.remotePassword,mode:'logo',createSocket:socketFactory,signal:controller.sessionSignal(),authorized:()=>controller.authorized(token),onEvent:(kind,message)=>{logoCancel=null;controller.disarm();emit('logo',{kind,message});}});
    return true;
   });
   handle('stage',layout=>{
    if(!visible||!config?.stagePassword)return false;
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
