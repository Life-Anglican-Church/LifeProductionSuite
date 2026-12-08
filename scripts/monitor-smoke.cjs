'use strict';

const {app, BrowserWindow, dialog, powerMonitor, safeStorage} = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {createServer} = require('node:http');
const {createServer: createHttpsServer} = require('node:https');
const {createCipheriv, createDecipheriv, randomBytes} = require('node:crypto');
const {WebSocketServer} = require('ws');
const {setTimeout: sleep} = require('node:timers/promises');

const profile = fs.mkdtempSync(join(tmpdir(), 'life-monitor-smoke-'));
app.setPath('userData', profile);
app.commandLine.appendSwitch('disable-gpu');
process.argv.push('--open-suite-connections');
fs.writeFileSync(join(profile, 'connections.json'), JSON.stringify({mode:'monitor'}));

const key = randomBytes(32);
// CI on Linux does not have a user keyring. Hosted Windows uses Electron's real DPAPI.
if (process.platform !== 'win32') {
 safeStorage.isEncryptionAvailable = () => true;
 safeStorage.getSelectedStorageBackend = () => 'test';
 safeStorage.encryptString = value => {
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm',key,iv);
  const bytes = Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),bytes]);
 };
 safeStorage.decryptString = bytes => {
  const decipher = createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
  decipher.setAuthTag(bytes.subarray(12,28));
  return Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString();
 };
}

const prompts = [];
let selectedFile;
dialog.showMessageBox = async (_parent, options) => { prompts.push(options.message); return {response:1}; };
dialog.showOpenDialog = async () => ({canceled:!selectedFile,filePaths:selectedFile?[selectedFile]:[]});

const token = 'ab'.repeat(16);
const lightingSession = 'cd'.repeat(32);
const requests = {show:[],stage:[],switch:[],light:[]};
const servers = [];
let boothAvailable = true, lightingServer, stageServer;
const tls = name => ({
 cert:fs.readFileSync(join(__dirname,name+'-cert.pem')),
 key:fs.readFileSync(join(__dirname,name+'-key.pem'))
});
const primaryTls = tls('../src/preview/fixture');
const alternateTls = tls('alternate');
function json(response, code, body) {
 response.writeHead(code, {'Content-Type':'application/json','Cache-Control':'no-store'});
 response.end(JSON.stringify(body));
}
async function listen(server, port = 0) {
 await new Promise((resolve,reject) => { server.once('error',reject); server.listen(port,'127.0.0.1',resolve); });
 servers.push(server);
 return server.address().port;
}
async function eventually(check, label, timeout = 14000) {
 const deadline = Date.now()+timeout;
 let error;
 while(Date.now()<deadline) {
  try{return await check();}catch(err){error=err;await sleep(90);}
 }
 throw Error(label,{cause:error});
}
async function fixtures() {
 const presenterServer = createServer((req,res)=>{
  requests.show.push([req.method,req.url]);
  const routes = {'/version':{api_version:1},'/v1/playlist/active':{},'/v1/presentation/slide_index':{},'/v1/status/slide':{current:{text:'Live monitor cue'}}};
  json(res,Object.hasOwn(routes,req.url)?200:404,routes[req.url]??{});
 });
 stageServer = new WebSocketServer({server:presenterServer,path:'/stagedisplay'});
 stageServer.on('connection', socket=>{
  let authenticated=false, selected=false;
  socket.on('message',raw=>{
   const data=JSON.parse(raw);
   requests.stage.push(data.acn);
   if(data.acn==='ath'){
    authenticated=data.ptl===610&&data.pwd==='test-stage-only';
    socket.send(JSON.stringify({acn:'ath',ath:authenticated}));
   }else if(authenticated&&data.acn==='asl'){
    selected=true;
    socket.send(JSON.stringify({acn:'asl',ary:[{uid:'main',nme:'LifeSHOW Main Preview'}]}));
   }else if(authenticated&&selected&&data.acn==='fv'&&data.uid==='main'){
    const frame=fs.readFileSync(join(__dirname,'../src/preview/stage.jpg')).toString('base64');
    socket.send(JSON.stringify({RVLiveStream_action:'RVLiveStream_frameData',RVLiveStream_frameData:frame}));
   }
  });
 });
 const presenter=await listen(presenterServer);
 await listen(createServer((req,res)=>{
  requests.switch.push([req.method,req.url]);
  if(!boothAvailable)return json(res,503,{});
  if(req.method!=='GET'||req.url!=='/state'||req.headers.authorization!=='Bearer '+token)return json(res,401,{});
  json(res,200,{state:{inputs:[{id:1,name:'Wide'}],preview:1,program:1,transitioning:false,dsk:false},simulator:false,armed:false,busy:false});
 }),8765);
 lightingServer = createHttpsServer(primaryTls,(req,res)=>{
  requests.light.push([req.method,req.url]);
  if(req.url==='/') {
   res.setHeader('Content-Type','text/html');
   return res.end('<!doctype html><title>Lighting host monitor</title><main>Lighting host monitor</main>');
  }
  if(req.url==='/api/hello')return json(res,200,{service:'lifeac-lighting',name:'Mock lighting'});
  if(req.url==='/api/state')return json(res,req.headers.cookie==='lifeac='+lightingSession?200:401,{});
  if(req.url==='/api/login'&&req.method==='POST'){
   req.resume();
   res.setHeader('Set-Cookie','lifeac='+lightingSession+'; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=43000');
   return json(res,200,{});
  }
  return json(res,404,{});
 });
 const light = await listen(lightingServer);
 return {show:'http://127.0.0.1:'+presenter,light:'https://127.0.0.1:'+light};
}

