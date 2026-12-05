'use strict';

const {contextBridge, ipcRenderer} = require('electron');

contextBridge.exposeInMainWorld('connections', {
 status: () => ipcRenderer.invoke('connections:status'),
 run: (id, action, value) => ipcRenderer.invoke('connections:run', id, action, value),
 switchMode: () => ipcRenderer.invoke('connections:mode')
});
