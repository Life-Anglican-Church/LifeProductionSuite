'use strict';
const {app,BrowserWindow,ipcMain}=require('electron');const path=require('node:path');const fs=require('node:fs');const {normalize}=require('./layout.cjs');
if(!app.requestSingleInstanceLock())app.quit();else{
 let win,file;
 function read(){try{return normalize(JSON.parse(fs.readFileSync(file,'utf8')))}catch{return normalize()}}
 function check(e){if(e.sender!==win?.webContents||e.senderFrame!==win.webContents.mainFrame)throw Error('Invalid workspace sender')}
 app.whenReady().then(()=>{file=path.join(app.getPath('userData'),'workspace.json');win=new BrowserWindow({width:1440,height:900,minWidth:760,minHeight:500,title:'Life Production Suite',backgroundColor:'#151820',webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}});win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());win.webContents.session.setPermissionRequestHandler((_w,_p,cb)=>cb(false));ipcMain.handle('workspace:load',e=>{check(e);return read()});ipcMain.handle('workspace:save',(e,value)=>{check(e);const layout=normalize(value);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file+'.tmp',JSON.stringify(layout));fs.renameSync(file+'.tmp',file);return layout});win.loadFile(path.join(__dirname,'index.html'));});
 app.on('second-instance',()=>{if(win&&!win.isDestroyed()){if(win.isMinimized())win.restore();win.focus();}});
 app.on('window-all-closed',()=>app.quit());
}
