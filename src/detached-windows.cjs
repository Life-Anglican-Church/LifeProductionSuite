'use strict';
const {placeWindow}=require('./window-placement.cjs');
class DetachedWindows{
 constructor({host,main,createWindow,displays,primaryId,onBounds=()=>{}}){Object.assign(this,{host,main,createWindow,displays,primaryId,onBounds});this.windows=new Map();this.chain=Promise.resolve();this.closed=false;}
 run(fn){const next=this.chain.catch(()=>{}).then(fn);this.chain=next;return next;}
 detach(id,saved){return this.run(async()=>{
  if(this.closed)throw Error('Detached windows closed');if(this.windows.has(id))return;
  const win=this.createWindow(id,placeWindow(saved,this.displays(),this.primaryId()));const entry={win,closing:false};this.windows.set(id,entry);
  try{await this.host.transfer(id,win);}catch(error){this.windows.delete(id);win.destroy();throw error;}
  win.on('close',event=>{if(entry.closing)return;event.preventDefault();void this.dock(id).catch(()=>{});});
  for(const event of ['move','resize'])win.on(event,()=>{if(!win.isDestroyed())this.onBounds(id,win.getBounds());});
  win.show();
 });}
 dock(id){return this.run(async()=>{const e=this.windows.get(id);if(!e)return;await this.host.transfer(id,this.main);this.windows.delete(id);e.closing=true;if(!e.win.isDestroyed()){this.onBounds(id,e.win.getBounds());e.win.destroy();}});}
 has(id){return this.windows.has(id);}
 close(){this.closed=true;return this.run(async()=>{for(const [id,e] of this.windows){await this.host.remove(id);e.closing=true;if(!e.win.isDestroyed())e.win.destroy();this.windows.delete(id);}});}
}
module.exports={DetachedWindows};
