'use strict';
const {contextBridge,ipcRenderer}=require('electron');
if(process.isMainFrame && location.protocol==='file:' && location.pathname.endsWith('/modules/light/index.html')) contextBridge.exposeInMainWorld('lifeLight',Object.freeze({
 discover:()=>ipcRenderer.invoke('light:discover'),
 remembered:()=>ipcRenderer.invoke('light:remembered'),
 connect:address=>ipcRenderer.invoke('light:connect',address),
 activate:mode=>ipcRenderer.invoke('light:activate',mode),
 status:()=>ipcRenderer.invoke('light:status')
}));
