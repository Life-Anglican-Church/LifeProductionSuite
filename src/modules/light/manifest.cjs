'use strict';
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {createGate} = require('./gate.cjs');
const {createConnection} = require('./connection.cjs');
const {createVault} = require('./vault.cjs');
const {discover, broadcastTargets, rememberedTargets} = require('./discovery.cjs');
const {inspectHost, matchesPin} = require('./security.cjs');
const {observationRequest} = require('./observation.cjs');
const {playbackRequest} = require('./playback.cjs');
const {installPresentation} = require('./presentation.cjs');

const entry = path.join(__dirname, 'index.html');
const localUrl = pathToFileURL(entry).href;
const scriptUrl = pathToFileURL(path.join(__dirname, 'renderer.js')).href;
const localAssets = new Set([localUrl, scriptUrl]);
const compatible = host => host?.version === '0.8.2';

function create({webContents: wc}, dependencies = {}) {
 const {app, ipcMain, dialog, safeStorage} = dependencies.electron ?? require('electron');
 const gate = createGate(), session = wc.session, handlers = [];
 const acceptedPosts = new Map();
 const vault = (dependencies.createVault ?? createVault)({
  directory: path.join(app.getPath('userData'), 'modules', 'light'), safeStorage
 });
 const probe = dependencies.inspectHost ?? inspectHost;
 const discoveryTargets = dependencies.discoveryTargets ?? broadcastTargets;
 const connection = (dependencies.createConnection ?? createConnection)({
  inspect: probe, vault, approve: async info => {
   const result = await dialog.showMessageBox({
    type: 'warning', title: 'Verify lighting host',
    message: 'Compare this fingerprint with the lighting host settings.',
    detail: info.origin + '\n' + info.fingerprint,
    buttons: ['Cancel','Trust matching certificate'], defaultId: 0, cancelId: 0
   });
   return result.response === 1;
  }
 });
 let scan, view, remote = false, activating = false, disposed = false;
 let sessionIdentity = vault.browserIdentity?.();
 let healthTimer, healthCheck, activationCheck;
 let disconnectReason = '';
 let leaving;

 const verifiedOrigin = () => remote && gate.visible ? connection.current?.origin ?? null : null;
 const belongs = details => wc.id === undefined || details.webContentsId === wc.id;
 const register = (name, run) => {
  const channel = 'light:' + name;
  ipcMain.handle(channel, async (event, ...args) => {
   if (disposed || event.sender !== wc || event.senderFrame !== wc.mainFrame ||
       wc.getURL() !== localUrl || (!['remembered','status'].includes(name) && !gate.visible)) throw Error('Lighting request denied');
   return run(...args);
  });
  handlers.push(channel);
 };

 function disarm() {
  remote = false;
  gate.disarm();
  acceptedPosts.clear();
  clearInterval(healthTimer);
  healthCheck?.abort();
  activationCheck?.abort();
  scan?.abort();
  connection.cancel();
 }

 async function local() {
  if (wc.isDestroyed()) return;
  wc.stop();
  await wc.loadFile(entry);
 }

 function leave(reason, reload = true) {
  disarm();
  disconnectReason = reason;
  if (leaving) return leaving;
  leaving = (async () => {
   try {
    if (reload) await local();
    else if (!wc.isDestroyed()) wc.stop();
   }
   finally { await session.closeAllConnections(); }
  })().finally(() => { leaving = undefined; });
  return leaving;
 }

 function rendererFailed() {
  gate.suspend();
  void leave('The lighting window closed unexpectedly. Reopen it to reconnect.', false).catch(() => {});
 }

 function verifyCertificate(request, callback) {
  const host = connection.current;
  const expected = host && verifiedOrigin() === host.origin &&
   request.hostname === new URL(host.origin).hostname.replace(/^\[|\]$/g, '');
  const valid = expected && matchesPin(request.certificate?.data, host.fingerprint);
  callback(valid ? 0 : -2);
  if (expected && !valid) {
   void leave('The lighting certificate changed or could not be verified. Verify the host again.').catch(() => {});
  }
 }

 function checkHealth(host, epoch) {
  if (healthCheck || verifiedOrigin() !== host.origin || epoch !== gate.epoch) return;
  const controller = new AbortController();
  healthCheck = controller;
  void probe(host.origin, {signal: controller.signal, timeout: 3000}).then(info => {
   if (info.origin !== host.origin || info.fingerprint !== host.fingerprint || info.version !== host.version) throw Error('Certificate changed');
  }).catch(() => {
   if (!controller.signal.aborted && gate.epoch === epoch) {
    void leave('Connection interrupted or certificate changed. Verify the host to reconnect.').catch(() => {});
   }
  }).finally(() => { if (healthCheck === controller) healthCheck = undefined; });
 }

 function beforeRequest(details, callback) {
  let allow = false;
  try {
   if (!disposed && belongs(details)) {
    if (remote && details.url === localUrl && details.resourceType === 'mainFrame') {
     disarm();
     disconnectReason = 'Returned to connection settings. Lighting controls are disarmed.';
     void session.closeAllConnections().catch(() => {});
    }
    const origin = verifiedOrigin();
    allow = (!origin && localAssets.has(details.url) && details.method === 'GET') ||
     Boolean(origin && (observationRequest(details, origin) || playbackRequest(details, origin, gate.armed)));
    if (allow && details.method === 'POST' && details.id !== undefined) {
     if (acceptedPosts.size >= 128) allow = false;
     else acceptedPosts.set(details.id, gate.epoch);
    }
   }
  } catch { allow = false; }
  callback({cancel: !allow});
 }

 function beforeHeaders(details, callback) {
  const origin = verifiedOrigin();
  if (details.method !== 'POST') return callback({cancel: disposed || !belongs(details) ||
   !(!origin && localAssets.has(details.url) || origin && observationRequest(details, origin))});
  const epoch = acceptedPosts.get(details.id);
  acceptedPosts.delete(details.id);
  callback({cancel: disposed || !belongs(details) || !origin || epoch !== gate.epoch ||
   (details.url !== origin + '/api/login' && (details.url !== origin + '/api/command' || !gate.armed))});
 }

 function discard(details) { acceptedPosts.delete(details.id); }
 function networkError(details) {
  discard(details);
  const origin = verifiedOrigin();
  if (!origin || !belongs(details) || !/^net::ERR_(?:CONNECTION_.*|NETWORK_CHANGED|INTERNET_DISCONNECTED|ADDRESS_UNREACHABLE|TIMED_OUT|SSL_PROTOCOL_ERROR)$/.test(details.error ?? '')) return;
  let target;
  try { target = new URL(details.url); } catch { return; }
  if (target.origin === origin && ['/','/api/state','/api/events','/api/command'].includes(target.pathname)) {
   void leave('Connection interrupted. Verify the host to reconnect.').catch(() => {});
  }
 }
 function input(event, key) {
  if (remote && key.type === 'keyDown' && !key.isAutoRepeat && key.control && key.shift && String(key.key).toLowerCase() === 'l') {
   event.preventDefault();
   void leave('Returned to connection settings. Lighting controls are disarmed.').catch(() => {});
  }
 }

 return {
  verifiedOrigin,
  async mount(v) {
   if (disposed || view) return;
   view = v;
   wc.on('render-process-gone', rendererFailed);
   wc.on('before-input-event', input);
   session.setCertificateVerifyProc(verifyCertificate);
   session.webRequest.onBeforeRequest(beforeRequest);
   session.webRequest.onBeforeSendHeaders?.(beforeHeaders);
   session.webRequest.onErrorOccurred?.(networkError);
   session.webRequest.onCompleted?.(discard);
   register('discover', async () => {
    scan?.abort();
    const controller = new AbortController();
    scan = controller;
    try {
     const remembered = await rememberedTargets(vault.identity()?.origin, {signal:controller.signal});
     return await discover({signal:controller.signal, targets:[...new Set([...discoveryTargets(), ...remembered])]});
    } finally { if (scan === controller) scan = undefined; }
   });
   register('remembered', () => vault.identity());
   register('connect', async address => {
    if (activating || remote || leaving) throw Error('Wait for the window to finish switching');
    const epoch = gate.epoch;
    const host = await connection.connect(address);
    if (!gate.visible || epoch !== gate.epoch) throw Error('Connection cancelled');
    disconnectReason = '';
    return host;
   });
   register('status', () => ({host:connection.current, armed:gate.armed, reason:disconnectReason}));
   register('activate', async mode => {
    if (mode !== undefined && mode !== 'playback' || activating || remote || connection.busy || leaving) return false;
    activating = true;
    const host = connection.current, epoch = gate.epoch;
    const current = () => gate.visible && epoch === gate.epoch &&
     connection.current?.origin === host?.origin && connection.current?.fingerprint === host?.fingerprint;
    try {
     if (!host || !current()) throw Error('Verify a host first');
     const playback = mode === 'playback';
     if (playback && !compatible(host)) {
      disconnectReason = 'This host version supports observation only in the suite adapter.';
      return false;
     }
     const answer = await dialog.showMessageBox({
      type:'warning', message:playback ? 'Arm lighting controls?' : 'Open lighting observation?',
      detail:playback ? 'Scene, fixture and intensity controls can change live output. Editing and takeover are disabled.' :
       'Sign in to monitor the lighting desk. Output controls are disabled.',
      buttons:['Cancel', playback ? 'Arm lighting' : 'Open observation'], defaultId:0, cancelId:0
     });
     if (answer.response !== 1 || !current()) return false;
     activationCheck = new AbortController();
     const fresh = await probe(host.origin, {signal:activationCheck.signal});
     if (!current()) return false;
     if (fresh.fingerprint !== host.fingerprint || fresh.origin !== host.origin || fresh.version !== host.version) {
      throw Error('The lighting host identity or version changed. Verify it again.');
     }
     await session.closeAllConnections();
     if (!current()) return false;
     const identity = host.origin + '|' + host.fingerprint;
     if (sessionIdentity !== identity) {
      await session.clearStorageData();
      await session.clearCache?.();
      await session.clearAuthCache?.();
      if (!current()) return false;
      sessionIdentity = identity;
      try { vault.setBrowserIdentity?.(identity); } catch { /* The setting is retained only for this session. */ }
     }
     session.setCertificateVerifyProc(verifyCertificate);
     if (!current()) return false;
     if (playback) gate.arm();
     remote = true;
     await wc.loadURL(host.origin + '/');
     if (!current() || verifiedOrigin() !== host.origin) return false;
     await installPresentation(wc, playback);
     if (!current()) return false;
     healthTimer = setInterval(() => checkHealth(host, epoch), 3000);
     healthTimer.unref?.();
     return true;
    } catch (error) {
     if (current()) await leave(error.message || 'Host connection failed. Reconnect to continue.').catch(() => {});
     return false;
    } finally { activating = false; activationCheck = undefined; }
   });
  },
  deactivate() { gate.suspend(); disarm(); },
  async resume() { gate.resume(); },
  async suspend() { gate.suspend(); await leave('Module suspended. Lighting controls are disarmed.'); },
  async dispose() {
   if (disposed) return;
   disposed = true;
   gate.dispose();
   connection.dispose();
   wc.removeListener('render-process-gone', rendererFailed);
   wc.removeListener('before-input-event', input);
   for (const channel of handlers.splice(0)) ipcMain.removeHandler(channel);
   try { await leave('Module closed.', false); }
   finally {
    // The persistent partition remains closed to traffic until the next adapter installs its own handlers.
    session.setCertificateVerifyProc((_request, callback) => callback(-2));
    session.webRequest.onBeforeRequest((_details, callback) => callback({cancel:true}));
    session.webRequest.onBeforeSendHeaders?.((_details, callback) => callback({cancel:true}));
    session.webRequest.onErrorOccurred?.(null);
    session.webRequest.onCompleted?.(null);
    view = undefined;
   }
  }
 };
}

module.exports = {entry, preload:path.join(__dirname,'preload.cjs'), create};
