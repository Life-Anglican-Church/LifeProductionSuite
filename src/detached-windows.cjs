'use strict';
const {placeWindow}=require('./window-placement.cjs');
class DetachedWindows{
 constructor({host,main,createWindow,displays,primaryId,onBounds=()=>{},onDock=()=>{},onVisibility=()=>{}}){Object.assign(this,{host,main,createWindow,displays,primaryId,onBounds,onDock,onVisibility});this.windows=new Map();this.chain=Promise.resolve();this.closed=false;}
 run(fn){const next=this.chain.catch(()=>{}).then(fn);this.chain=next;return next;}
 detach(id,saved){return this.run(async()=>{
  if(this.closed)throw Error('Detached windows closed');if(this.windows.has(id))return;
  const win=this.createWindow(id,placeWindow(saved,this.displays(),this.primaryId()));const entry={win,closing:false};this.windows.set(id,entry);
  try{await this.host.transfer(id,win);}catch(error){this.windows.delete(id);win.destroy();throw error;}
  win.on('close',event=>{if(entry.closing)return;event.preventDefault();void this.dock(id).catch(()=>{});});
  for(const event of ['move','resize'])win.on(event,()=>{if(!win.isDestroyed())this.onBounds(id,win.getBounds());});
  for(const event of ['minimize','hide'])win.on(event,()=>this.onVisibility(id,false));
  for(const event of ['restore','show','resize'])win.on(event,()=>this.onVisibility(id,!win.isDestroyed()&&win.isVisible()&&!win.isMinimized()));
  win.show();
 });}
 dock(id){return this.run(async()=>{const e=this.windows.get(id);if(!e)return;await this.host.transfer(id,this.main);this.windows.delete(id);e.closing=true;if(!e.win.isDestroyed()){this.onBounds(id,e.win.getBounds());e.win.destroy();}this.onDock(id);});}
 has(id){return this.windows.has(id);}
 geometry(id){const e=this.windows.get(id);if(!e||e.win.isDestroyed()||!e.win.isVisible()||e.win.isMinimized())return null;const [width,height]=e.win.getContentSize();return {x:0,y:0,width,height};}
 close(){this.closed=true;return this.run(async()=>{for(const [id,e] of this.windows){await this.host.remove(id);e.closing=true;if(!e.win.isDestroyed())e.win.destroy();this.windows.delete(id);}});}
}
module.exports={DetachedWindows};
