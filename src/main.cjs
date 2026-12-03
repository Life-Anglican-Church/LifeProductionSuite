'use strict';
const {app,BrowserWindow}=require('electron');const path=require('node:path');
if(!app.requestSingleInstanceLock())app.quit();else{
 let win;
 app.whenReady().then(()=>{win=new BrowserWindow({width:1440,height:900,minWidth:760,minHeight:500,title:'Life Production Suite',backgroundColor:'#151820',webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());win.webContents.session.setPermissionRequestHandler((_w,_p,cb)=>cb(false));win.loadFile(path.join(__dirname,'index.html'));});
 app.on('second-instance',()=>{if(win&&!win.isDestroyed()){if(win.isMinimized())win.restore();win.focus();}});
 app.on('window-all-closed',()=>app.quit());
}
