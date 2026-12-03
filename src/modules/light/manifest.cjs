'use strict';
const path=require('node:path');
const {createGate}=require('./gate.cjs');
const {createConnection}=require('./connection.cjs');
const {createVault}=require('./vault.cjs');
const {discover}=require('./discovery.cjs');
const {matchesPin,allowRequest}=require('./security.cjs');
const entry=path.join(__dirname,'index.html');
function create({webContents:wc}){
 const {app,ipcMain,dialog,safeStorage}=require('electron');
 const gate=createGate(),session=wc.session,handlers=[];
 const vault=createVault({directory:path.join(app.getPath('userData'),'modules','light'),safeStorage});
 let scan=null,view=null;
 const connection=createConnection({vault,approve:async info=>{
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
 function disarm(){gate.disarm();scan?.abort();connection.cancel();}
 return {
 async mount(v){
 view=v;
 session.setCertificateVerifyProc((request,callback)=>{
 const host=connection.current;
 callback(host&&request.hostname===new URL(host.origin).hostname&&matchesPin(request.certificate.data,host.fingerprint)?0:-2);
 });
 session.webRequest.onBeforeRequest((details,callback)=>{
 const host=connection.current;
 const localUrl=require('node:url').pathToFileURL(entry).href;
 callback({cancel:details.url!==localUrl&&details.url!==require('node:url').pathToFileURL(path.join(__dirname,'renderer.js')).href&&!(host&&gate.visible&&allowRequest(details,host.origin,gate.armed))});
 });
 register('discover',async()=>{scan?.abort();const controller=new AbortController();scan=controller;return discover({signal:controller.signal});});
 register('remembered',()=>vault.identity());
 register('connect',async address=>{const epoch=gate.epoch;const host=await connection.connect(address);if(!gate.visible||epoch!==gate.epoch)throw Error('Connection cancelled');return host;});
 // Remote navigation remains disabled until the lead approves the host policy.
 register('status',()=>({host:connection.current,armed:gate.armed,remoteEnabled:false}));
 },
 async resume(){gate.resume();},
 async suspend(){gate.suspend();disarm();if(!wc.isDestroyed())await local();},
 async dispose(){gate.dispose();disarm();connection.dispose();for(const channel of handlers)ipcMain.removeHandler(channel);session.webRequest.onBeforeRequest(null);session.setCertificateVerifyProc(null);view=null;}
 };
}
module.exports={entry,preload:path.join(__dirname,'preload.cjs'),create};
