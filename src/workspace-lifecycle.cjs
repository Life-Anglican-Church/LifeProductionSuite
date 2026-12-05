'use strict';

function sanitize(rect, size) {
 if (!rect || !Array.isArray(size) || size.length !== 2) return null;
 const {x, y, width, height} = rect;
 if (![x, y, width, height, ...size].every(Number.isFinite)) return null;
 const [w, h] = size;
 const left = Math.max(0, Math.min(w, Math.floor(x)));
 const top = Math.max(0, Math.min(h, Math.floor(y)));
 const right = Math.min(w, Math.floor(x + width));
 const bottom = Math.min(h, Math.floor(y + height));
 return right > left && bottom > top ? {x: left, y: top, width: right - left, height: bottom - top} : null;
}

class WorkspaceLifecycle {
 constructor(host, ids) {
  this.host = host;
  this.ids = ids;
  this.blocks = new Set();
  this.dockedBlocks = new Set();
  this.rects = {};
  this.detached = new Map();
  this.pending = new Map();
  this.closed = false;
 }

 geometry(id) {
  if (this.closed || this.blocks.size) return null;
  if (this.detached.has(id)) return this.detached.get(id);
  return this.dockedBlocks.size ? null : this.rects[id];
 }

 update(rects, size) {
  this.rects = Object.fromEntries(this.ids.flatMap(id => {
   const rect = sanitize(rects?.[id], size);
   return rect ? [[id, rect]] : [];
  }));
  return this.reconcile();
 }

 block(reason) {
  this.blocks.add(reason);
  return this.host.suspendAll(reason);
 }

 unblock(reason) {
  this.blocks.delete(reason);
  return this.reconcile();
 }

 setDockedBlock(reason, blocked) {
  if (blocked) this.dockedBlocks.add(reason);
  else this.dockedBlocks.delete(reason);
  return this.reconcile();
 }

 setDetached(id, rect, size) {
  this.detached.set(id, sanitize(rect, size));
  return this.reconcileModule(id);
 }

 clearDetached(id) {
  this.detached.delete(id);
  return this.reconcileModule(id);
 }

 reconcileModule(id) {
  if (!this.geometry(id)) return Promise.resolve(this.host.hide(id)).catch(() => {});
  if (this.pending.has(id)) {
   // Already mounted views can take new bounds while their resume is pending.
   return Promise.resolve(this.host.show(id, this.geometry(id))).catch(() => {});
  }
  const task = (async () => {
   try {
    await this.host.mount(id);
    const bounds = this.geometry(id);
    if (bounds) await this.host.show(id, bounds);
    else await this.host.hide(id);
   } catch {
    // The host reports per-panel failures. Other modules continue independently.
   } finally {
    this.pending.delete(id);
   }
  })();
  this.pending.set(id, task);
  return task;
 }

 reconcile() {
  return Promise.all(this.ids.map(id => this.reconcileModule(id)));
 }

 close() {
  if (this.closePromise) return this.closePromise;
  this.closed = true;
  this.closePromise = Promise.resolve(this.host.suspendAll('shutdown')).finally(() => this.host.dispose());
  return this.closePromise;
 }
}

module.exports = {WorkspaceLifecycle, sanitize};
