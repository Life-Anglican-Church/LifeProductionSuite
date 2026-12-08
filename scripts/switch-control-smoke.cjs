'use strict';

const assert = require('node:assert/strict');
const {app, BrowserWindow, dialog} = require('electron');
const {spawn, execFileSync} = require('node:child_process');
const fs = require('node:fs');
const {tmpdir} = require('node:os');
const {join, resolve} = require('node:path');
const {randomUUID} = require('node:crypto');
const {setTimeout: sleep} = require('node:timers/promises');
const {request} = require('../src/modules/switch/transport.cjs');
const manifest = require('../src/modules/switch/manifest.cjs');
const {ModuleHost} = require('../src/module-host.cjs');

if (!process.env.LIFESWITCH_UPSTREAM) throw Error('Set LIFESWITCH_UPSTREAM to the pinned upstream checkout');
const root = resolve(process.env.LIFESWITCH_UPSTREAM);
assert.equal(execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),
 'bfbec9380164391feafc9e0c5887ec2cb4111e24');
const profile = fs.mkdtempSync(join(tmpdir(),'life-switch-bench-'));
app.setPath('userData',profile);
app.commandLine.appendSwitch('disable-gpu');
app.on('window-all-closed',()=>{});
const address='127.0.0.1',token='ab'.repeat(16);
const competitor=randomUUID();
const config=join(profile,'booth.json');
fs.writeFileSync(config,JSON.stringify({bind:address,port:8765,token,simulator:true}));
let child;
const mutations=[];
let dropCut=false, confirmAnswer=1, heldConfirmation, heldAuto;
dialog.showMessageBox=async()=>{
 if(heldConfirmation){
  heldConfirmation.started.resolve();
  return heldConfirmation.answer.promise;
 }
 return {response:confirmAnswer};
};
async function until(check,label){
 const deadline=Date.now()+12000;
 let error;
 do {try{return await check();}catch(e){error=e;await sleep(80);}}while(Date.now()<deadline);
 throw Error(label,{cause:error});
}
async function startBooth() {
 child=spawn(process.execPath,[join(root,'booth','server.js'),config],{
  env:{...process.env,ELECTRON_RUN_AS_NODE:'1'},stdio:'pipe',windowsHide:true});
 const processRef=child;
 await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('Booth simulator failed to start')),6000);
  processRef.once('error',reject);
  processRef.once('exit',code=>reject(Error('Booth simulator exited '+code)));
  processRef.stdout.on('data',bytes=>{
   if(!bytes.toString().includes('SIMULATOR'))return;
   clearTimeout(timer);resolve();
  });
 });
}
async function stopBooth() {
 if(!child||child.exitCode!==null||child.signalCode!==null)return;
 const exited=new Promise(resolve=>child.once('exit',resolve));
 child.kill();
 await exited;
}
const competing = (action,body) => request(address,token,competitor,action,body);
async function run() {
 await startBooth();
 const window=new BrowserWindow({width:640,height:620});
 const host=new ModuleHost(window,{switch:{...manifest,create:context=>manifest.create(context,{
  supervised:true,storage:{load:()=>({host:address,token})},async request(host,code,id,action,body,options){
   assert.equal(host,address);
   if(action!=='state')mutations.push(action);
   const reply=await request(host,code,id,action,body,options);
   if(action==='auto'&&heldAuto){heldAuto.accepted.resolve();await heldAuto.ack.promise;}
   if(action==='cut'&&dropCut){dropCut=false;throw Error('Fixture lost the acknowledgement');}
   return reply;
  }
 })}});
 const entry=await host.mount('switch');
 const runScript=code=>entry.view.webContents.executeJavaScript(code);
 const control=(...args)=>runScript(`window.lifeswitch.command(...${JSON.stringify(args)})`);
 const state=()=>runScript('window.lifeswitch.snapshot()');
 const show=()=>host.show('switch',{x:0,y:0,width:520,height:570});
 const settle=()=>until(async()=>{
  const snapshot=await state();assert.ok(snapshot.state&&!snapshot.waiting);return snapshot;
 },'booth readback');
 try{
  await show();
  assert.equal((await settle()).armed,false);
  assert.equal(await control('cut'),false);
  confirmAnswer=0;
  assert.equal(await control('arm'),false);
  assert.equal(mutations.length,0);
  confirmAnswer=1;
  heldConfirmation={started:Promise.withResolvers(),answer:Promise.withResolvers()};
  const staleArm=control('arm');
  await heldConfirmation.started.promise;
  await host.hide('switch','sleep');
  heldConfirmation.answer.resolve({response:1});
  assert.equal(await staleArm,false);
  heldConfirmation=undefined;
  assert.equal(mutations.length,0);
  await show();
  await settle();
  assert.equal(await control('arm'),true);
  await settle();
  await assert.rejects(competing('arm',{}));
  assert.equal(await control('preview',3),true);
  assert.equal((await settle()).state.preview,3);
  assert.equal(await control('cut'),true);
  assert.equal((await settle()).state.program,3);
  assert.equal(await control('preview',4),true);
  await settle();
  assert.equal(await control('auto'),true);
  assert.equal((await settle()).state.program,4);
  assert.equal(await control('dsk'),true);
  assert.equal((await settle()).state.dsk,true);

  assert.equal(await control('preview',5),true);
  await settle();
  dropCut=true;
  assert.equal(await control('cut'),false);
  const after=await settle();
  assert.equal(after.state.program,5);
  assert.equal(after.armed,false);
  assert.match(after.message,/unconfirmed/);
  assert.equal(mutations.filter(action=>action==='cut').length,2);
  assert.equal((await competing('arm',{})).ok,true);
  await competing('disarm',{});
  assert.equal(await control('arm'),true);
  await settle();
  assert.equal(await control('preview',6),true);
  await settle();
  heldAuto={accepted:Promise.withResolvers(),ack:Promise.withResolvers()};
  const accepted=control('auto');
  await heldAuto.accepted.promise;
  const locked=host.hide('switch','workstation lock');
  assert.equal(await control('auto'),false);
  assert.equal((await competing('state')).state.program,6);
  heldAuto.ack.resolve();
  assert.equal(await accepted,false);
  await locked;
  heldAuto=undefined;
  assert.equal((await competing('arm',{})).ok,true);
  await competing('disarm',{});
  await show();
  assert.equal((await settle()).armed,false);

  await stopBooth();
  await until(async()=>assert.equal((await state()).state,null),'lost booth state');
  await startBooth();
  assert.equal((await settle()).armed,false);
  assert.equal(await runScript('document.querySelector("#sources").children.length'),8);
  console.log('LifeSWITCH Electron passed against pinned upstream booth simulator');
 }finally{
  await host.dispose();
  window.destroy();
 }
}
const watchdog=setTimeout(()=>{console.error('LifeSWITCH bench exceeded its time limit');child?.kill();app.exit(1);},60000);
app.whenReady().then(run).catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{
 clearTimeout(watchdog);
 await stopBooth();
 try{fs.rmSync(profile,{recursive:true,force:true});}catch{}
 app.exit(process.exitCode||0);
});
