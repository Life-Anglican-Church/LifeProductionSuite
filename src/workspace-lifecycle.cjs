'use strict';
function sanitize(rect,size){if(!rect||!Array.isArray(size)||size.length!==2)return null;const {x,y,width,height}=rect;if(![x,y,width,height,...size].every(Number.isFinite))return null;const [w,h]=size;const left=Math.max(0,Math.min(w,Math.floor(x))),top=Math.max(0,Math.min(h,Math.floor(y)));const right=Math.min(w,Math.floor(x+width)),bottom=Math.min(h,Math.floor(y+height));return right>left&&bottom>top?{x:left,y:top,width:right-left,height:bottom-top}:null;}
class WorkspaceLifecycle{
 constructor(host,ids){this.host=host;this.ids=ids;this.blocks=new Set();this.rects={};this.detached=new Map();this.closed=false;this.chain=Promise.resolve();this.revision=0;this.pendingUpdate=null;}
 enqueue(fn){const next=this.chain.catch(()=>{}).then(fn);this.chain=next;return next;}
 update(rects,size){if(this.closed)return Promise.resolve();this.rects=Object.fromEntries(this.ids.flatMap(id=>{const r=sanitize(rects?.[id],size);return r?[[id,r]]:[]}));this.revision++;if(!this.pendingUpdate){this.pendingUpdate=this.enqueue(async()=>{try{let revision;do{revision=this.revision;await this.reconcile();}while(revision!==this.revision&&!this.closed&&!this.blocks.size);}finally{this.pendingUpdate=null;}});}return this.pendingUpdate;}
 block(reason){this.blocks.add(reason);const suspension=this.host.suspendAll(reason);return this.enqueue(()=>suspension);}
 unblock(reason){this.blocks.delete(reason);return this.enqueue(()=>this.reconcile());}
 setDetached(id,rect,size){if(!this.ids.includes(id)||this.closed)return Promise.resolve();this.detached.set(id,sanitize(rect,size));return this.enqueue(()=>this.reconcile());}
 clearDetached(id){this.detached.delete(id);return this.enqueue(()=>this.reconcile());}
 geometry(id){return this.detached.has(id)?this.detached.get(id):this.rects[id];}
 async reconcile(){if(this.closed||this.blocks.size)return;for(const id of this.ids){if(this.closed||this.blocks.size)return;if(!this.geometry(id)){await this.host.hide(id);continue;}await this.host.mount(id);if(this.closed||this.blocks.size){await this.host.hide(id,'blocked');return;}if(!this.geometry(id)){await this.host.hide(id);continue;}await this.host.show(id,this.geometry(id));if(this.closed||this.blocks.size){await this.host.hide(id,'blocked');return;}}}
 close(){if(this.closePromise)return this.closePromise;this.closed=true;const suspension=this.host.suspendAll('shutdown');this.closePromise=this.enqueue(async()=>{try{await suspension;}finally{return this.host.dispose();}});return this.closePromise;}
}
module.exports={WorkspaceLifecycle,sanitize};
