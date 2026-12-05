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
 let scan=null,remote=false,remoteLoadPending=false,activating=false,sessionIdentity=null;
 const verifiedOrigin=()=>remote&&gate.visible?connection.current?.origin??null:null;
 function confirm(options){const window=owner?.();return window&&!window.isDestroyed()?dialog.showMessageBox(window,options):dialog.showMessageBox(options);}
 const connection=createConnection({vault:deps.simulator?{identity:()=>null,available:()=>false}:vault,inspect:deps.inspect,approve:async info=>{
 const result=await confirm({type:'warning',title:'Verify lighting host',message:'Compare this fingerprint with the lighting host settings.',detail:info.origin+'\n'+info.fingerprint,buttons:['Cancel','Trust matching certificate'],defaultId:0,cancelId:0});
 return result.response===1;
 }});
 function register(name,fn){
 const channel='light:'+name;
 ipcMain.handle(channel,async(event,...args)=>{
 if(event.sender!==wc||event.senderFrame!==wc.mainFrame||event.senderFrame?.url!==pathToFileURL(entry).href||(name!=='remembered'&&!gate.visible))throw Error('Lighting request denied');
 return fn(...args);
 });handlers.push(channel);
 }
 async function local(){if(!wc.isDestroyed())await wc.loadFile(entry);}
 function disarm(){remote=false;remoteLoadPending=false;gate.disarm();scan?.abort();connection.cancel();}
 function connectionLost(details){
  const origin=verifiedOrigin();
  if(!origin||!details.url.startsWith(origin+'/'))return;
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
 return {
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
 callback({cancel:details.url!==localUrl&&details.url!==pathToFileURL(path.join(__dirname,'renderer.js')).href&&!(host&&verifiedOrigin()===host.origin&&(observationRequest(details,host.origin)||playbackRequest(details,host.origin,gate.armed)))});
 });
 session.webRequest.onErrorOccurred(details=>{
  if(/^net::ERR_(?:CERT_|CONNECTION_|SSL_|INTERNET_|NETWORK_|TIMED_OUT|NAME_NOT_RESOLVED|FAILED)/.test(details.error))connectionLost(details);
 });
 session.webRequest.onCompleted(details=>{
  if(details.statusCode>=400&&/\/api\/(?:state|events|command)$/.test(details.url))connectionLost(details);
 });
 register('discover',async()=>{if(deps.simulator)return [deps.simulator.host];scan?.abort();const controller=new AbortController();scan=controller;const remembered=await rememberedTargets(vault.identity()?.origin,{signal:controller.signal});return discover({signal:controller.signal,targets:[...new Set([...broadcastTargets(),...remembered])]});});
 register('remembered',()=>deps.simulator?{origin:deps.simulator.host.origin,simulator:true}:vault.identity());
 register('connect',async address=>{if(activating||remote)throw Error('Activation in progress');const epoch=gate.epoch;const host=await connection.connect(deps.simulator?.host.origin??address);if(!gate.visible||epoch!==gate.epoch)throw Error('Connection cancelled');return host;});
 // Explicit activation; connection-only fallback remains the default.
 register('activate',async(mode)=>{
 if(mode!==undefined&&mode!=='playback')return false;
 const playback=mode==='playback';
 if(activating||remote||connection.busy)return false;
 activating=true;
 try{
 const host=connection.current,epoch=gate.epoch;
 if(!host||!gate.visible)throw Error('Verify a host first');
 const answer=await confirm({type:'warning',message:playback?'Arm scene playback?':'Open lighting observation?',detail:playback&&deps.simulator?'Scene playback changes the loopback simulator.':playback?'Live lighting may change when you select a scene. Editing and takeover remain blocked.':'Read-only integration. Host login is permitted; lighting commands are blocked.',buttons:['Cancel',playback?'Arm playback':'Open observation'],defaultId:0,cancelId:0});
 if(answer.response!==1||epoch!==gate.epoch||!gate.visible||connection.current?.origin!==host.origin||connection.current?.fingerprint!==host.fingerprint)return false;
 await session.closeAllConnections();
 if(epoch!==gate.epoch||!gate.visible)return false;
 const identity=host.origin+'|'+host.fingerprint;
 if(sessionIdentity!==identity){await session.clearStorageData();sessionIdentity=identity;}
 if(epoch!==gate.epoch||!gate.visible)return false;
 // Reinstall the verifier to invalidate cached certificate decisions.
 session.setCertificateVerifyProc(verifyCertificate);
 if(epoch!==gate.epoch||!gate.visible||connection.current?.origin!==host.origin||connection.current?.fingerprint!==host.fingerprint)return false;
 if(playback)gate.arm();
 remote=true;remoteLoadPending=true;
 try{await wc.loadURL(host.origin+'/');return verifiedOrigin()===host.origin;}catch{if(remote){disarm();await local();}return false;}
 }finally{activating=false;}
 });
 register('status',()=>({host:connection.current,armed:gate.armed,remoteEnabled:true}));
 },
 async resume(){gate.resume();},
 async suspend(reason){
  gate.suspend();const refresh=remote||!!connection.current;disarm();
  if(!wc.isDestroyed())wc.stop();
  const closed=session.closeAllConnections();
  try{
   if(refresh&&reason!=='shutdown'&&reason!=='dispose'&&reason!=='renderer-crash'&&!wc.isCrashed())await local();
  }finally{await closed;}
 },
 async dispose(){
  gate.dispose();disarm();connection.dispose();
  for(const channel of handlers)ipcMain.removeHandler(channel);
  session.webRequest.onErrorOccurred(null);
  session.webRequest.onCompleted(null);
  if(!wc.isDestroyed())wc.stop();
  await session.closeAllConnections();
 } // Keep request and certificate hooks fail-closed until the host closes the view.
 };
}
module.exports={entry,preload:path.join(__dirname,'preload.cjs'),create};
