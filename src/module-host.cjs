'use strict';
// Host only explicitly registered local entry points. Adapters own all equipment I/O.
const {WebContentsView}=require('electron');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {allowNavigation}=require('./navigation-policy.cjs');
class ModuleHost {
 constructor(window,registry){this.window=window;this.registry=registry;this.entries=new Map();this.closed=false;}
 async mount(id){
  if(this.closed)throw Error('Host closed');
  if(this.entries.has(id))return this.entries.get(id);
  const spec=this.registry[id];if(!spec)throw Error('Unknown module');
  const view=new WebContentsView({webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,partition:'persist:suite-'+id,...(spec.preload?{preload:spec.preload}:{})}});
  const wc=view.webContents;const entry={view,owner:this.window,adapter:null,visible:false,ready:false,failed:false,visibilityEpoch:0,chain:Promise.resolve()};
  this.entries.set(id,entry);view.setVisible(false);this.window.contentView.addChildView(view);
  wc.setWindowOpenHandler(()=>({action:'deny'}));const permit=(url,main)=>allowNavigation({id,url,main,local:pathToFileURL(path.resolve(spec.entry)).href,verifiedOrigin:()=>entry.adapter?.verifiedOrigin?.()});
  wc.on('will-navigate',(e,url)=>{if(!permit(url,true))e.preventDefault()});
  wc.on('will-frame-navigate',(e,details)=>{const d=typeof details==='object'?details:e;if(!permit(d.url,d.isMainFrame===true))e.preventDefault()});
  wc.on('will-redirect',(e,url,_inPlace,isMainFrame)=>{if(!permit(url,isMainFrame===true))e.preventDefault()});
  wc.session.on('will-download',e=>e.preventDefault());
  wc.session.setPermissionCheckHandler(()=>false);wc.session.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
  wc.on('render-process-gone',()=>{entry.failed=true;void this.hide(id,'renderer-crash').catch(()=>{});});
  try{entry.adapter=await spec.create({id,webContents:wc});await entry.adapter.mount(view);await wc.loadFile(path.resolve(spec.entry));entry.ready=true;return entry;}
  catch(error){await this.remove(id);throw error;}
 }
 run(entry,fn){const next=entry.chain.catch(()=>{}).then(fn);entry.chain=next;return next;}
 async show(id,bounds){const e=this.entries.get(id);if(!e||!e.ready||e.failed||this.closed)return;const epoch=e.visibilityEpoch;return this.run(e,async()=>{if(this.closed||e.failed||epoch!==e.visibilityEpoch)return;e.view.setBounds(bounds);if(!e.visible){await e.adapter.resume();if(this.closed||e.failed||epoch!==e.visibilityEpoch){await e.adapter.suspend('interrupted-resume');return;}e.visible=true;e.view.setVisible(true);}});}
 async hide(id,reason='hidden'){const e=this.entries.get(id);if(!e)return;e.visibilityEpoch++;e.view.setVisible(false);e.visible=false;return this.run(e,async()=>{await e.adapter?.suspend(reason);});}
 async transfer(id,target){
  const e=this.entries.get(id);if(!e||!e.ready||e.failed||this.closed||!target||target.isDestroyed())throw Error('Module unavailable for transfer');
  await this.hide(id,'window-transfer');
  return this.run(e,async()=>{if(this.closed||e.failed||this.entries.get(id)!==e||target.isDestroyed())throw Error('Transfer cancelled');if(e.owner===target)return;
   const previous=e.owner;if(previous.isDestroyed())throw Error('Previous window unavailable');
   previous.contentView.removeChildView(e.view);
   try{target.contentView.addChildView(e.view);e.owner=target;}catch(error){previous.contentView.addChildView(e.view);throw error;}
  });
 }
 async suspendAll(reason){return Promise.allSettled([...this.entries.keys()].map(id=>this.hide(id,reason)));}
 async remove(id){const e=this.entries.get(id);if(!e)return;this.entries.delete(id);try{await this.run(e,async()=>{e.view.setVisible(false);await e.adapter?.suspend('dispose');});}finally{try{await e.adapter?.dispose();}finally{if(!e.owner.isDestroyed())e.owner.contentView.removeChildView(e.view);if(!e.view.webContents.isDestroyed())e.view.webContents.close();}}}
 async dispose(){this.closed=true;return Promise.allSettled([...this.entries.keys()].map(id=>this.remove(id)));}
}
module.exports={ModuleHost};
