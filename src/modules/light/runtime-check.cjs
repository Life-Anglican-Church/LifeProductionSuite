'use strict';
// Test only: launch this file with Electron, explicitly pointing to isolated reference checkouts.
const {app, BrowserWindow, ipcMain, safeStorage} = require('electron');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const https = require('node:https');
const dgram = require('node:dgram');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {X509Certificate, createCipheriv, createDecipheriv, randomBytes} = require('node:crypto');
const {createVault} = require('./vault.cjs');
const manifest = require('./manifest.cjs');

const required = name => {
 const value = process.env[name];
 if (!value) throw Error('Set ' + name + ' to the directory documented in RUNTIME-VALIDATION.md');
 return path.resolve(value);
};
const root = required('LIFELIGHT_UPSTREAM');
const {ModuleHost} = require(path.join(required('LIFELIGHT_SHARED_SRC'), 'module-host.cjs'));
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'suite-light-runtime-'));
app.setPath('userData', scratch);
app.on('window-all-closed', () => {});
const explicitCert = process.env.LIFELIGHT_TRUSTED_ROTATION_CERT;
const explicitKey = process.env.LIFELIGHT_TRUSTED_ROTATION_KEY;
if (!!explicitCert !== !!explicitKey) throw Error('Provide both the trusted test certificate and its key.');
const encryptionKey = randomBytes(32);
function protectedStorage() {
 if (safeStorage.isEncryptionAvailable() && safeStorage.getSelectedStorageBackend?.() !== 'basic_text') return safeStorage;
 if (process.platform === 'win32') throw Error('Windows protected storage is unavailable to the test user');
 // Linux CI may have no keyring. Keep the real vault and exercise its encryption interface.
 return {
  isEncryptionAvailable: () => true,
  encryptString(value) {
   const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', encryptionKey, iv);
   const bytes = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
   return Buffer.concat([iv, cipher.getAuthTag(), bytes]);
  },
  decryptString(bytes) {
   const decipher = createDecipheriv('aes-256-gcm', encryptionKey, bytes.subarray(0, 12));
   decipher.setAuthTag(bytes.subarray(12, 28));
   return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString();
  }
 };
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, label) {
 for (let i=0;i<60;i++) {
  try { if (await check()) return; } catch {}
  await wait(100);
 }
 throw Error('Timed out: ' + label);
}
function identity(dir, suffix) {
 const cert = path.join(dir, suffix + '.cer'), key = path.join(dir, suffix + '.key');
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','2','-subj','/CN=127.0.0.1',
  '-addext','subjectAltName=IP:127.0.0.1','-keyout',key,'-out',cert],{stdio:'ignore'});
 return {cert, key, fingerprint:new X509Certificate(fs.readFileSync(cert)).fingerprint256};
}

async function certificateRotation(modules, bounds, dir) {
 const first = identity(dir,'rotation-first');
 const second = explicitCert ? {cert:explicitCert,key:explicitKey,fingerprint:new X509Certificate(fs.readFileSync(explicitCert)).fingerprint256}
  : identity(dir,'rotation-second');
 const material = pair => ({key:fs.readFileSync(pair.key),cert:fs.readFileSync(pair.cert)});
 const requests = [];
 const server = https.createServer(material(first), (req,res) => {
  const presenting = new X509Certificate(req.socket.getCertificate().raw).fingerprint256;
  requests.push({pathname:req.url, presenting, authenticated:/session-cookie/.test(req.headers.cookie ?? '')});
  if (req.url === '/api/hello') {
   res.writeHead(200,{'content-type':'application/json'});
   res.end(JSON.stringify({service:'lifeac-lighting',name:'Rotation fixture',version:'0.8.2'}));
  } else {
   res.writeHead(200,{'content-type':'text/html','cache-control':'no-store'});
   res.end('<!doctype html><title>Disposable certificate rotation host</title>');
  }
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const address = 'https://127.0.0.1:'+server.address().port;
 const entry = await modules.mount('light');
 const wc = entry.view.webContents;
 const script = code => wc.executeJavaScript(code,true);
 const connect = async () => {
  await script(`window.lifeLight.connect(${JSON.stringify(address)})`);
  await script('void window.lifeLight.activate().catch(()=>{})');
  await until(()=>wc.getURL()===address+'/' && requests.some(req=>req.pathname==='/'),'rotation host navigation');
 };
 try {
  await modules.show('light',bounds);
  await connect();
  await wc.session.cookies.set({url:address,name:'lifeac',value:'session-cookie',secure:true,httpOnly:true});
  await script("fetch('/api/state').then(r=>r.text())");
  assert.equal(requests.some(req=>req.presenting===first.fingerprint && req.authenticated),true);
  server.setSecureContext(material(second));
  await until(()=>entry.adapter.verifiedOrigin()===null,'active connection disarmed on rotation');
  await until(()=>wc.getURL()===pathToFileURL(manifest.entry).href,'return to connection after rotation');
  assert.ok(requests.some(req=>req.pathname==='/api/hello' && req.presenting===second.fingerprint));
  assert.equal(requests.some(req=>req.presenting===second.fingerprint && req.authenticated),false);
  if (explicitCert) {
   const unpinned = new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true,partition:'os-trust-baseline'}});
   try {await unpinned.loadURL(address);}
   finally {unpinned.destroy();}
   console.log('PASS: OS trust accepts the replacement fixture independently of the adapter');
  }
  await connect();
  await script("fetch('/api/state').then(r=>r.text())");
  assert.equal(requests.some(req=>req.pathname==='/api/state' && req.presenting===second.fingerprint),true);
  assert.equal(requests.some(req=>req.presenting===second.fingerprint && req.authenticated),false);
  assert.deepEqual(await wc.session.cookies.get({url:address,name:'lifeac'}),[]);
  console.log('PASS: same-origin certificate rotation, verification of fresh certificate, active-pool disarm, cookie isolation');
 } finally {
  try {await modules.remove('light');}
  finally {server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
 }
}

