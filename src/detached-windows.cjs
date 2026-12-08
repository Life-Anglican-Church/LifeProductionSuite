'use strict';
const {placeWindow}=require('./window-placement.cjs');
class DetachedWindows{
 constructor({host,main,createWindow,displays,primaryId,onBounds=()=>{},onDock=()=>{},onVisibility=()=>{},canDock=()=>true,requestDock}){Object.assign(this,{host,main,createWindow,displays,primaryId,onBounds,onDock,onVisibility,canDock,requestDock});this.windows=new Map();this.chain=Promise.resolve();this.closed=false;}
 run(fn){const next=this.chain.catch(()=>{}).then(fn);this.chain=next;return next;}
 detach(id,saved){return this.run(async()=>{
  if(this.closed)throw Error('Detached windows closed');if(this.windows.has(id))return;
  const win=this.createWindow(id,placeWindow(saved,this.displays(),this.primaryId()));const entry={win,closing:false};this.windows.set(id,entry);
  try{await this.host.transfer(id,win);}catch(error){this.windows.delete(id);if(!win.isDestroyed())win.destroy();throw error;}
  win.on('closed',()=>{if(entry.closing||this.windows.get(id)!==entry)return;this.windows.delete(id);void this.host.hide?.(id,'window-closed')?.catch(()=>{});void this.run(async()=>{try{await this.host.transfer(id,this.main);}catch{await this.host.remove(id);}finally{this.onDock(id);}}).catch(()=>{});});
  win.on('close',event=>{if(entry.closing)return;event.preventDefault();if(this.canDock(id))void (this.requestDock?.(id)??this.dock(id)).catch(()=>{});});
  for(const event of ['move','resize'])win.on(event,()=>{if(!win.isDestroyed()&&!win.isMinimized()&&!win.isMaximized?.())this.onBounds(id,win.getBounds());});
  for(const event of ['minimize','hide'])win.on(event,()=>this.onVisibility(id,false));
  for(const event of ['restore','show','resize'])win.on(event,()=>this.onVisibility(id,!win.isDestroyed()&&win.isVisible()&&!win.isMinimized()));
  win.show();
 });}
 dock(id){return this.run(async()=>{const e=this.windows.get(id);if(!e||this.closed)return;if(!this.canDock(id))throw Error('Unlock workspace to redock');this.onVisibility(id,false);await this.host.transfer(id,this.main);this.windows.delete(id);e.closing=true;if(!e.win.isDestroyed()){this.onBounds(id,e.win.getNormalBounds?.()??e.win.getBounds());e.win.destroy();}this.onDock(id);});}
 owner(id){return this.windows.get(id)?.win;}
 rehome(){for(const {win} of this.windows.values()){if(win.isDestroyed()||win.isMinimized())continue;const bounds=win.getNormalBounds();const next=placeWindow(bounds,this.displays(),this.primaryId());if(['x','y','width','height'].some(key=>bounds[key]!==next[key]))win.setBounds(next);}}
 has(id){return this.windows.has(id);}
 geometry(id){const e=this.windows.get(id);if(!e||e.win.isDestroyed()||!e.win.isVisible()||e.win.isMinimized())return null;const [width,height]=e.win.getContentSize();return {x:0,y:0,width,height};}
 close(){this.closed=true;for(const id of this.windows.keys())void this.host.hide?.(id,'window-closed')?.catch(()=>{});return this.run(async()=>{for(const [id,e] of this.windows){await this.host.remove(id);e.closing=true;if(!e.win.isDestroyed())e.win.destroy();this.windows.delete(id);}});}
}
module.exports={DetachedWindows};
