'use strict';

const {app, BrowserWindow, Menu, ipcMain, powerMonitor, screen} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const {pathToFileURL} = require('node:url');
const {normalize} = require('./layout.cjs');
const {normalizePresets, builtins, validName} = require('./presets.cjs');
const {DetachedWindows} = require('./detached-windows.cjs');
const {ModuleHost, deniedNavigation} = require('./module-host.cjs');
const {createRegistry} = require('./registry.cjs');
const {WorkspaceLifecycle} = require('./workspace-lifecycle.cjs');

const names = {show: 'LifeSHOW', switch: 'LifeSWITCH', light: 'LifeLIGHT'};
const shellFile = path.join(__dirname, 'index.html');
const shellURL = pathToFileURL(shellFile).href;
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
 const registry = createRegistry();
 const win = new BrowserWindow({width: 1440, height: 900, minWidth: 760, minHeight: 500, show: false,
  title: 'Life Production Suite — Simulator Preview', backgroundColor: '#151820',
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
 let closing;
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
  const owned = new BrowserWindow({...bounds, show: false, title: names[id] + ' — Simulator',
   backgroundColor: '#151820', minWidth: Math.min(360, bounds.width), minHeight: Math.min(260, bounds.height), webPreferences});
  deniedNavigation(owned.webContents, () => false);
  owned.setMenu(Menu.buildFromTemplate([{label: names[id], submenu: [
   {label: 'Redock to workspace', click: () => void move(id, false).catch(() => {})},
   {label: 'Show workspace', click: () => { win.show(); win.focus(); }},
   ...(id === 'light' ? [{label: 'Return to connection', click: () => void resetLight().catch(() => {})}] : [])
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
 const channels = [];
 function handle(channel, callback) {
  channels.push(channel);
  ipcMain.handle(channel, (event, ...args) => {
   if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame ||
      event.senderFrame?.url !== shellURL) throw Error('Invalid workspace sender');
   if (closing) return;
   return callback(...args);
  });
 }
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
  listen(powerMonitor, 'lock-screen', () => void lifecycle.block('locked')),
  listen(powerMonitor, 'unlock-screen', () => void lifecycle.unblock('locked')),
  listen(powerMonitor, 'suspend', () => void lifecycle.block('suspended')),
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
  closing = lifecycle.close().finally(async () => {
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
 win.once('ready-to-show', () => win.show());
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
