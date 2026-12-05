'use strict';
const path=require('node:path');
const {createGate}=require('./gate.cjs');
const {createConnection}=require('./connection.cjs');
const {createVault}=require('./vault.cjs');
const {discover,broadcastTargets,rememberedTargets}=require('./discovery.cjs');
const {matchesPin}=require('./security.cjs');
const {observationRequest}=require('./observation.cjs');
const {playbackRequest}=require('./playback.cjs');
const entry=path.join(__dirname,'index.html');
function create({webContents:wc},dependencies={}){
 const {app,ipcMain,dialog,safeStorage}=dependencies.electron??require('electron');
 const gate=createGate(),session=wc.session,handlers=[];
 const vault=(dependencies.createVault??createVault)({directory:path.join(app.getPath('userData'),'modules','light'),safeStorage});
 let scan=null,view=null,remote=false,activating=false,sessionIdentity=null;
 const verifiedOrigin=()=>remote&&gate.visible?connection.current?.origin??null:null;
 const connection=(dependencies.createConnection??createConnection)({vault,approve:async info=>{
 const result=await dialog.showMessageBox({type:'warning',title:'Verify lighting host',message:'Compare this fingerprint with the lighting host settings.',detail:info.origin+'\n'+info.fingerprint,buttons:['Cancel','Trust matching certificate'],defaultId:0,cancelId:0});
 return result.response===1;
 }});
 function register(name,fn){
 const channel='light:'+name;
 ipcMain.handle(channel,async(event,...args)=>{
 if(event.sender!==wc||event.senderFrame!==wc.mainFrame||wc.getURL()!==require('node:url').pathToFileURL(entry).href||(name!=='remembered'&&!gate.visible))throw Error('Lighting request denied');
 return fn(...args);
 });handlers.push(channel);
 }
 async function local(){if(!wc.isDestroyed())await wc.loadFile(entry);}
 function disarm(){remote=false;gate.disarm();scan?.abort();connection.cancel();}
 function rendererFailed(){gate.suspend();disarm();void session.closeAllConnections().catch(()=>{});}
 function verifyCertificate(request,callback){
 const host=connection.current;
 callback(host&&verifiedOrigin()===host.origin&&request.hostname===new URL(host.origin).hostname.replace(/^\[|\]$/g,'')&&matchesPin(request.certificate?.data,host.fingerprint)?0:-2);
 }
 return {
 verifiedOrigin,
 async mount(v){
 if(view)return;
 view=v;
 wc.on?.('render-process-gone',rendererFailed);
 session.setCertificateVerifyProc(verifyCertificate);
 session.webRequest.onBeforeRequest((details,callback)=>{
 const host=connection.current;
 const localUrl=require('node:url').pathToFileURL(entry).href;
 callback({cancel:details.url!==localUrl&&details.url!==require('node:url').pathToFileURL(path.join(__dirname,'renderer.js')).href&&!(host&&verifiedOrigin()===host.origin&&(observationRequest(details,host.origin)||playbackRequest(details,host.origin,gate.armed)))});
 });
 register('discover',async()=>{scan?.abort();const controller=new AbortController();scan=controller;const remembered=await rememberedTargets(vault.identity()?.origin,{signal:controller.signal});return discover({signal:controller.signal,targets:[...new Set([...broadcastTargets(),...remembered])]});});
 register('remembered',()=>vault.identity());
 register('connect',async address=>{if(activating||remote)throw Error('Activation in progress');const epoch=gate.epoch;const host=await connection.connect(address);if(!gate.visible||epoch!==gate.epoch)throw Error('Connection cancelled');return host;});
 // Explicit activation; connection-only fallback remains the default.
 register('activate',async(mode)=>{
 if(mode!==undefined&&mode!=='playback')return false;
 const playback=mode==='playback';
 if(activating||remote||connection.busy)return false;
 activating=true;
 try{
 const host=connection.current,epoch=gate.epoch;
 if(!host||!gate.visible)throw Error('Verify a host first');
 const answer=await dialog.showMessageBox({type:'warning',message:playback?'Arm scene playback?':'Open lighting observation?',detail:playback?'Live lighting may change when you select a scene. Editing and takeover remain blocked.':'Read-only integration. Host login is permitted; lighting commands are blocked.',buttons:['Cancel',playback?'Arm playback':'Open observation'],defaultId:0,cancelId:0});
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
 remote=true;
 try{await wc.loadURL(host.origin+'/');return verifiedOrigin()===host.origin;}catch{disarm();await local();return false;}
 }finally{activating=false;}
 });
 register('status',()=>({host:connection.current,armed:gate.armed,remoteEnabled:true}));
 },
 async resume(){gate.resume();},
 async suspend(){gate.suspend();disarm();try{if(!wc.isDestroyed()){wc.stop();await local();}}finally{await session.closeAllConnections();}},
 async dispose(){wc.removeListener?.('render-process-gone',rendererFailed);gate.dispose();disarm();connection.dispose();for(const channel of handlers)ipcMain.removeHandler(channel);try{if(!wc.isDestroyed()){wc.stop();await local();}}finally{await session.closeAllConnections();view=null;} // Retain deny-by-default hooks until the dedicated session is remounted.
 }
 };
}
module.exports={entry,preload:path.join(__dirname,'preload.cjs'),create};
