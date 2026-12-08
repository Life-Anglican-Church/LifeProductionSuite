'use strict';
const path=require('node:path');
const {fileURLToPath}=require('node:url');
const {createController}=require('./controller.cjs');
const {createStore,validate}=require('./pairing.cjs');
const {session}=require('./socket.cjs');
const {request}=require('./transport.cjs');
const entry=path.join(__dirname,'index.html');
const preload=path.join(__dirname,'preload.cjs');
function create({id,webContents},deps={}){
 const electron=deps.electron||require('electron');
 const store=deps.store||createStore({directory:path.join(electron.app.getPath('userData'),'modules','show'),safeStorage:electron.safeStorage});
 const openSocket=deps.createSocket||((url,options)=>new (require('ws'))(url,options));
 const socketFactory=(url,options)=>{
  if(deps.monitorOnly&&url.pathname!=='/stagedisplay')throw Error('Control socket disabled');
  return openSocket(url,options);
 };
 const requestHost=deps.transport||request;
 const transport=(address,route,options)=>deps.monitorOnly&&options?.allowCommand
  ?Promise.resolve([0,'Monitor only']):requestHost(address,route,options);
 let mounted=false,disposed=false,visible=false,config=null,timer=null,stageCancel=null,logoCancel=null,revision=0,operation=null,pairing=false;
 const handlers=new Map();
 let probe;
 const enabled=()=>deps.enabled?.()??true;
 function emit(channel,value){if(!disposed&&!webContents.isDestroyed()&&!webContents.isCrashed?.()&&!webContents.mainFrame?.detached)webContents.send('suite:show:'+channel,value);}
 const controller=createController({transport,onState:s=>emit('state',{...s,enabled:enabled()})});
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
   try{config=await store.load();if(disposed){config=null;return;}controller.configure(enabled()?config:null);}catch{config=null;if(disposed)return;emit('notice','Saved pairing unavailable');}
   handle('status',()=>({state:{...controller.state(),enabled:enabled()},config:publicConfig(),simulator:!!deps.simulator,monitorOnly:!!deps.monitorOnly}));
   handle('pair',async(value)=>{
    if(deps.simulator||!visible||pairing)return {error:'Pairing unavailable'};
    if(deps.monitorOnly)return {error:'Open Connections in the workspace'};
    const next=validate(value);pairing=true;revision++;controller.configure(null);stopSockets();
    try{await store.save(next);if(disposed)return {error:'Module disposed'};config=next;controller.configure(config);if(visible)await poll();return {config:publicConfig()};}
    catch{if(!disposed)controller.configure(config);return {error:'Pairing could not be saved'};}finally{pairing=false;}
   });
   handle('forget',async()=>{if(deps.simulator||deps.monitorOnly||!visible||pairing)return false;pairing=true;revision++;controller.configure(null);stopSockets();config=null;try{await store.clear();return true;}catch{emit('notice','Saved pairing could not be removed; retry before closing.');return false;}finally{pairing=false;}});
   handle('arm',()=>!deps.monitorOnly&&!pairing&&!operation&&controller.arm());
   handle('disarm',()=>{controller.disarm();logoCancel?.();logoCancel=null;return true;});
   handle('observe',route=>controller.observe(route));
   handle('command',async(route,fingerprint,target)=>{if(deps.monitorOnly||operation||pairing)return [0,'Another operation pending'];const lock={};operation=lock;try{return await controller.command(route,fingerprint,target);}finally{if(operation===lock)operation=null;}});
   handle('logo',async(expected)=>{
    if(deps.monitorOnly||operation||pairing||!config?.remotePassword||logoCancel||!controller.authorized()||expected!==controller.fingerprint())return false;
    const lock={};operation=lock;const token=controller.sessionToken();
    try{await poll();
    if(logoCancel||!controller.authorized(token)||expected!==controller.fingerprint())return false;
    let completed=false;const cancel=session({address:config.address,port:config.remotePort,password:config.remotePassword,mode:'logo',createSocket:socketFactory,signal:controller.sessionSignal(),authorized:()=>controller.authorized(token)&&controller.fingerprint()===expected,onEvent:(kind,message)=>{completed=true;logoCancel=null;if(operation===lock)operation=null;controller.disarm();emit('logo',{kind,message});}});
    if(!completed)logoCancel=cancel;return true;
    }finally{if(!logoCancel&&operation===lock)operation=null;}
   });
   handle('stage',layout=>{
    if(!enabled()||!visible||pairing||!config?.stagePassword)return false;
    stageCancel?.();stageCancel=null;
    stageCancel=session({address:config.address,port:config.stagePort,password:config.stagePassword,mode:'stage',layout,createSocket:socketFactory,onEvent:(kind,message)=>{if(visible)emit('stage',{kind,message});}});
    return true;
   });
   handle('stage-close',()=>{stageCancel?.();stageCancel=null;return true;});
  },
  connections: {
   cancel:()=>probe?.abort(),
   status:()=>({config:publicConfig(),connected:controller.state().connected,enabled:enabled()}),
   async configure(value){
    const address=typeof value?.address==='string'?value.address.trim():'';
    if(!address)throw Error('Enter the ProPresenter API address.');
    const previous=config;
    const candidate={...value,address:address.includes('://')?address:'http://'+address};
    if(previous?.address===new URL(candidate.address).origin){
     for(const [field,port] of [['remotePassword','remotePort'],['stagePassword','stagePort']]){
      if(!candidate[field]&&candidate[port]===previous[port])candidate[field]=previous[field];
     }
    }
    const next=validate(candidate);
    if(probe)throw Error('A ProPresenter check is in progress.');
    const task=new AbortController();probe=task;
    try{
     const [code,body]=await transport(next.address,'/version',{signal:task.signal});
     let info;try{info=JSON.parse(body);}catch{}
     if(code!==200||info?.api_version==null)throw Error('ProPresenter API check failed. Verify the HTTP/HTTPS address and API port.');
     if(disposed||task.signal.aborted)throw Error('Connection check cancelled.');
     try{await store.save(next);}catch{throw Error('Windows protected storage could not save this pairing.');}
     if(disposed||task.signal.aborted)throw Error('Connection check cancelled.');
     config=next;
     stopSockets();controller.configure(enabled()?config:null);if(visible)void poll();
     return 'ProPresenter API verified. Stage App authentication is checked when starting stage preview.';
    }finally{probe=null;}
   },
   change(){
    stopSockets();controller.configure(enabled()?config:null);if(visible&&enabled())void poll();
   }
  },
  async resume(){if(disposed||visible)return;visible=true;controller.resume();timer=setInterval(()=>void poll(),1050);void poll();},
  deactivate(){probe?.abort();if(visible)stop();},
  async suspend(){probe?.abort();if(visible)stop();},
  async dispose(){if(disposed)return;probe?.abort();stop();disposed=true;controller.dispose();for(const channel of handlers.keys())electron.ipcMain.removeHandler(channel);handlers.clear();config=null;}
 };
}
module.exports={entry,preload,create};
