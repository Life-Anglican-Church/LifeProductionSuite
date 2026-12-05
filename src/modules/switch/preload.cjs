'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('lifeswitch',{
 snapshot:()=>ipcRenderer.invoke('switch:snapshot'),
 pair:(host,code)=>ipcRenderer.invoke('switch:pair',host,code),
 command:(action,source)=>ipcRenderer.invoke('switch:command',action,source),
 disarm:()=>ipcRenderer.invoke('switch:disarm'),
 subscribe:callback=>{const listener=(_event,view)=>callback(view);ipcRenderer.on('switch:view',listener);return ()=>ipcRenderer.removeListener('switch:view',listener);}
});
