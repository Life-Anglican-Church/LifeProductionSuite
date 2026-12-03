'use strict';
// Host only explicitly registered local entry points. Adapters own all equipment I/O.
const {WebContentsView}=require('electron');
const path=require('node:path');
class ModuleHost {
 constructor(window,registry){this.window=window;this.registry=registry;this.entries=new Map();this.closed=false;}
 async mount(id){
  if(this.closed)throw Error('Host closed');
  if(this.entries.has(id))return this.entries.get(id);
  const spec=this.registry[id];if(!spec)throw Error('Unknown module');
  const view=new WebContentsView({webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,partition:'persist:suite-'+id,...(spec.preload?{preload:spec.preload}:{})}});
  const wc=view.webContents;const entry={view,adapter:null,visible:false,ready:false,failed:false,chain:Promise.resolve()};
  this.entries.set(id,entry);view.setVisible(false);this.window.contentView.addChildView(view);
  wc.setWindowOpenHandler(()=>({action:'deny'}));wc.on('will-navigate',e=>e.preventDefault());wc.session.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
  wc.on('render-process-gone',()=>{entry.failed=true;void this.hide(id,'renderer-crash').catch(()=>{});});
  try{entry.adapter=await spec.create({id,webContents:wc});await entry.adapter.mount(view);await wc.loadFile(path.resolve(spec.entry));entry.ready=true;return entry;}
  catch(error){await this.remove(id);throw error;}
 }
 run(entry,fn){const next=entry.chain.catch(()=>{}).then(fn);entry.chain=next;return next;}
 async show(id,bounds){const e=this.entries.get(id);if(!e||!e.ready||e.failed||this.closed)return;return this.run(e,async()=>{if(this.closed||e.failed)return;e.view.setBounds(bounds);if(!e.visible){await e.adapter.resume();e.visible=true;e.view.setVisible(true);}});}
 async hide(id,reason='hidden'){const e=this.entries.get(id);if(!e)return;return this.run(e,async()=>{e.view.setVisible(false);e.visible=false;await e.adapter?.suspend(reason);});}
 async suspendAll(reason){return Promise.allSettled([...this.entries.keys()].map(id=>this.hide(id,reason)));}
 async remove(id){const e=this.entries.get(id);if(!e)return;this.entries.delete(id);try{await this.run(e,async()=>{e.view.setVisible(false);await e.adapter?.suspend('dispose');});}finally{try{await e.adapter?.dispose();}finally{if(!this.window.isDestroyed())this.window.contentView.removeChildView(e.view);if(!e.view.webContents.isDestroyed())e.view.webContents.close();}}}
 async dispose(){this.closed=true;return Promise.allSettled([...this.entries.keys()].map(id=>this.remove(id)));}
}
module.exports={ModuleHost};
