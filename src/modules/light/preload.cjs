'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('lifeLight',Object.freeze({
 discover:()=>ipcRenderer.invoke('light:discover'),
 remembered:()=>ipcRenderer.invoke('light:remembered'),
 connect:address=>ipcRenderer.invoke('light:connect',address),
 status:()=>ipcRenderer.invoke('light:status')
}));
