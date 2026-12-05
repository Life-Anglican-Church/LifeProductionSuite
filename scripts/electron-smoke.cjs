'use strict';

const {app, dialog, powerMonitor} = require('electron');
const assert = require('node:assert/strict');
const {mkdtempSync, readFileSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {setTimeout: sleep} = require('node:timers/promises');

const profile = mkdtempSync(join(tmpdir(), 'life-suite-smoke-'));
app.setPath('userData', profile);
app.commandLine.appendSwitch('disable-gpu');
const confirmations = [];
// Respond only to the adapter's native confirmation prompts in this test entry.
dialog.showMessageBox = async (_parent, options) => {
 confirmations.push(options.message);
 return {response: 1};
};

const https = require('node:https');
const createServer = https.createServer;
let lightingServer;
https.createServer = (...args) => {
 lightingServer = createServer(...args);
 return lightingServer;
};
const {workspace} = require('../src/main.cjs');
async function eventually(assertion, label) {
 const deadline = Date.now() + 12500;
 while (Date.now() < deadline) {
  try { return await assertion(); }
  catch (error) {
   if (Date.now() >= deadline - 100) throw Error(label, {cause: error});
   await sleep(90);
  }
 }
 throw Error(label);
}

async function run() {
 const {win, host, detached, shutdown} = await workspace;
 const shell = code => win.webContents.executeJavaScript(code);
 const module = (id, code) => host.entries.get(id).view.webContents.executeJavaScript(code);
 const text = (expected, id, selector = '#status') => eventually(async () => {
  assert.match(await module(id, `document.querySelector('${selector}').textContent`), expected);
 }, id + ' status ' + expected);
 const shellCall = (name, ...args) => shell(`window.workspace.${name}(...${JSON.stringify(args)})`);
 const command = (id, selector) => module(id, `document.querySelector(${JSON.stringify(selector)}).click()`);

 await text(/Simulator.*Monitor/, 'show');
 await text(/Simulator.*Monitor/, 'switch');
 await text(/Not connected/, 'light');
 assert.deepEqual([...host.entries.keys()].sort(), ['light', 'show', 'switch']);
 assert.equal(await module('light', 'typeof require + ":" + typeof window.workspace'), 'undefined:undefined');
 assert.equal(await module('show', 'typeof window.lifeLight'), 'undefined');
 assert.equal(await module('show', 'window.lifeShow.arm instanceof Function'), true);
 assert.equal(await module('switch', 'window.lifeswitch.command("cut")'), false);
 const showEntry = host.entries.get('show');
 const videoEntry = host.entries.get('switch');

 await command('show', '#arm');
 await text(/Simulator armed/, 'show');
 await command('show', '[data-command="/v1/trigger/next"]');
 await text(/glad/, 'show', '#current');
 await command('show', '#logo');
 await text(/output not verified/, 'show', '#notice');
 await text(/Monitor/, 'show');
 await command('show', '#preview');
 await eventually(async () => assert.equal(await module('show', 'document.querySelector("#stage-image").hidden'), false), 'simulated stage frame');

 assert.equal(await module('switch', 'window.lifeswitch.command("arm")'), true);
 await text(/LIVE CONTROL/, 'switch');
 assert.equal(await module('switch', 'window.lifeswitch.command("cut")'), true);
 await text(/Lectern/, 'switch', '#program');

 const old = showEntry.bounds.width;
 win.setSize(1100, 720);
 await eventually(() => assert.notEqual(showEntry.bounds.width, old), 'module bounds after resize');
 const layout = await shellCall('load');
 await shellCall('savePreset', 'Sunday preview', layout);
 assert.ok((await shellCall('listPresets')).custom['Sunday preview']);

 for (let i = 0; i < 3; i++) {
  assert.equal(await shellCall('detach', 'switch'), true);
  assert.equal(host.entries.get('switch'), videoEntry);
  assert.equal(host.entries.get('switch').owner, detached.owner('switch'));
  await text(/Monitor/, 'switch');
  const child = detached.owner('switch');
  if (i === 0) child.setBounds({x: 70, y: 80, width: 630, height: 470});
  else assert.equal(child.getNormalBounds().width, 630);
  if (i === 0) {
   win.emit('minimize');
   await text(/Suspended/, 'show');
   await text(/Monitor/, 'switch');
   child.emit('minimize');
   // Minimize availability varies by window manager. Hide also exercises native visibility.
   child.hide();
   await text(/Suspended/, 'switch');
   child.show();
   await text(/Monitor/, 'switch');
   win.emit('restore');
   await text(/Monitor/, 'show');
  }
  if (i === 1) {
   child.close();
   await eventually(() => assert.equal(detached.has('switch'), false), 'close redocks');
  } else assert.equal(await shellCall('dock', 'switch'), false);
  assert.equal(host.entries.get('switch').owner, win);
 }
 await shellCall('save', {...layout, locked: true});
 await assert.rejects(shellCall('detach', 'show'));
 await assert.rejects(shellCall('save', {...layout, locked: true, split: .7}));
 await shellCall('save', layout);

 powerMonitor.emit('lock-screen');
 powerMonitor.emit('suspend');
 await text(/Suspended/, 'show');
 await text(/Suspended/, 'switch');
 powerMonitor.emit('unlock-screen');
 await text(/Suspended/, 'show');
 powerMonitor.emit('resume');
 await text(/Monitor/, 'show');
 await text(/Monitor/, 'switch');

 // Use the real Chromium network stack for login, TLS, observation and uploadData filtering.
 const verify = async () => {
  await module('light', 'document.querySelector("#connect").requestSubmit()');
  await text(/Verified.*Disarmed/, 'light');
 };
 const open = async selector => {
  await command('light', selector);
  await eventually(async () => assert.equal(await module('light', 'location.protocol'), 'https:'), 'lighting HTTPS document');
  await eventually(async () => assert.equal(await module('light', '!!document.querySelector("#login")'), true), 'lighting login loaded');
  assert.equal(await module('light', 'typeof window.lifeLight'), 'undefined');
 };
 const send = data => module('light', `fetch('/api/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(${JSON.stringify(data)})}).then(r=>r.status).catch(()=>0)`);
 const alternate = {
  cert: readFileSync(join(__dirname, 'alternate-cert.pem')),
  key: readFileSync(join(__dirname, 'alternate-key.pem'))
 };
 const expected = {
  cert: readFileSync(join(__dirname, '../src/preview/fixture-cert.pem')),
  key: readFileSync(join(__dirname, '../src/preview/fixture-key.pem'))
 };
 function rotateCertificate(credentials) {
  lightingServer.setSecureContext(credentials);
  lightingServer.closeAllConnections();
 }
 await verify();
 rotateCertificate(alternate);
 await command('light', '#observe');
 await text(/Activation cancelled or unavailable|Not connected/, 'light');
 assert.equal(await module('light', 'location.protocol'), 'file:');
 rotateCertificate(expected);
 await verify();
 await open('#observe');
 const firstOrigin = await module('light', 'location.origin');
 await command('light', '#login');
 await text(/signed in/, 'light', 'output');
 assert.equal(await send({op: 'play', sceneId: 'Welcome', takeover: false}), 0);
 await shellCall('lightConnection');
 await text(/Not connected/, 'light');
 await verify();
 await open('#playback');
 assert.equal(await module('light', 'location.origin'), firstOrigin);
 assert.equal(await send({op: 'play', sceneId: 'Welcome', takeover: true}), 0);
 assert.equal(await send({op: 'master', value: 1.5}), 0);
 assert.equal(await send({op: 'blackout'}), 0);
 assert.equal(await send({op: 'play', sceneId: 'Welcome', takeover: false}), 200);
 assert.equal(await send({op: 'hold'}), 200);
 assert.equal(await send({op: 'master', value: .7}), 200);
 assert.equal(await module('light', "fetch('https://127.0.0.1:1/simulator.css').then(()=>true,()=>false)"), false);
 assert.ok(confirmations.includes('Arm scene playback?'));

 rotateCertificate(alternate);
 await module('light', "fetch('/api/state').then(r=>r.status).catch(()=>0)");
 await eventually(async () => assert.equal(await module('light', 'location.protocol'), 'file:'), 'drop remote document on certificate rotation');
 rotateCertificate(expected);
 await verify();
 await open('#observe');
 powerMonitor.emit('lock-screen');
 await eventually(async () => assert.equal(await module('light', 'location.protocol'), 'file:'), 'remove remote lighting document on lock');
 powerMonitor.emit('unlock-screen');
 await text(/Not connected/, 'light');

 showEntry.view.webContents.forcefullyCrashRenderer();
 await eventually(async () => assert.equal((await shellCall('moduleStatus')).show.phase, 'failed'), 'isolated crash');
 await text(/Monitor/, 'switch');
 await shellCall('retry', 'show');
 await text(/Monitor/, 'show');
 assert.notEqual(host.entries.get('show'), showEntry);

 const persisted = JSON.parse(readFileSync(join(profile, 'detached-positions.json'), 'utf8'));
 assert.equal(persisted.switch.width, 630);
 await shutdown();
 assert.equal(host.entries.size, 0);
 console.log('Electron simulator integration passed');
}

run().catch(error => {
 console.error(error);
 process.exitCode = 1;
}).finally(() => {
 try { rmSync(profile, {recursive: true, force: true}); } catch {}
 app.exit(process.exitCode || 0);
});