async function run() {
 const [{createApp},{SimTransport}] = await Promise.all(['server','transport'].map(name =>
  import(pathToFileURL(path.join(root,'src',name+'.mjs')).href)));
 const dir = path.join(scratch,'mock-light');
 fs.mkdirSync(dir);
 const password = 'runtime-test-only';
 const pair = identity(dir,'lan.pfx');
 execFileSync('openssl',['pkcs12','-export','-inkey',pair.key,'-in',pair.cert,'-out',path.join(dir,'lan.pfx'),
  '-passout','pass:'+password],{stdio:'ignore'});
 const host = await createApp({root, dataDir:dir, transport:new SimTransport(), testing:true, testLan:{password}});
 const origin = new URL(host.lanURL()).origin;
 assert.equal(new URL(origin).hostname,'127.0.0.1');
 const window = new BrowserWindow({show:true,width:1200,height:850});
 let answer = 1, prompts = 0;
 const storage=protectedStorage();
 const registration = {...manifest,create:config => manifest.create(config, {
  electron:{app,ipcMain,safeStorage:storage,dialog:{async showMessageBox(){prompts++;return {response:answer};}}},
  discoveryTargets:()=>['127.0.0.1']
 })};
 const placeholder = path.join(scratch,'other-module.html');
 fs.writeFileSync(placeholder,'<!doctype html><title>Disposable other suite module</title>');
 const modules = new ModuleHost(window,{light:registration,fixture:{
  entry:placeholder,create:()=>({mount(){},resume(){},suspend(){},dispose(){}})
 }});
 const entry = await modules.mount('light');
 const wc = entry.view.webContents;
 const script = code => wc.executeJavaScript(code,true);
 const local = pathToFileURL(manifest.entry).href;
 const ctl = (name, value) => script(`window.lifeLight[${JSON.stringify(name)}](${JSON.stringify(value)})`);
 const url = () => wc.getURL();
 const bounds = {x:0,y:0,width:1200,height:850};

 try {
  const scenes = host.store.show.scenes.filter(scene=>!scene.unsupported);
  await host.engine.arm(scenes[0].id,true);
  const bootstrap = await fetch(new URL('/api/bootstrap',host.url),{method:'POST',headers:{
   origin:new URL(host.url).origin,'content-type':'application/json'
  },body:JSON.stringify({token:host.bootstrap})});
  const cookie = bootstrap.headers.get('set-cookie').split(';')[0];
  const state = await bootstrap.json();
  const credentials={name:'RuntimeOperator',password:'DisposablePa55word'};
  const admin = async command => {
   const response=await fetch(new URL('/api/command',host.url),{method:'POST',headers:{origin:new URL(host.url).origin,
    cookie,'x-csrf':state.csrf,'content-type':'application/json'},body:JSON.stringify(command)});
   assert.equal(response.status,200,await response.text());
  };
  await admin({op:'adminUnlock',pin:'5433'});
  await admin({op:'setUser',...credentials,role:'operator'});
  const ownerPreview = {op:'preview',clientId:'other-editor'};
  assert.ok(Array.isArray(scenes) && scenes.length>1);
  await modules.show('light',bounds);
  assert.equal(url(),local);
  assert.equal(await script('typeof window.lifeLight.connect'), 'function');
  answer=0;
  await assert.rejects(ctl('connect',origin),/declined/i);
  answer=1;
  await ctl('connect',origin);
  const discovery = dgram.createSocket('udp4');
  try {
   const bound = new Promise((resolve,reject)=>{discovery.once('error',reject);discovery.bind(47833,'127.0.0.1',resolve);});
   await bound;
   discovery.on('message',(message,peer)=>{
    if (JSON.parse(message).service!=='lifeac-discover') return;
    discovery.send(Buffer.from(JSON.stringify({service:'lifeac-lighting',url:origin+'/',name:'Mock desk'})),peer.port,peer.address);
   });
   assert.equal((await ctl('discover')).some(result=>result.origin===origin),true);
  } finally { discovery.close(); }
  await script('void window.lifeLight.activate().catch(()=>{})');
  await until(()=>url().startsWith(origin+'/'),'embedded verified HTTPS navigation');
  assert.equal(await script('typeof window.lifeLight'), 'undefined');
  await until(()=>script("document.querySelector('#login')?.hidden === false"),'upstream login form');
  await script(`(() => {
   const form=document.querySelector('#login-form');
   form.elements.name.value=${JSON.stringify(credentials.name)};
   form.elements.password.value=${JSON.stringify(credentials.password)};
   form.requestSubmit();
  })()`);
  await until(()=>script("fetch('/api/state').then(r=>r.status===200)"),'real upstream authentication');
  const vault=createVault({directory:path.join(scratch,'modules','light'),safeStorage:storage});
  await until(()=>!!vault.savedSession({origin,fingerprint:pair.fingerprint}),'encrypted upstream session saved');
  const command = body => script(`(async () => {
   const state=await fetch('/api/state').then(r=>r.json());
   try{
    const response=await fetch('/api/command',{method:'POST',headers:{'content-type':'application/json','x-csrf':state.csrf},
      body:JSON.stringify({...JSON.parse(${JSON.stringify(JSON.stringify(body))}),clientId:'runtime-test',editing:false,compact:true,revision:state.show.revision})});
    return response.status;
   } catch{return 'blocked';}
  })()`);
  assert.equal(await command({op:'play',sceneId:scenes[1].id,takeover:false}),'blocked');
  assert.equal(host.engine.sceneId,scenes[0].id);
  const other = await modules.mount('fixture');
  await modules.hide('light','switch module');
  await modules.show('fixture',bounds);
  assert.equal(other.view.getVisible(),true);
  assert.equal(url(),local);
  assert.equal(entry.adapter.verifiedOrigin(),null);
  await modules.hide('fixture','return to lighting');
  await modules.show('light',bounds);
  const before = prompts;
  await ctl('connect',origin);
  assert.equal(prompts,before);
  await script("void window.lifeLight.activate('playback').catch(()=>{})");
  await until(()=>url().startsWith(origin+'/') && script("fetch('/api/state').then(r=>r.status===200)"),'armed navigation with retained login');
  await until(()=>script(`Array.from(document.querySelectorAll('[data-play]')).some(el=>el.dataset.play===${JSON.stringify(scenes[1].id)})`),
   'upstream scene buttons');
  await script(`Array.from(document.querySelectorAll('[data-play]')).find(el=>el.dataset.play===${JSON.stringify(scenes[1].id)}).click()`);
  await until(()=>host.engine.sceneId===scenes[1].id,'upstream scene click');
  await script("(() => {const el=document.querySelector('#master');el.value=64;el.dispatchEvent(new Event('input'));})()");
  await until(()=>Math.round(host.engine.master*100)===64,'upstream master slider');
  assert.equal(await command({op:'hold'}),200);
  assert.equal(await command({op:'serviceDim',enabled:true}),200);
  assert.equal(host.engine.serviceEnabled,true);
  assert.equal(await command({op:'midiMute',enabled:true}),200);
  assert.equal(host.engine.cueMuted,true);
  const fixture = host.store.show.fixtures.find(f=>f.universe===1 && f.profileId==='profile-1');
  assert.equal(await command({op:'manualBatch',changes:[{fixtureId:fixture.id,offset:0,value:100}]}),200);
  assert.equal(host.engine.overrides.has(fixture.address-1),true);
  assert.equal(await command({op:'manualAdjust',fixtureId:fixture.id,offset:0,value:104}),200);
  assert.equal(host.engine.overrides.get(fixture.address-1),104);
  assert.equal(await command({op:'manualAdjust',fixtureId:fixture.id,offset:0,value:70000}),'blocked');
  assert.equal(host.engine.overrides.get(fixture.address-1),104);
  assert.equal(await command({op:'releaseOverrides',fixtureIds:[fixture.id]}),200);
  assert.equal(host.engine.overrides.has(fixture.address-1),false);
  assert.equal(await command({op:'darkOutput'}),200);
  assert.equal(host.engine.dark,true);
  assert.equal(await command({op:'blackout'}),200);
  assert.equal(await command({op:'play',sceneId:scenes[1].id,takeover:false}),200);

  for (const body of [
   {op:'play',sceneId:scenes[0].id,takeover:true},{op:'preview'},{op:'previewHeartbeat'},{op:'previewFrame'},
   {op:'adjust'},{op:'cancelPreview'},{op:'saveScene'},{op:'arm',approved:true},{op:'release'},
   {op:'serviceMuteFixtures',fixtureIds:[]},{op:'manualBatch',changes:[]}
  ]) {
   assert.equal(await command(body),'blocked');
  }
  assert.equal(await script("fetch('https://127.0.0.1:1/nope').then(()=>false,()=>true)"),true);
  assert.equal(await script("fetch('/api/command',{method:'POST',headers:{'content-type':'application/json'},body:'{\"op\":\"hold\"}'}).then(r=>r.status)"),403);
  await script("window.open('https://127.0.0.1:1/')");
  assert.equal(BrowserWindow.getAllWindows().length,1);
  await admin(ownerPreview);
  assert.ok(host.engine.preview);
  assert.equal(await command({op:'play',sceneId:scenes[0].id,takeover:false}),409);
  assert.equal(await command({op:'cancelPreview'}),'blocked');
  console.log('PASS: authenticated upstream playback, operator controls and preview ownership restrictions');
  wc.forcefullyCrashRenderer();
  await until(()=>entry.failed,'renderer crash detected');
  console.log('PASS: renderer crash was isolated');
  assert.equal(entry.adapter.verifiedOrigin(),null);
  await modules.remove('light');
  console.log('PASS: crashed adapter disposed');
  assert.equal(host.engine.sceneId,scenes[1].id);
  assert.ok(host.engine.preview,'closing the suite adapter must not cancel the other editor');
  await admin({op:'cancelPreview',clientId:'other-editor'});
  console.log('PASS: other editor retained preview ownership through suite crash and disposal');
  const next=await modules.mount('light');
  console.log('PASS: renderer remounted');
  assert.equal(next.view.webContents.getURL(),local);
  assert.equal(next.adapter.verifiedOrigin(),null);
  await modules.show('light',bounds);
  const remounted=code=>next.view.webContents.executeJavaScript(code,true);
  await remounted(`window.lifeLight.connect(${JSON.stringify(origin)})`);
  await remounted('void window.lifeLight.activate().catch(()=>{})');
  await until(()=>remounted("fetch('/api/state').then(r=>r.status===200)"),'same identity remount restores encrypted login');
  console.log('PASS: encrypted login restored after remount');
  await until(()=>remounted("Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='Connection settings')"),'visible return to connection');
  await remounted("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Connection settings').click()");
  await until(()=>next.view.webContents.getURL()===local,'return button disarms and returns to connection');
  console.log('PASS: embedded connection shortcut returns to setup');
  await modules.remove('light');
  await certificateRotation(modules,bounds,dir);
  console.log('PASS: real Electron',process.versions.electron,process.platform,
   'local entry, loopback UDP discovery, trust/decline, upstream login and cookies, command interception, scene, master, hold, suspension, crash and remount');
 } finally {
  await modules.dispose();
  window.destroy();
  await host.close();
 }
}

const watchdog=setTimeout(()=>{console.error('LifeLIGHT runtime harness exceeded its time limit');app.exit(1);},90000);
app.whenReady().then(run).catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>{
 clearTimeout(watchdog);
 try{fs.rmSync(scratch,{recursive:true,force:true});}catch{}
 app.exit(process.exitCode||0);
});
