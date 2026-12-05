'use strict';
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {createGate}=require('./gate.cjs');
const {createConnection}=require('./connection.cjs');
const {createVault}=require('./vault.cjs');
const {discover,broadcastTargets,rememberedTargets}=require('./discovery.cjs');
const {matchesPin}=require('./security.cjs');
const {observationRequest}=require('./observation.cjs');
const {playbackRequest}=require('./playback.cjs');
const entry=path.join(__dirname,'index.html');
function create({webContents:wc,owner},deps={}){
 const {app,ipcMain,dialog,safeStorage}=require('electron');
 const gate=createGate(),session=wc.session,handlers=[];
 const vault=createVault({directory:path.join(app.getPath('userData'),'modules','light'),safeStorage});
 let settingsParent,configuring=false,retryTimer,diagnostic='',authenticated=false;
 const enabled=()=>deps.enabled?.()??true;
 let scan=null,remote=false,remoteLoadPending=false,activating=false,sessionIdentity=null;
 const verifiedOrigin=()=>remote&&gate.visible?connection.current?.origin??null:null;
 function confirm(options){
  const window=settingsParent??owner?.();
  if(window?.isDestroyed())return Promise.resolve({response:0});
  return window?dialog.showMessageBox(window,options):dialog.showMessageBox(options);
 }
 const connection=createConnection({vault:deps.simulator?{identity:()=>null,available:()=>false}:vault,inspect:deps.inspect,approve:async info=>{
 const result=await confirm({type:'warning',title:'Verify lighting host',message:'Compare this fingerprint with the lighting host settings.',detail:info.origin+'\n'+info.fingerprint,buttons:['Cancel','Trust matching certificate'],defaultId:0,cancelId:0});
 return result.response===1;
 }});
 function register(name,fn){
 const channel='light:'+name;
 ipcMain.handle(channel,async(event,...args)=>{
 if(event.sender!==wc||event.senderFrame!==wc.mainFrame||event.senderFrame?.url!==pathToFileURL(entry).href||(!['remembered','status'].includes(name)&&!gate.visible))throw Error('Lighting request denied');
 return fn(...args);
 });handlers.push(channel);
 }
 async function local(){if(!wc.isDestroyed())await wc.loadFile(entry);}
 async function reset(){
  const wasRemote=remote;
  disarm();
  if(!wc.isDestroyed())wc.stop();
  const closed=session.closeAllConnections();
  try{if(wasRemote&&!wc.isCrashed())await local();}finally{await closed;}
 }
 function disarm(){remote=false;authenticated=false;remoteLoadPending=false;gate.disarm();scan?.abort();connection.cancel();}
 function connectionLost(details){
  const origin=verifiedOrigin();
  if(!origin||!details.url.startsWith(origin+'/'))return;
  diagnostic='Lighting connection lost. Check the host and certificate.';
  disarm();
  if(!wc.isDestroyed()&&!wc.isCrashed()){
   wc.stop();
   void local().catch(()=>{});
  }
  void session.closeAllConnections().catch(()=>{});
 }
 function verifyCertificate(request,callback){
 const host=connection.current;
 callback(host&&verifiedOrigin()===host.origin&&request.hostname===new URL(host.origin).hostname.replace(/^\[|\]$/g,'')&&matchesPin(request.certificate.data,host.fingerprint)?0:-2);
 }
 async function discoverHosts(){
  if(deps.simulator)return [deps.simulator.host];
  scan?.abort();const controller=new AbortController();scan=controller;
  const remembered=await rememberedTargets(vault.identity()?.origin,{signal:controller.signal});
  return discover({signal:controller.signal,targets:[...new Set([...broadcastTargets(),...remembered])]});
 }
 async function activate(mode,{silent=false}={}){
  const playback=mode==='playback';
  if((mode!==undefined&&!playback)||(deps.monitorOnly&&playback)||activating||remote||connection.busy||!enabled())return false;
  activating=true;
  try{
   const host=connection.current,epoch=gate.epoch;
   if(!host||!gate.visible)throw Error('Verify a host first');
   if(!silent){
    const answer=await confirm({type:'warning',message:playback?'Arm scene playback?':'Open lighting observation?',
     detail:playback?'Scene playback changes the loopback simulator.':'Read-only integration. Host login is permitted; lighting commands are blocked.',
     buttons:['Cancel',playback?'Arm playback':'Open observation'],defaultId:0,cancelId:0});
    if(answer.response!==1)return false;
   }
   const current=()=>epoch===gate.epoch&&gate.visible&&enabled()&&connection.current?.origin===host.origin&&connection.current?.fingerprint===host.fingerprint;
   if(!current())return false;
   await session.closeAllConnections();
   if(!current())return false;
   const identity=host.origin+'|'+host.fingerprint;
   if(sessionIdentity!==identity){
    await session.clearStorageData();
    if(!current())return false;
    const cookie=deps.monitorOnly?vault.savedSession(host):null;
    if(cookie)await session.cookies.set({url:host.origin,name:'lifeac',value:cookie.value,path:'/',secure:true,httpOnly:true,sameSite:'strict',expirationDate:cookie.expires});
    sessionIdentity=identity;
   }
   if(!current())return false;
   session.setCertificateVerifyProc(verifyCertificate);
   if(playback)gate.arm();
   remote=true;remoteLoadPending=true;
   try{await wc.loadURL(host.origin+'/');return verifiedOrigin()===host.origin;}
   catch{if(remote){disarm();await local();}return false;}
  }finally{activating=false;}
 }
 async function reconnect(){
  if(!deps.monitorOnly||!enabled()||!gate.visible||remote||activating||configuring||connection.busy)return;
  const remembered=vault.identity();
  if(!remembered)return;
  const epoch=gate.epoch;
  try{
   if(connection.current?.origin!==remembered.origin)await connection.connect(remembered.origin,{knownOnly:true});
   if(epoch!==gate.epoch||!enabled())return;
   diagnostic='';
   if(!await activate(undefined,{silent:true}))diagnostic='The verified host interface could not open.';
  }catch{if(epoch===gate.epoch)diagnostic='Saved host unavailable or certificate changed. Verify it in Connections.';}
 }
 const localStatus=()=>({host:connection.current,armed:gate.armed,remoteEnabled:true,monitorOnly:!!deps.monitorOnly,enabled:enabled(),diagnostic});
 return {
 connections:{
  cancel(){scan?.abort();if(configuring)connection.cancel();},
  status:()=>({config:vault.identity()?{host:vault.identity().origin}:null,enabled:enabled(),connected:remote,authenticated,diagnostic}),
  discover:discoverHosts,
  async configure(value,parent){
   if(!vault.available())throw Error('Windows protected storage is unavailable.');
   if(activating||connection.busy)throw Error('A lighting check is already in progress.');
   configuring=true;settingsParent=parent;
   try{await reset();await connection.connect(value?.address);}
   catch{throw Error('Host verification failed or was cancelled. Check HTTPS access and the certificate fingerprint.');}
   finally{configuring=false;settingsParent=null;}
   return 'Lighting host verified. Sign in on the LifeLIGHT panel with your lighting account.';
  },
  async change(){
   if(!enabled()){
    const host=connection.current??vault.identity();
    await reset();
    if(host&&vault.available())vault.rememberSession(host,null);
    await session.clearStorageData();
    sessionIdentity=null;
   }else await reconnect();
  }
 },
 verifiedOrigin,
 allowDocumentChange(url){
  if(!remote)return true;
  if(!remoteLoadPending||url!==verifiedOrigin()+'/')return false;
  remoteLoadPending=false;return true;
 },
 async mount(){
 session.setCertificateVerifyProc(verifyCertificate);
 session.webRequest.onBeforeRequest((details,callback)=>{
 const host=connection.current;
 const localUrl=pathToFileURL(entry).href;
 callback({cancel:details.url!==localUrl&&details.url!==pathToFileURL(path.join(__dirname,'renderer.js')).href&&!(host&&verifiedOrigin()===host.origin&&(observationRequest(details,host.origin)||(!deps.monitorOnly&&playbackRequest(details,host.origin,gate.armed))))});
 });
 session.webRequest.onErrorOccurred(details=>{
  if(/^net::ERR_(?:CERT_|CONNECTION_|SSL_|INTERNET_|NETWORK_|TIMED_OUT|NAME_NOT_RESOLVED|FAILED)/.test(details.error))connectionLost(details);
 });
 session.webRequest.onCompleted(async details=>{
  const host=connection.current;
  if(!host||verifiedOrigin()!==host.origin||!details.url.startsWith(host.origin+'/api/'))return;
  const endpoint=new URL(details.url).pathname;
  if(['state','events','command'].some(name=>endpoint==='/api/'+name)&&details.statusCode>=500)return connectionLost(details);
  if(endpoint==='/api/state')authenticated=details.statusCode===200;
  if(!deps.monitorOnly||!vault.available())return;
  try{
   if(endpoint==='/api/state'&&details.statusCode===401)vault.rememberSession(host,null);
   if(endpoint==='/api/login'&&details.statusCode===200){
    authenticated=true;
    const [cookie]=await session.cookies.get({url:host.origin,name:'lifeac'});
    if(verifiedOrigin()===host.origin&&connection.current?.fingerprint===host.fingerprint&&cookie?.secure&&cookie.httpOnly)vault.rememberSession(host,cookie);
   }
  }catch{}
 });
 register('discover',discoverHosts);
 register('remembered',()=>deps.simulator?{origin:deps.simulator.host.origin,simulator:true}:{...vault.identity(),monitorOnly:!!deps.monitorOnly});
 register('connect',async address=>{
  if(deps.monitorOnly)throw Error('Open Connections in the workspace.');
  if(activating||remote)throw Error('Activation in progress');
  const epoch=gate.epoch;
  const host=await connection.connect(deps.simulator?.host.origin??address);
  if(!gate.visible||epoch!==gate.epoch)throw Error('Connection cancelled');
  return host;
 });
 register('activate',mode=>activate(mode));
 register('status',localStatus);
 },
 async resume(){
  gate.resume();
  if(deps.monitorOnly&&!retryTimer){
   retryTimer=setInterval(()=>void reconnect(),6500);
   void reconnect();
  }
 },
 async suspend(reason){
  clearInterval(retryTimer);retryTimer=null;gate.suspend();const refresh=remote||!!connection.current;disarm();
  if(!wc.isDestroyed())wc.stop();
  const closed=session.closeAllConnections();
  try{
   if(refresh&&reason!=='shutdown'&&reason!=='dispose'&&reason!=='renderer-crash'&&!wc.isCrashed())await local();
  }finally{await closed;}
 },
 async dispose(){
  clearInterval(retryTimer);retryTimer=null;gate.dispose();disarm();connection.dispose();
  for(const channel of handlers)ipcMain.removeHandler(channel);
  session.webRequest.onErrorOccurred(null);
  session.webRequest.onCompleted(null);
  if(!wc.isDestroyed())wc.stop();
  await session.closeAllConnections();
 } // Keep request and certificate hooks fail-closed until the host closes the view.
 };
}
module.exports={entry,preload:path.join(__dirname,'preload.cjs'),create};