async function run() {
 const fixturesReady = fixtures();
 const {workspace} = require('../src/main.cjs');
 const [{win,host,shutdown},hosts] = await Promise.all([workspace,fixturesReady]);
 const shell = script => win.webContents.executeJavaScript(script);
 const module = (id,script) => host.entries.get(id).view.webContents.executeJavaScript(script);
 const body = (id,selector,expected) => eventually(async()=>assert.match(await module(id,`document.querySelector(${JSON.stringify(selector)}).textContent`),expected),id+' '+selector);
 assert.equal(await shell('window.workspace.mode()'),'monitor');
 const conn = await eventually(async()=>{
  const window=BrowserWindow.getAllWindows().find(w=>w.getTitle().includes('Connections'));
  assert.ok(window);
  assert.equal(await window.webContents.executeJavaScript('typeof window.connections'),'object');
  return window;
 },'Connections opens automatically after a mode restart');
 const settings = script => conn.webContents.executeJavaScript(script);
 const invoke = (id,action,value) => settings(`window.connections.run(...${JSON.stringify([id,action,value])})`);
 const status = () => settings('window.connections.status()');
 assert.equal((await status()).mode,'monitor');
 const denied=await module('show','typeof window.connections');
 assert.equal(denied,'undefined');

 const result = await invoke('show','configure',{address:hosts.show,stagePassword:'test-stage-only'});
 assert.equal(result.ok,true,result.message);
 await body('show','#current',/Live monitor cue/);
 assert.equal(await module('show','window.lifeShow.arm()'),false);
 assert.equal((await module('show','window.lifeShow.command("/v1/trigger/next","forged")'))[0],0);
 assert.equal(await module('show','window.lifeShow.logo("forged")'),false);
 assert.equal(await module('show','document.getElementById("arm").hidden'),true);
 const bytes = fs.readFileSync(join(profile,'modules','show','show-pairing.enc'));
 assert.ok(!bytes.includes('test-stage-only'));
 await module('show','document.getElementById("preview").click()');
 await eventually(async()=>assert.equal(await module('show','document.querySelector("#stage-image").hidden'),false),'authenticated stage socket delivers an image');
 assert.deepEqual(requests.stage,['ath','asl','fv']);
 await module('show','document.getElementById("preview-stop").click()');

 const invalid = await invoke('switch','configure',{host:'127.0.0.1',code:'ff'.repeat(16)});
 assert.equal(invalid.ok,false);
 selectedFile = join(profile,'remote-settings.json');
 fs.writeFileSync(selectedFile,JSON.stringify({host:'127.0.0.1',code:safeStorage.encryptString(token).toString('base64')}));
 const imported = await invoke('switch','import');
 assert.equal(imported.ok,true,imported.message);
 assert.ok(prompts.includes('Use the pairing for 127.0.0.1?'));
 selectedFile=join(__dirname,'booth-qr.png');
 const qr=await invoke('switch','qr');
 assert.equal(qr.ok,true,qr.message);
 await body('switch','#program',/Wide/);
 assert.equal(await module('switch','window.lifeswitch.command("arm")'),false);
 assert.equal(await module('switch','window.lifeswitch.command("cut")'),false);
 assert.equal(await module('switch','document.getElementById("arm").hidden'),true);
 boothAvailable=false;
 await eventually(async()=>assert.equal((await status()).modules.switch.connected,false),'booth disconnect detected');
 boothAvailable=true;
 await body('switch','#program',/Wide/);

 const light = await invoke('light','configure',{address:hosts.light});
 assert.equal(light.ok,true,light.message);
 await eventually(async()=>assert.equal(await module('light','location.protocol'),'https:'),'lighting remote opens');
 const callLight = (url,data) => module('light',`fetch(${JSON.stringify(url)},${data?JSON.stringify({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}):'{}'}).then(r=>r.status).catch(()=>0)`);
 assert.equal(await callLight('/api/state'),401);
 assert.equal(await module('light','typeof window.lifeLight'),'undefined');
 assert.equal(await callLight('/api/command',{op:'play',sceneId:'Welcome',takeover:false}),0);
 assert.equal(await callLight('/api/login',{name:'demo',password:'fixture-only'}),200);
 assert.equal(await callLight('/api/state'),200);
 await eventually(async()=>assert.equal((await status()).modules.light.authenticated,true),'host sign-in detected');
 assert.ok(prompts.includes('Compare this fingerprint with the lighting host settings.'));
 assert.ok(!JSON.stringify(await status()).includes(token));
 conn.close();
 powerMonitor.emit('lock-screen');
 await eventually(async()=>assert.equal(await module('light','location.protocol'),'file:'),'remote document removed on lock');
 powerMonitor.emit('unlock-screen');
 await eventually(async()=>assert.equal(await module('light','location.protocol'),'https:'),'remembered host reconnects after unlock');
 assert.equal(await callLight('/api/state'),200);
 lightingServer.setSecureContext(alternateTls);
 lightingServer.closeAllConnections();
 if(process.env.LPS_TEST_OS_TRUSTED_PIN==='1'){
  const normallyTrusted=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true,partition:'monitor-pin-test-normal-trust'}});
  try{await normallyTrusted.loadURL(hosts.light);}
  finally{normallyTrusted.destroy();}
 }
 assert.equal(await callLight('/api/state').catch(()=>0),0);
 await eventually(async()=>assert.equal(await module('light','location.protocol'),'file:'),'mismatched certificate displaces remote document');
 lightingServer.setSecureContext(primaryTls);
 lightingServer.closeAllConnections();
 await eventually(async()=>assert.equal(await module('light','location.protocol'),'https:'),'verified lighting reconnect after rotation');
 assert.equal(await callLight('/api/state'),200);
 await shell('window.workspace.connections()');
 const nextDialog=BrowserWindow.getAllWindows().find(w=>w.getTitle().includes('Connections'));
 const call = (id,action) => nextDialog.webContents.executeJavaScript(`window.connections.run(${JSON.stringify(id)},${JSON.stringify(action)})`);
 for(const id of ['show','switch','light'])assert.equal((await call(id,'disconnect')).ok,true);
 const before = requests.show.length+requests.switch.length+requests.light.length;
 await sleep(2100);
 assert.equal(requests.show.length+requests.switch.length+requests.light.length,before);
 assert.deepEqual(requests.switch.filter(([method,url])=>method!=='GET'||url!=='/state'),[]);
 assert.deepEqual(requests.show.filter(([method,url])=>method!=='GET'||url.includes('trigger')),[]);
 assert.deepEqual(requests.light.filter(([method,url])=>method==='POST'&&url!=='/api/login'),[]);
 nextDialog.close();
 await shutdown();
 console.log('Live monitor integration passed with loopback hosts');
}

const watchdog = setTimeout(()=>{
 console.error('Live monitor smoke test exceeded its time limit');
 app.exit(1);
},90000);

run().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>{
 clearTimeout(watchdog);
 stageServer?.close();
 for(const server of servers){server.close();server.closeAllConnections();}
 try{fs.rmSync(profile,{recursive:true,force:true});}catch{}
 app.exit(process.exitCode||0);
});
