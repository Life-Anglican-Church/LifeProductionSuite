'use strict';
const path=require('node:path');
const {SwitchEngine}=require('./engine.cjs');
const {request}=require('./transport.cjs');
const {createStorage}=require('./storage.cjs');
function create({webContents}){
 const {ipcMain,app,safeStorage}=require('electron');
 const storage=createStorage(app.getPath('userData'),safeStorage);
 const engine=new SwitchEngine(request,view=>{if(!webContents.isDestroyed())webContents.send('switch:view',view);});
 const saved=storage.load();if(saved){engine.host=saved.host;engine.token=saved.token;}
 const channels=[];let mounted=false,disposed=false;
 function handle(name,fn){const channel='switch:'+name;ipcMain.handle(channel,(event,...args)=>{
  if(disposed||event.sender!==webContents||event.senderFrame!==webContents.mainFrame)throw Error('Invalid switch sender');
  return fn(...args);
 });channels.push(channel);}
 return {
  async mount(){if(mounted||disposed)return;mounted=true;
   handle('snapshot',()=>engine.snapshot());
   handle('pair',async(host,code)=>{if(!engine.active)throw Error('Module inactive');await engine.pair(host,code);return storage.save(engine.host,engine.token);});
   handle('command',(action,source)=>engine.command(action,source));
   handle('disarm',()=>engine.disarm());
  },
  async resume(){if(!disposed)await engine.resume();},
  async suspend(){await engine.suspend();},
  async dispose(){if(disposed)return;disposed=true;for(const c of channels)ipcMain.removeHandler(c);await engine.suspend();}
 };
}
module.exports={entry:path.join(__dirname,'index.html'),preload:path.join(__dirname,'preload.cjs'),create};
