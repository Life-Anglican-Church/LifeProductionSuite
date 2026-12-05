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
const localAssets = new Set([localUrl, pathToFileURL(path.join(__dirname, 'renderer.js')).href]);
const returnPath = '/.suite-light-connection';

function create({webContents: wc, owner}, dependencies = {}) {
 const {app, ipcMain, dialog, safeStorage} = dependencies.electron ?? require('electron');
 const {simulator, monitorOnly} = dependencies;
 const enabled = () => dependencies.enabled?.() ?? true;
 const gate = createGate(), session = wc.session, handlers = [];
 const acceptedPosts = new Map(), pendingAuthRequests = new Map();
 const vault = (dependencies.createVault ?? createVault)({
  directory: path.join(app.getPath('userData'), 'modules', 'light'), safeStorage
 });
 const probe = dependencies.inspectHost ?? dependencies.inspect ?? inspectHost;
 const discoveryTargets = dependencies.discoveryTargets ?? broadcastTargets;
 let settingsParent, configCancelled = false;
 function confirm(options) {
  const parent = settingsParent ?? owner?.();
  if (parent?.isDestroyed()) return Promise.resolve({response: 0});
  return parent ? dialog.showMessageBox(parent, options) : dialog.showMessageBox(options);
 }
 const connection = (dependencies.createConnection ?? createConnection)({
  inspect: probe,
  vault: simulator ? {identity: () => null, available: () => false} : vault,
  approve: async info => {
   const result = await confirm({
    type: 'warning', title: 'Verify lighting host',
    message: 'Compare this fingerprint with the lighting host settings.',
    detail: info.origin + '\n' + info.fingerprint,
    buttons: ['Cancel', 'Trust matching certificate'], defaultId: 0, cancelId: 0
   });
   return result.response === 1;
  }
 });
 let scan, mounted = false, remote = false, startingDocument = false, activating = false, disposed = false;
 let sessionIdentity, authenticated = false, authRevision = 0, configuring = false, pauseReconnect = false;
 let healthTimer, healthCheck, activationCheck, reconnectTimer;
 let disconnectReason = '', leaving;

 const verifiedOrigin = () => remote && gate.visible && enabled() ? connection.current?.origin ?? null : null;
 const belongs = details => wc.id === undefined || details.webContentsId === wc.id;
 const compatible = host => !monitorOnly && (!!simulator || host?.version === '0.8.2');
 const trusted = event => event.sender === wc && event.senderFrame === wc.mainFrame &&
  (event.senderFrame?.url ?? wc.getURL()) === localUrl && wc.getURL() === localUrl;
 function register(name, run) {
  const channel = 'light:' + name;
  ipcMain.handle(channel, async (event, ...args) => {
   if (disposed || !trusted(event) || (!['remembered', 'status'].includes(name) && !gate.visible)) throw Error('Lighting request denied');
   return run(...args);
  });
  handlers.push(channel);
 }

 function revoke() {
  remote = false;
  startingDocument = false;
  authenticated = false;
  authRevision++;
  gate.disarm();
  acceptedPosts.clear();
  pendingAuthRequests.clear();
  clearInterval(healthTimer);
  healthCheck?.abort();
  activationCheck?.abort();
  scan?.abort();
  connection.cancel();
 }

 function leave(reason, reload = true) {
  revoke();
  disconnectReason = reason;
  if (leaving) return leaving;
  // Revoke inline, then leave Chromium's navigation/crash callback before touching the view.
  const afterEvent = new Promise(resolve => setImmediate(resolve));
  const network = afterEvent.then(() => session.closeAllConnections());
  const document = afterEvent.then(async () => {
   if (wc.isDestroyed() || wc.isCrashed?.()) return;
   wc.stop();
   if (reload && wc.getURL() !== localUrl) {
    await wc.loadFile(entry);
    wc.navigationHistory?.clear();
   }
  });
  leaving = Promise.allSettled([network, document]).then(results => {
   const failed = results.find(result => result.status === 'rejected');
   if (failed) throw failed.reason;
  }).finally(() => { leaving = undefined; });
  return leaving;
 }

 function rendererFailed() {
  gate.suspend();
  void leave('The lighting window closed unexpectedly. Reopen it to reconnect.', false).catch(() => {});
 }

 function returnToSetup() {
  pauseReconnect = true;
  void leave('Returned to connection settings. Lighting controls are disarmed.').catch(() => {});
 }

 function navigation(event) {
  if (!remote || !event.isMainFrame || event.isSameDocument) return;
  const origin = verifiedOrigin();
  if (startingDocument && event.url === origin + '/') { startingDocument = false; return; }
  if (event.url === origin + returnPath) return;
  void leave('Lighting navigation ended this session. Reconnect to continue.').catch(() => {});
 }

 function interceptReturn(event) {
  const origin = verifiedOrigin();
  if (!origin || event.url !== origin + returnPath) return;
  event.preventDefault();
  returnToSetup();
 }

 function verifyCertificate(request, callback) {
  const host = connection.current;
  const expected = host && verifiedOrigin() === host.origin &&
   request.hostname === new URL(host.origin).hostname.replace(/^\[|\]$/g, '');
  const valid = expected && matchesPin(request.certificate?.data, host.fingerprint);
  callback(valid ? 0 : -2);
  if (expected && !valid) void leave('The lighting certificate changed. Verify the host again.').catch(() => {});
 }

 function checkHealth(host, epoch) {
  if (healthCheck || verifiedOrigin() !== host.origin || epoch !== gate.epoch) return;
  const controller = new AbortController();
  healthCheck = controller;
  void Promise.resolve().then(() => probe(host.origin, {signal: controller.signal, timeout: 3000})).then(info => {
   if (info.origin !== host.origin || info.fingerprint !== host.fingerprint || info.version !== host.version) throw Error('Host identity changed');
  }).catch(() => {
   if (!controller.signal.aborted && gate.epoch === epoch) {
    void leave('Connection interrupted or certificate changed. Verify the host to reconnect.').catch(() => {});
   }
  }).finally(() => { if (healthCheck === controller) healthCheck = undefined; });
 }

 const canSendCommand = () => gate.armed && !monitorOnly && (authenticated || !!simulator);
 function readAllowed(details, origin) {
  return origin ? observationRequest(details, origin, !!simulator) :
   localAssets.has(details.url) && details.method === 'GET';
 }

 function beforeRequest(details, callback) {
  let allow = false;
  try {
   if (!disposed && belongs(details)) {
    const origin = verifiedOrigin();
    allow = readAllowed(details, origin) || !!origin && playbackRequest(details, origin, canSendCommand(), {simulator: !!simulator});
    if (allow && details.method === 'POST') {
     if (details.id === undefined || acceptedPosts.size >= 128) allow = false;
     else acceptedPosts.set(details.id, {epoch: gate.epoch, url: details.url});
    }
    if (allow && origin && details.method === 'GET' && details.id !== undefined) {
     const pathname = new URL(details.url).pathname;
     if (pathname === '/api/state' || pathname === '/api/events') allow = trackAuthentication(details.id);
    }
   }
  } catch { allow = false; }
  callback({cancel: !allow});
 }

 function trackAuthentication(id) {
  if (pendingAuthRequests.size >= 128) return false;
  pendingAuthRequests.set(id, {epoch: gate.epoch, revision: authRevision});
  return true;
 }

 function beforeHeaders(details, callback) {
  const origin = verifiedOrigin();
  if (disposed || !belongs(details)) return callback({cancel: true});
  if (details.method !== 'POST') return callback({cancel: !readAllowed(details, origin)});
  const admitted = acceptedPosts.get(details.id);
  acceptedPosts.delete(details.id);
  const headers = details.requestHeaders ?? {};
  const header = name => Object.entries(headers).find(([key]) => key.toLowerCase() === name)?.[1];
  const accepted = origin && admitted?.epoch === gate.epoch && admitted.url === details.url &&
   header('origin') === origin && /^application\/json(?:\s*;|$)/i.test(header('content-type') ?? '') &&
   (details.url === origin + '/api/login' || details.url === origin + '/api/command' && canSendCommand());
  if (accepted && details.url === origin + '/api/command' && !trackAuthentication(details.id)) return callback({cancel: true});
  callback({cancel: !accepted});
 }

 function networkError(details) {
  acceptedPosts.delete(details.id);
  pendingAuthRequests.delete(details.id);
  const origin = verifiedOrigin();
  if (!origin || !belongs(details) || !/^net::ERR_(?:CONNECTION_.*|NETWORK_CHANGED|INTERNET_DISCONNECTED|ADDRESS_UNREACHABLE|TIMED_OUT|SSL_.*|CERT_.*|FAILED)$/.test(details.error ?? '')) return;
  let target;
  try { target = new URL(details.url); } catch { return; }
  if (target.origin === origin && ['/', '/api/state', '/api/events', '/api/command'].includes(target.pathname)) {
   void leave('Connection interrupted. Verify the host to reconnect.').catch(() => {});
  }
 }

 async function completed(details) {
  acceptedPosts.delete(details.id);
  const authRequest = pendingAuthRequests.get(details.id);
  pendingAuthRequests.delete(details.id);
  const host = connection.current, epoch = gate.epoch;
  if (!host || !belongs(details) || verifiedOrigin() !== host.origin || !details.url.startsWith(host.origin + '/api/')) return;
  const endpoint = new URL(details.url).pathname;
  if (['/api/events', '/api/state', '/api/command'].includes(endpoint) && details.statusCode >= 500) {
   await leave('The lighting host stopped serving the session. Reconnect to continue.').catch(() => {});
   return;
  }
  // An initial signed-out response can arrive after a successful login.
  // Only a request from the current authentication revision can revoke it.
  const currentAuth = authRequest?.epoch === epoch && authRequest.revision === authRevision;
  if (currentAuth && details.statusCode === 401) {
   try { vault.rememberSession?.(host, null); } catch {}
   if (authenticated) await leave('Lighting sign-in expired. Reopen the host and sign in again.').catch(() => {});
   return;
  }
  if (endpoint === '/api/state' && !currentAuth) return;
  if (!['/api/state', '/api/login'].includes(endpoint) || details.statusCode !== 200) return;
  const firstAuthentication = !authenticated;
  const changedSession = !firstAuthentication && endpoint === '/api/login' && !simulator;
  authenticated = true;
  if (firstAuthentication || endpoint === '/api/login') authRevision++;
  if (changedSession) {
   gate.disarm();
   acceptedPosts.clear();
   pendingAuthRequests.clear();
  }
  const saveEpoch = gate.epoch;
  if (simulator || (!firstAuthentication && endpoint !== '/api/login')) return;
  try {
   const [cookie] = await session.cookies.get({url: host.origin, name: 'lifeac'});
   if (cookie && saveEpoch === gate.epoch && authenticated && verifiedOrigin() === host.origin) vault.rememberSession?.(host, cookie);
  } catch {}
  if (changedSession && saveEpoch === gate.epoch) await leave('Lighting sign-in changed. Reopen the host to continue.').catch(() => {});
 }

 function input(event, key) {
  if (remote && key.type === 'keyDown' && !key.isAutoRepeat && key.control && key.shift && String(key.key).toLowerCase() === 'l') {
   event.preventDefault();
   returnToSetup();
  }
 }

 async function discoverHosts() {
  if (simulator) return [simulator.host];
  scan?.abort();
  const controller = new AbortController();
  scan = controller;
  try {
   const remembered = await rememberedTargets(vault.identity()?.origin, {signal: controller.signal});
   return await discover({signal: controller.signal, targets: [...new Set([...discoveryTargets(), ...remembered])]});
  } finally { if (scan === controller) scan = undefined; }
 }

 async function connect(address, options) {
  if (activating || remote || leaving) throw Error('Wait for the window to finish switching');
  const epoch = gate.epoch;
  const host = await connection.connect(simulator?.host.origin ?? address, options);
  if (disposed || epoch !== gate.epoch) throw Error('Connection cancelled');
  disconnectReason = '';
  return {...host, operator: compatible(host)};
 }

 async function activate(mode, {silent = false} = {}) {
  if (mode !== undefined && mode !== 'playback' || activating || remote || connection.busy || leaving || !enabled()) return false;
  activating = true;
  const host = connection.current, epoch = gate.epoch;
  const current = () => gate.visible && enabled() && epoch === gate.epoch &&
   connection.current?.origin === host?.origin && connection.current?.fingerprint === host?.fingerprint;
  try {
   if (!host || !current()) return false;
   const playback = mode === 'playback';
   if (playback && !compatible(host)) {
    disconnectReason = 'This host or suite mode supports observation only.';
    return false;
   }
   if (!silent) {
    const answer = await confirm({
     type: 'warning', message: playback ? (simulator ? 'Arm scene playback?' : 'Arm lighting controls?') : 'Open lighting observation?',
     detail: playback ? (simulator ? 'Playback changes the local simulator.' : 'Scene, fixture and intensity controls can change live output. Editing and takeover are disabled.') :
      'Sign in to monitor the lighting desk. Output controls are disabled.',
     buttons: ['Cancel', playback ? 'Arm lighting' : 'Open observation'], defaultId: 0, cancelId: 0
    });
    if (answer.response !== 1 || !current()) return false;
   }
   activationCheck = new AbortController();
   const fresh = await probe(host.origin, {signal: activationCheck.signal});
   if (!current()) return false;
   if (fresh.fingerprint !== host.fingerprint || fresh.origin !== host.origin || fresh.version !== host.version) {
    await leave('The lighting host identity or version changed. Verify it again.');
    return false;
   }
   await session.closeAllConnections();
   if (!current()) return false;
   const identity = host.origin + '|' + host.fingerprint;
   if (sessionIdentity !== identity) {
    await session.clearStorageData();
    await session.clearCache?.();
    await session.clearAuthCache?.();
    if (!current()) return false;
    const cookie = simulator ? null : vault.savedSession?.(host);
    if (cookie) await session.cookies.set({
     url: host.origin, name: 'lifeac', value: cookie.value, path: '/', secure: true,
     httpOnly: true, sameSite: 'strict', expirationDate: cookie.expires
    });
    if (!current()) return false;
    sessionIdentity = identity;
   }
   session.setCertificateVerifyProc(verifyCertificate);
   if (playback) gate.arm();
   remote = true;
   startingDocument = true;
   await wc.loadURL(host.origin + '/');
   if (!current() || verifiedOrigin() !== host.origin) return false;
   await installPresentation(wc, playback, returnPath);
   if (!current()) return false;
   healthTimer = setInterval(() => checkHealth(host, epoch), 3000);
   healthTimer.unref?.();
   return true;
  } catch {
   if (current()) await leave(simulator ? 'Activation cancelled or unavailable. Verify the simulator and reconnect.' : 'The lighting host could not be opened. Verify it and reconnect.').catch(() => {});
   return false;
  } finally { activating = false; activationCheck = undefined; }
 }

 async function reconnect() {
  if (!monitorOnly || !enabled() || !gate.visible || remote || activating || configuring || pauseReconnect || connection.busy || leaving) return;
  const remembered = vault.identity();
  if (!remembered) return;
  const epoch = gate.epoch;
  try {
   if (connection.current?.origin !== remembered.origin) await connect(remembered.origin, {knownOnly: true});
   if (epoch === gate.epoch && enabled()) await activate(undefined, {silent: true});
  } catch {
   if (epoch === gate.epoch) disconnectReason = 'Saved lighting host unavailable or changed. Verify it in Connections.';
  }
 }

 return {
  verifiedOrigin,
  connections: {
   status() {
    const saved = vault.identity();
    return {config: saved ? {host: saved.origin} : null, enabled: enabled(), connected: !!verifiedOrigin(),
     authenticated, diagnostic: disconnectReason};
   },
   discover: discoverHosts,
   cancel() {
    scan?.abort();
    if (configuring) { configCancelled = true; connection.cancel(); }
   },
   async configure(value, parent) {
    if (!vault.available()) throw Error('Windows protected storage is unavailable.');
    if (activating || connection.busy || configuring) throw Error('A lighting check is already in progress.');
    configuring = true;
    configCancelled = false;
    settingsParent = parent;
    try {
     await leave('');
     if (disposed || configCancelled || parent?.isDestroyed()) throw Error('Connection check cancelled');
     await connect(value?.address);
     pauseReconnect = false;
    } catch { throw Error('Host verification failed or was cancelled. Check HTTPS access and the certificate fingerprint.'); }
    finally { configuring = false; settingsParent = undefined; }
    return 'Lighting host verified. Sign in on the LifeLIGHT panel with your lighting account.';
   },
   async change() {
    pauseReconnect = false;
    if (enabled()) { await reconnect(); return; }
    const host = connection.current ?? vault.identity();
    await leave('Disconnected. Automatic reconnection is paused.');
    try { if (host) vault.rememberSession?.(host, null); } finally {
     await session.clearStorageData();
     sessionIdentity = undefined;
    }
   }
  },
  async mount() {
   if (disposed || mounted) return;
   mounted = true;
   wc.on('render-process-gone', rendererFailed);
   wc.on('before-input-event', input);
   wc.on('did-start-navigation', navigation);
   wc.on('will-navigate', interceptReturn);
   session.setCertificateVerifyProc(verifyCertificate);
   session.webRequest.onBeforeRequest(beforeRequest);
   session.webRequest.onBeforeSendHeaders(beforeHeaders);
   session.webRequest.onErrorOccurred(networkError);
   session.webRequest.onCompleted?.(details => { void completed(details).catch(() => {}); });
   register('discover', discoverHosts);
   register('remembered', () => simulator ? {...simulator.host, simulator: true} : {...vault.identity(), monitorOnly: !!monitorOnly});
   register('connect', address => {
    if (monitorOnly) throw Error('Open Connections in the workspace.');
    return connect(address);
   });
   register('status', () => ({host: connection.current, armed: gate.armed, enabled: enabled(),
    authenticated, reason: disconnectReason}));
   register('activate', mode => activate(mode));
  },
  deactivate() {
   if (!gate.visible && !remote && !activating) return;
   gate.suspend();
   revoke();
  },
  async resume() {
   gate.resume();
   if (monitorOnly && !reconnectTimer && !disposed) {
    reconnectTimer = setInterval(() => void reconnect(), 6500);
    reconnectTimer.unref?.();
    void reconnect();
   }
  },
  async suspend(reason) {
   clearInterval(reconnectTimer); reconnectTimer = undefined;
   gate.suspend();
   await leave(simulator ? 'Not connected · Simulator disarmed.' : 'Module suspended. Lighting controls are disarmed.', !['shutdown', 'dispose', 'renderer-crash'].includes(reason));
  },
  async dispose() {
   if (disposed) return;
   disposed = true;
   clearInterval(reconnectTimer);
   gate.dispose();
   connection.dispose();
   wc.removeListener('render-process-gone', rendererFailed);
   wc.removeListener('before-input-event', input);
   wc.removeListener('did-start-navigation', navigation);
   wc.removeListener('will-navigate', interceptReturn);
   for (const channel of handlers.splice(0)) ipcMain.removeHandler(channel);
   try { await leave('Module closed.', false); }
   finally {
    session.setCertificateVerifyProc((_request, callback) => callback(-2));
    session.webRequest.onBeforeRequest((_details, callback) => callback({cancel: true}));
    session.webRequest.onBeforeSendHeaders((_details, callback) => callback({cancel: true}));
    session.webRequest.onErrorOccurred(null);
    session.webRequest.onCompleted?.(null);
   }
  }
 };
}

module.exports = {entry, preload: path.join(__dirname, 'preload.cjs'), create};
