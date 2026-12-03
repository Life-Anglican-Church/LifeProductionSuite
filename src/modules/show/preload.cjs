'use strict';
const {contextBridge,ipcRenderer}=require('electron');
const invoke=(name,...args)=>ipcRenderer.invoke('suite:show:'+name,...args);
const subscribe=(name,callback)=>{
 if(typeof callback!=='function')throw TypeError('Callback required');
 const channel='suite:show:'+name;
 const listener=(_event,value)=>callback(value);
 ipcRenderer.on(channel,listener);
 return ()=>ipcRenderer.removeListener(channel,listener);
};
contextBridge.exposeInMainWorld('lifeShow',Object.freeze({
 status:()=>invoke('status'),
 pair:value=>invoke('pair',value),
 forget:()=>invoke('forget'),
 arm:()=>invoke('arm'),
 disarm:()=>invoke('disarm'),
 observe:route=>invoke('observe',route),
 command:(route,fingerprint,target)=>invoke('command',route,fingerprint,target),
 logo:fingerprint=>invoke('logo',fingerprint),
 stage:layout=>invoke('stage',layout),
 closeStage:()=>invoke('stage-close'),
 onState:callback=>subscribe('state',callback),
 onSnapshot:callback=>subscribe('snapshot',callback),
 onLogo:callback=>subscribe('logo',callback),
 onStage:callback=>subscribe('stage',callback),
 onNotice:callback=>subscribe('notice',callback)
}));
