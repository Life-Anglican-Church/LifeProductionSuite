'use strict';

const {app, BrowserWindow, Menu, ipcMain, powerMonitor, screen, dialog, nativeImage, safeStorage} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const {pathToFileURL} = require('node:url');
const {normalize} = require('./layout.cjs');
const {normalizePresets, builtins, validName} = require('./presets.cjs');
const {DetachedWindows} = require('./detached-windows.cjs');
const {ModuleHost, deniedNavigation} = require('./module-host.cjs');
const {createRegistry} = require('./registry.cjs');
const {normalizeConnections, importedBooth, qrFromImage} = require('./connections.cjs');
const {WorkspaceLifecycle} = require('./workspace-lifecycle.cjs');

const names = {show: 'LifeSHOW', switch: 'LifeSWITCH', light: 'LifeLIGHT'};
const shellFile = path.join(__dirname, 'index.html');
const shellURL = pathToFileURL(shellFile).href;
const connectionsFile = path.join(__dirname, 'connections', 'index.html');
const connectionsURL = pathToFileURL(connectionsFile).href;
const webPreferences = {sandbox: true, contextIsolation: true, nodeIntegration: false};

function read(file) {
 try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
 catch { return null; }
}

function write(file, value) {
 fs.mkdirSync(path.dirname(file), {recursive: true});
 fs.writeFileSync(file + '.tmp', JSON.stringify(value));
 fs.renameSync(file + '.tmp', file);
}

