'use strict';
const {app,BrowserWindow,ipcMain,powerMonitor,screen}=require('electron');const path=require('node:path');const fs=require('node:fs');const {normalize}=require('./layout.cjs');const {normalizePresets,builtins,validName}=require('./presets.cjs');
const {DetachedWindows}=require('./detached-windows.cjs');
const {ModuleHost}=require('./module-host.cjs');const {createRegistry}=require('./registry.cjs');const {WorkspaceLifecycle}=require('./workspace-lifecycle.cjs');
if(!app.requestSingleInstanceLock())app.quit();else{
 let win,file;
 function read(){try{return normalize(JSON.parse(fs.readFileSync(file,'utf8')))}catch{return normalize()}}
 function check(e){if(e.sender!==win?.webContents||e.senderFrame!==win.webContents.mainFrame)throw Error('Invalid workspace sender')}
 app.whenReady().then(()=>{file=path.join(app.getPath('userData'),'workspace.json');win=new BrowserWindow({width:1440,height:900,minWidth:760,minHeight:500,title:'Life Production Suite',backgroundColor:'#151820',webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}});win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());win.webContents.session.setPermissionRequestHandler((_w,_p,cb)=>cb(false));ipcMain.handle('workspace:load',e=>{check(e);return read()});ipcMain.handle('workspace:save',(e,value)=>{check(e);const layout=normalize(value);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file+'.tmp',JSON.stringify(layout));fs.renameSync(file+'.tmp',file);return layout});const presetsFile=path.join(app.getPath('userData'),'presets.json');
 function readPresets(){try{return normalizePresets(JSON.parse(fs.readFileSync(presetsFile,'utf8')))}catch{return normalizePresets(null)}}
 function writePresets(p){fs.mkdirSync(path.dirname(presetsFile),{recursive:true});fs.writeFileSync(presetsFile+'.tmp',JSON.stringify(p));fs.renameSync(presetsFile+'.tmp',presetsFile)}
 function list(){return {builtins,custom:readPresets()}}
 ipcMain.handle('presets:list',e=>{check(e);return list()});
 ipcMain.handle('presets:save',(e,name,layout)=>{check(e);if(!validName(name)||Object.hasOwn(builtins,name))throw Error('Invalid or reserved preset name');const p=readPresets();if(!Object.hasOwn(p,name)&&Object.keys(p).length>=30)throw Error('Preset limit reached');p[name]=normalize(layout);writePresets(p);return list()});
 ipcMain.handle('presets:delete',(e,name)=>{check(e);if(!validName(name))throw Error('Invalid name');const p=readPresets();delete p[name];writePresets(p);return list()});
 const registry=createRegistry();const host=new ModuleHost(win,registry);const lifecycle=new WorkspaceLifecycle(host,Object.keys(registry));let closing=false;
 const positionsFile=path.join(app.getPath('userData'),'detached-positions.json');let positions=Object.create(null);try{const saved=JSON.parse(fs.readFileSync(positionsFile,'utf8'));for(const id of Object.keys(registry)){const r=saved?.[id];if(r&&['x','y','width','height'].every(k=>Number.isFinite(r[k]))&&r.width>0&&r.height>0)positions[id]=r;}}catch{}
 let positionTimer;function savePositions(){clearTimeout(positionTimer);try{fs.mkdirSync(path.dirname(positionsFile),{recursive:true});fs.writeFileSync(positionsFile+'.tmp',JSON.stringify(positions));fs.renameSync(positionsFile+'.tmp',positionsFile);}catch(error){console.error('Unable to save detached positions',error)}}
 const boundsFile=path.join(app.getPath('userData'),'detached-bounds.json');let savedBounds={};try{savedBounds=JSON.parse(fs.readFileSync(boundsFile,'utf8'))||{};}catch{}if(typeof savedBounds!=='object'||Array.isArray(savedBounds))savedBounds={};
 const detached=new DetachedWindows({host,main:win,createWindow:(id,bounds)=>new BrowserWindow({...bounds,show:false,title:'Life Production Suite — '+id,backgroundColor:'#151820',webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}}),displays:()=>screen.getAllDisplays(),primaryId:()=>screen.getPrimaryDisplay().id,onBounds:(id,bounds)=>{positions[id]=bounds;clearTimeout(positionTimer);positionTimer=setTimeout(savePositions,300)},onBounds:(id,bounds)=>{if(!Object.hasOwn(registry,id))return;savedBounds[id]=bounds;try{fs.writeFileSync(boundsFile+'.tmp',JSON.stringify(savedBounds));fs.renameSync(boundsFile+'.tmp',boundsFile);}catch(error){console.error('Window position save failed',error)}},onDock:id=>{void lifecycle.clearDetached(id).catch(console.error)},onVisibility:(id,visible)=>{const r=visible?detached.geometry(id):null;void lifecycle.setDetached(id,r,r?[r.width,r.height]:[0,0]).catch(console.error)}});
 ipcMain.handle('modules:detach',async(e,id)=>{check(e);if(!Object.hasOwn(registry,id)||closing||read().locked||lifecycle.blocks.size)throw Error('Module unavailable');await lifecycle.setDetached(id,null,[0,0]);try{await host.mount(id);await detached.detach(id,positions[id]);const r=detached.geometry(id);await lifecycle.setDetached(id,r,r?[r.width,r.height]:[0,0]);}catch(error){if(!detached.has(id))await lifecycle.clearDetached(id);throw error;}return detached.has(id)});
 ipcMain.handle('modules:dock',async(e,id)=>{check(e);if(!Object.hasOwn(registry,id)||closing)throw Error('Module unavailable');await lifecycle.setDetached(id,null,[0,0]);await detached.dock(id);await lifecycle.clearDetached(id);return false});
 ipcMain.handle('modules:geometry',(e,rects)=>{check(e);return lifecycle.update(rects,win.getContentSize())});
 win.on('minimize',()=>void lifecycle.block('minimized'));win.on('restore',()=>void lifecycle.unblock('minimized'));
 win.on('hide',()=>void lifecycle.block('hidden'));win.on('show',()=>void lifecycle.unblock('hidden'));
 powerMonitor.on('lock-screen',()=>void lifecycle.block('locked'));powerMonitor.on('unlock-screen',()=>void lifecycle.unblock('locked'));
 powerMonitor.on('suspend',()=>void lifecycle.block('suspended'));powerMonitor.on('resume',()=>void lifecycle.unblock('suspended'));
 win.webContents.on('render-process-gone',()=>void lifecycle.block('shell-crash'));
 win.on('close',e=>{if(closing)return;e.preventDefault();void lifecycle.close().then(()=>detached.close()).finally(()=>{savePositions();closing=true;if(!win.isDestroyed())win.close()})});
 win.loadFile(path.join(__dirname,'index.html'));});
 app.on('second-instance',()=>{if(win&&!win.isDestroyed()){if(win.isMinimized())win.restore();win.focus();}});
 app.on('window-all-closed',()=>app.quit());
}
