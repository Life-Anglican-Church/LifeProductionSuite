'use strict';

const {createServer} = require('node:https');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {randomUUID, X509Certificate} = require('node:crypto');
const {entry, preload, create} = require('../modules/light/manifest.cjs');
const {inspectHost} = require('../modules/light/security.cjs');

const html = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>LifeLIGHT Simulator</title><link rel="stylesheet" href="/simulator.css"><script src="/simulator.js" defer></script><header><strong>Life<span>LIGHT</span></strong><span>Lighting simulator</span></header><main><button id="login">Sign in as demo operator</button><fieldset disabled><legend>Scenes</legend><div class="scene"><button id="play">Play Welcome</button><button id="hold">Hold</button></div><div class="desk"><label>Global master <input id="master" type="range" min="0" max="1" step=".1" value=".5"></label><output role="status">Signed out</output></div></fieldset></main></html>';
const css = 'body{color-scheme:dark;background:#141923;color:#eef4f7;font:14px system-ui;margin:0}header{background:#1e2532;border-bottom:1px solid #414763;display:flex;align-items:center;gap:10px;justify-content:space-between;padding:8px}header strong{font-size:19px}header strong span{color:#5dd9cf}header>span{font-size:12px;color:#c8c1dc}main{padding:8px}button,input{margin:3px}fieldset{border:1px solid #7455b5;border-radius:7px;margin:8px 0 0;padding:8px}legend{color:#77dcd4;font-weight:650}.desk,.scene{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.desk{margin-top:7px;border-top:1px solid #414763;padding-top:7px}.desk output{color:#e8dfef}button{padding:7px;border:1px solid #7455b5;border-radius:5px}#play{background:#365e65;color:#fff}';
const script = `
 const output=document.querySelector('output'), controls=document.querySelector('fieldset');
 async function post(path, data) {
  const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  if(!response.ok)throw Error('Request rejected');
  return response.json();
 }
 document.querySelector('#login').onclick=async()=>{
  try{await post('/api/login',{role:'demo'});controls.disabled=false;output.textContent='Demo operator signed in';}
  catch{output.textContent='Demo login unavailable';}
 };
 async function command(data){
  try{const state=await post('/api/command',data);output.textContent=state.scene+' · Master '+Math.round(state.master*100)+'%';}
  catch{output.textContent='Command blocked. Return to the connection panel and arm playback.';}
 }
 document.querySelector('#play').onclick=()=>command({op:'play',sceneId:'Welcome',takeover:false});
 document.querySelector('#hold').onclick=()=>command({op:'hold'});
 document.querySelector('#master').onchange=event=>command({op:'master',value:Number(event.target.value)});
`;

async function startLightingSimulator() {
 // This public fixture key authenticates a disposable loopback simulator only.
 const cert = readFileSync(join(__dirname, 'fixture-cert.pem'));
 const key = readFileSync(join(__dirname, 'fixture-key.pem'));
 const fingerprint = new X509Certificate(cert).fingerprint256;
 const cookie = 'demo=' + randomUUID();
 const state = {scene: 'House', master: .5};
 let origin;
 const server = createServer({key, cert}, async (req, res) => {
  function send(status, type, body) {
   res.writeHead(status, {'Content-Type': type, 'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"});
   res.end(body);
  }
  const json = (status, value) => send(status, 'application/json', JSON.stringify(value));
  if (req.headers.host !== new URL(origin).host) return json(403, {});
  if (req.method === 'GET') {
   if (req.url === '/api/hello') return json(200, {service: 'lifeac-lighting', name: 'Lighting simulator'});
   if (req.url === '/') return send(200, 'text/html', html);
   if (req.url === '/simulator.css') return send(200, 'text/css', css);
   if (req.url === '/simulator.js') return send(200, 'text/javascript', script);
   if (req.url === '/api/state' && req.headers.cookie === cookie) return json(200, state);
   return json(404, {});
  }
  if (req.method !== 'POST' || req.headers.origin !== origin || req.headers['content-type'] !== 'application/json') return json(403, {});
  try {
   let body = '';
   for await (const chunk of req) {
    body += chunk;
    if (body.length > 4096) return json(400, {});
   }
   const data = JSON.parse(body);
   if (req.url === '/api/login' && data.role === 'demo') {
    res.setHeader('Set-Cookie', cookie + '; Secure; HttpOnly; SameSite=Strict; Path=/');
    return json(200, {ok: true});
   }
   if (req.url !== '/api/command' || req.headers.cookie !== cookie) return json(403, {});
   if (data.op === 'play' && data.sceneId === 'Welcome' && data.takeover === false) state.scene = 'Welcome';
   else if (data.op === 'hold') state.scene = 'Hold';
   else if (data.op === 'master' && Number.isFinite(data.value) && data.value >= 0 && data.value <= 1) state.master = data.value;
   else return json(403, {});
   return json(200, state);
  } catch { return json(400, {}); }
 });
 await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', resolve);
 });
 origin = 'https://127.0.0.1:' + server.address().port;
 return {
  host: {origin, name: 'Lighting simulator', fingerprint},
  async inspect(address, options) {
   if (address !== origin) throw Error('Select the local lighting simulator');
   const identity = await inspectHost(origin, options);
   if (identity.fingerprint !== fingerprint) throw Error('Simulator certificate mismatch');
   return identity;
  },
  close() { server.close(); server.closeAllConnections(); }
 };
}

function simulatorManifest(simulator) {
 return {entry, preload, create: context => create(context, {simulator, inspect: simulator.inspect})};
}

module.exports = {startLightingSimulator, simulatorManifest};