async function start() {
 const root = app.getPath('userData');
 const layoutFile = path.join(root, 'workspace.json');
 const presetsFile = path.join(root, 'presets.json');
 const boundsFile = path.join(root, 'detached-positions.json');
 let layout = normalize(read(layoutFile));
 const positions = Object.assign(Object.create(null), read(path.join(root, 'detached-bounds.json')), read(boundsFile));
 const preferencesFile = path.join(root, 'connections.json');
 const preferences = normalizeConnections(read(preferencesFile));
 const openSetup = process.argv.includes('--open-suite-connections');
 const operation = preferences.mode === 'monitor' ? 'Live Monitor Preview' : 'Simulator Preview';
 const registry = createRegistry({mode: preferences.mode, enabled: id => preferences.enabled[id]});
 const win = new BrowserWindow({width: 1440, height: 900, minWidth: 760, minHeight: 500, show: false,
  title: 'Life Production Suite — ' + operation, backgroundColor: '#151820',
  webPreferences: {...webPreferences, preload: path.join(__dirname, 'preload.cjs')}});
 win.removeMenu();
 deniedNavigation(win.webContents, () => false);
 const session = win.webContents.session;
 session.setPermissionCheckHandler(() => false);
 session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
 session.on('will-download', event => event.preventDefault());

 const ids = Object.keys(registry.modules);
 const status = Object.fromEntries(ids.map(id => [id, {phase: 'idle', detached: false}]));
 function publish(id, patch) {
  Object.assign(status[id], patch);
  if (!win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.send('modules:status', id, status[id]);
 }
 const host = new ModuleHost(win, registry.modules, (id, phase) => publish(id, {phase}));
 const lifecycle = new WorkspaceLifecycle(host, ids);
 const transfers = new Map();
 let closing, connectionsWindow, connectionTask;
 let allowClose = false;
 let positionTimer;
 function savePositions() {
  clearTimeout(positionTimer);
  try { write(boundsFile, positions); }
  catch { console.error('Unable to save detached window positions'); }
 }
 function geometry(id) {
  const rect = detached.geometry(id);
  return lifecycle.setDetached(id, rect, rect ? [rect.width, rect.height] : [0, 0]);
 }
 function docked(id) {
  publish(id, {detached: false});
  void lifecycle.clearDetached(id);
 }
 function createWindow(id, bounds) {
  const owned = new BrowserWindow({...bounds, show: false, title: names[id] + ' — ' + operation,
   backgroundColor: '#151820', minWidth: Math.min(360, bounds.width), minHeight: Math.min(260, bounds.height), webPreferences});
  deniedNavigation(owned.webContents, () => false);
  owned.setMenu(Menu.buildFromTemplate([{label: names[id], submenu: [
   {label: 'Redock to workspace', click: () => void move(id, false).catch(() => {})},
   {label: 'Connections…', click: () => void openConnections(id, owned).catch(() => {})},
   {label: 'Show workspace', click: () => { win.show(); win.focus(); }},
   ...(id === 'light' && preferences.mode === 'simulator' ? [{label: 'Return to connection', click: () => void resetLight().catch(() => {})}] : [])
  ]}]));
  return owned;
 }
 const detached = new DetachedWindows({host, main: win, createWindow,
  displays: () => screen.getAllDisplays(), primaryId: () => screen.getPrimaryDisplay().id,
  onBounds: (id, bounds) => {
   positions[id] = bounds;
   clearTimeout(positionTimer);
   positionTimer = setTimeout(savePositions, 250);
  },
  onDock: docked,
  canDock: () => !closing && !layout.locked,
  requestDock: id => move(id, false),
  onVisibility: (id, visible) => {
   if (visible && !transfers.has(id)) void geometry(id);
   else void lifecycle.setDetached(id, null, [0, 0]);
  }
 });
 function assertModule(id) {
  if (!Object.hasOwn(status, id) || closing) throw Error('Module unavailable');
 }
 async function move(id, toWindow) {
  assertModule(id);
  if (layout.locked || lifecycle.blocks.size || transfers.has(id)) throw Error('Module transfer unavailable');
  if (detached.has(id) === toWindow) return toWindow;
  if (toWindow && !layout.order.includes(id)) throw Error('Show the module before detaching it');
  const transfer = (async () => {
   await lifecycle.setDetached(id, null, [0, 0]);
   if (closing || layout.locked || lifecycle.blocks.size) throw Error('Module transfer cancelled');
   if (toWindow) {
    await host.mount(id);
    if (closing || layout.locked || lifecycle.blocks.size) throw Error('Module transfer cancelled');
    await detached.detach(id, positions[id]);
   } else await detached.dock(id);
  })();
  transfers.set(id, transfer);
  try { await transfer; }
  finally {
   transfers.delete(id);
   publish(id, {detached: detached.has(id)});
   if (detached.has(id)) void geometry(id);
   else void lifecycle.clearDetached(id);
  }
  return detached.has(id);
 }
 async function resetLight() {
  assertModule('light');
  await host.hide('light', 'return-to-connection');
  await lifecycle.reconcileModule('light');
 }
 async function openConnections(id, parent = win) {
  if (closing || lifecycle.blocks.size) return;
  if (connectionsWindow && !connectionsWindow.isDestroyed()) { connectionsWindow.focus(); return; }
  const browser = new BrowserWindow({parent, modal: true, show: false, title: 'Life Production Suite — Connections',
   width: 750, height: 670, minWidth: 420, minHeight: 460, backgroundColor: '#151820',
   webPreferences: {...webPreferences, partition: 'suite-connection-settings', preload: path.join(__dirname, 'connections', 'preload.cjs')}});
  connectionsWindow = browser;
  browser.removeMenu();
  deniedNavigation(browser.webContents, () => false);
  browser.webContents.session.setPermissionCheckHandler(() => false);
  browser.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  browser.once('closed', () => {
   if (connectionsWindow !== browser) return;
   connectionsWindow = null;
   for (const entry of host.entries.values()) entry.adapter?.connections?.cancel?.();
  });
  browser.once('ready-to-show', () => browser.show());
  try { await browser.loadFile(connectionsFile, {query:{app:Object.hasOwn(status,id)?id:'show'}}); }
  catch { if(!browser.isDestroyed())browser.destroy(); }
 }
 function reportConnectionStatus() {
  const modules = {};
  if (preferences.mode === 'monitor') for (const id of ids) {
   try { modules[id] = host.entries.get(id)?.adapter?.connections?.status() ?? {enabled:preferences.enabled[id]}; }
   catch { modules[id] = {enabled:preferences.enabled[id],diagnostic:'Configuration unavailable'}; }
  }
  return {mode:preferences.mode, modules};
 }
 function enableConnection(id, enabled) {
  const next = {...preferences, enabled:{...preferences.enabled,[id]:enabled}};
  write(preferencesFile, next);
  preferences.enabled = next.enabled;
 }
 async function runConnection(browser, id, action, value) {
  if (preferences.mode !== 'monitor' || !Object.hasOwn(status,id) || connectionTask || transfers.has(id)) {
   return {ok:false,message:'Connection task unavailable.'};
  }
  const current=()=>!closing&&!lifecycle.blocks.size&&!browser.isDestroyed()&&connectionsWindow===browser;
  connectionTask = (async () => {
   const entry = await host.mount(id);
   if(!current()||entry.failed||entry.removed)throw Error('Connection task cancelled.');
   const manager = entry.adapter.connections;
   if(action==='discover'&&id==='light'){
    const hosts=await manager.discover();
    return {ok:true,hosts,message:hosts.length?'Choose a lighting host to verify.':'No lighting host responded. Enter its HTTPS address manually.'};
   }
   if(action==='disconnect'||action==='reconnect'){
    if(!manager.status().config)throw Error('Save a connection first.');
    enableConnection(id,action==='reconnect');
    await manager.change();
    return {ok:true,message:action==='reconnect'?'Reconnect requested. Watch the panel for status.':'Disconnected. Automatic reconnection is paused.'};
   }
   if(id==='switch'&&(action==='qr'||action==='import')){
    const {canceled,filePaths}=await dialog.showOpenDialog(browser,{properties:['openFile'],
     defaultPath:action==='import'?path.join(app.getPath('appData'),'LifeSWITCH Remote','remote-settings.json'):undefined,
     title:action==='qr'?'Open a PNG screenshot of the pairing QR':'Open the standalone remote-settings.json',
     filters:[{name:action==='qr'?'PNG images':'Windows remote settings',extensions:[action==='qr'?'png':'json']}]});
    if(canceled||!current())return {ok:false,message:'Pairing cancelled.'};
    try{
     value=action==='qr'?await qrFromImage(filePaths[0],nativeImage):await importedBooth(filePaths[0],safeStorage);
    }catch{throw Error(action==='qr'?'No valid booth pairing QR was found. Use a PNG screenshot from Pair a device.':'Unable to decrypt a pairing. Select the standalone remote-settings.json from this Windows account.');}
   }else if(action!=='configure')throw Error('Unsupported connection action.');
   if(!current())throw Error('Connection task cancelled.');
   if(id==='switch'&&(action==='qr'||action==='import')){
    const answer=await dialog.showMessageBox(browser,{type:'question',title:'Confirm booth pairing',
     message:'Use the pairing for '+value.host+'?',detail:'The suite will test and save this pairing for Live monitor.',
     buttons:['Cancel','Test and save'],defaultId:0,cancelId:0});
    if(answer.response!==1||!current())return {ok:false,message:'Pairing cancelled.'};
   }
   const message=await manager.configure(value,browser);
   if(!current())throw Error('Connection task cancelled.');
   enableConnection(id,true);
   await manager.change();
   return {ok:true,message};
  })();
  try { return await connectionTask; }
  catch(error){
   // Adapter and native-dialog errors can contain host data, so return only known messages.
   const message=typeof error.message==='string'&&/^(?:Enter |ProPresenter API check|Windows protected storage|Host verification failed|Booth authentication|Booth check|The host did not|Save a connection|Unable to decrypt|No valid booth|A .*check is|Connection .*cancelled|Unsupported connection)/.test(error.message)
    ?error.message:'Connection unavailable. Verify settings and try again.';
   return {ok:false,message};
  }finally{connectionTask=null;}
 }
 async function switchMode(browser) {
  if(connectionTask)return;
  const next=preferences.mode==='monitor'?'simulator':'monitor';
  const result=await dialog.showMessageBox(browser,{type:'warning',title:'Change operation mode',
   message:next==='monitor'?'Restart in live monitor mode?':'Restart in simulator mode?',
   detail:next==='monitor'?'Remembered hosts can reconnect. Equipment controls remain locked.':'The suite will disconnect live hosts and open the sample workspace.',
   buttons:['Cancel','Restart'],defaultId:0,cancelId:0});
  if(result.response!==1||browser.isDestroyed()||closing||lifecycle.blocks.size||connectionTask)return;
  write(preferencesFile,{...preferences, mode:next});
  app.relaunch({args:[...process.argv.slice(1).filter(argument=>argument!=='--open-suite-connections'),'--open-suite-connections']});
  app.quit();
 }
 const channels = [];
 function handleConnection(channel, callback){
  channels.push(channel);
  ipcMain.handle(channel,(event,...args)=>{
   const browser=connectionsWindow;
   if(!browser||browser.isDestroyed()||event.sender!==browser.webContents||event.senderFrame!==browser.webContents.mainFrame||
     event.senderFrame?.url.split('?')[0]!==connectionsURL||closing||lifecycle.blocks.size)throw Error('Connection request denied');
   return callback(browser,...args);
  });
 }
 handleConnection('connections:status',async()=>{
  if(preferences.mode==='monitor')await Promise.allSettled(ids.map(id=>host.mount(id)));
  return reportConnectionStatus();
 });
 handleConnection('connections:run',runConnection);
 handleConnection('connections:mode',switchMode);
 function handle(channel, callback) {
  channels.push(channel);
  ipcMain.handle(channel, (event, ...args) => {
   if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame ||
      event.senderFrame?.url !== shellURL) throw Error('Invalid workspace sender');
   if (closing) return;
   return callback(...args);
  });
 }
 handle('workspace:mode', () => preferences.mode);
 handle('workspace:connections', openConnections.bind(null));
 handle('workspace:load', () => layout);
 handle('workspace:save', value => {
  const next = normalize(value);
  if (layout.locked && (JSON.stringify(layout.order) !== JSON.stringify(next.order) ||
      layout.split !== next.split || layout.vertical !== next.vertical)) throw Error('Workspace is locked');
  write(layoutFile, next);
  return layout = next;
 });
 const customPresets = () => normalizePresets(read(presetsFile));
 const list = () => ({builtins, custom: customPresets()});
 handle('presets:list', list);
 handle('presets:save', (name, value) => {
  if (layout.locked || !validName(name) || Object.hasOwn(builtins, name)) throw Error('Preset unavailable');
  const custom = customPresets();
  if (!Object.hasOwn(custom, name) && Object.keys(custom).length >= 30) throw Error('Preset limit reached');
  custom[name] = normalize(value);
  write(presetsFile, custom);
  return list();
 });
 handle('presets:delete', name => {
  if (layout.locked || !validName(name)) throw Error('Preset unavailable');
  const custom = customPresets();
  delete custom[name];
  write(presetsFile, custom);
  return list();
 });
 handle('modules:list', () => status);
 handle('modules:detach', id => move(id, true));
 handle('modules:dock', id => move(id, false));
 handle('modules:focus', id => { assertModule(id); detached.owner(id)?.restore(); detached.owner(id)?.focus(); });
 handle('modules:retry', async id => {
  assertModule(id);
  if (status[id].phase !== 'failed' || transfers.has(id)) return;
  publish(id, {phase: 'loading'});
  await host.retry(id);
  return lifecycle.reconcileModule(id);
 });
 handle('modules:light-connection', resetLight);
 handle('modules:geometry', rects => lifecycle.update(rects, win.getContentSize()));

 const listen = (emitter, name, callback) => {
  emitter.on(name, callback);
  return () => emitter.removeListener(name, callback);
 };
 const unsubscribe = [
  listen(powerMonitor, 'lock-screen', () => {void lifecycle.block('locked');connectionsWindow?.destroy();}),
  listen(powerMonitor, 'unlock-screen', () => void lifecycle.unblock('locked')),
  listen(powerMonitor, 'suspend', () => {void lifecycle.block('suspended');connectionsWindow?.destroy();}),
  listen(powerMonitor, 'resume', () => void lifecycle.unblock('suspended')),
  listen(powerMonitor, 'shutdown', () => void shutdown()),
  listen(screen, 'display-removed', () => detached.rehome()),
  listen(screen, 'display-metrics-changed', () => detached.rehome())
 ];
 win.on('minimize', () => void lifecycle.setDockedBlock('minimized', true));
 win.on('restore', () => void lifecycle.setDockedBlock('minimized', false));
 win.on('hide', () => void lifecycle.setDockedBlock('hidden', true));
 win.on('show', () => void lifecycle.setDockedBlock('hidden', false));
 win.on('query-session-end', () => void lifecycle.block('session-end'));
 win.on('session-end', () => void shutdown());
 win.webContents.on('did-start-navigation', event => {
  if (event.isMainFrame && !event.isSameDocument) void lifecycle.update({}, win.getContentSize());
 });
 let recovering = false;
 win.webContents.on('render-process-gone', () => {
  void lifecycle.block('shell-crash');
  if (closing || recovering) return;
  recovering = true;
  void win.loadFile(shellFile).then(() => lifecycle.unblock('shell-crash')).catch(() => {});
 });
 function shutdown() {
  if (closing) return closing;
  const suspended = lifecycle.close();
  connectionsWindow?.destroy();
  closing = suspended.finally(async () => {
   await Promise.allSettled(transfers.values());
   await detached.close();
  }).finally(() => {
   savePositions();
   registry.close();
   for (const channel of channels) ipcMain.removeHandler(channel);
   for (const stop of unsubscribe) stop();
   allowClose = true;
   if (!win.isDestroyed()) win.close();
  });
  return closing;
 }
 win.on('close', event => {
  if (allowClose) return;
  event.preventDefault();
  void shutdown();
 });
 app.on('before-quit', event => {
  if (allowClose) return;
  event.preventDefault();
  void shutdown().finally(() => app.quit());
 });
 win.once('ready-to-show', () => {
  win.show();
  if(openSetup)void openConnections().catch(()=>{});
 });
 await win.loadFile(shellFile);
 return {win, host, detached, lifecycle, shutdown};
}

let workspace;
if (!app.requestSingleInstanceLock()) app.quit();
else {
 workspace = app.whenReady().then(start);
 workspace.catch(() => { console.error('Unable to start Life Production Suite'); app.exit(1); });
 app.on('second-instance', () => {
  void workspace.then(({win}) => {
   if (!win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
  }).catch(() => {});
 });
 app.on('window-all-closed', () => app.quit());
}

module.exports = {workspace};
