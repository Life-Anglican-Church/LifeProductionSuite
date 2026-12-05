'use strict';

const {contextBridge, ipcRenderer} = require('electron');

contextBridge.exposeInMainWorld('workspace', {
 detach: id => ipcRenderer.invoke('modules:detach', id),
 dock: id => ipcRenderer.invoke('modules:dock', id),
 focus: id => ipcRenderer.invoke('modules:focus', id),
 retry: id => ipcRenderer.invoke('modules:retry', id),
 lightConnection: () => ipcRenderer.invoke('modules:light-connection'),
 moduleStatus: () => ipcRenderer.invoke('modules:list'),
 onModuleStatus: callback => ipcRenderer.on('modules:status', (_event, id, value) => callback(id, value)),
 geometry: rects => ipcRenderer.invoke('modules:geometry', rects),
 mode: () => ipcRenderer.invoke('workspace:mode'),
 connections: id => ipcRenderer.invoke('workspace:connections', id),
 load: () => ipcRenderer.invoke('workspace:load'),
 save: value => ipcRenderer.invoke('workspace:save', value),
 listPresets: () => ipcRenderer.invoke('presets:list'),
 savePreset: (name, layout) => ipcRenderer.invoke('presets:save', name, layout),
 deletePreset: name => ipcRenderer.invoke('presets:delete', name)
});
