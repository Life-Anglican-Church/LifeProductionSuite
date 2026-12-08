'use strict';

const {pathToFileURL} = require('node:url');
const {allowNavigation} = require('./navigation-policy.cjs');

function deniedNavigation(contents, permit) {
 contents.setWindowOpenHandler(() => ({action: 'deny'}));
 // Electron supplies the navigation details on the first event argument.
 contents.on('will-navigate', event => {
  if (!permit(event.url, true)) event.preventDefault();
 });
 for (const name of ['will-frame-navigate', 'will-redirect']) {
  contents.on(name, event => {
   if (!permit(event.url, event.isMainFrame === true)) event.preventDefault();
  });
 }
}

class ModuleHost {
 constructor(window, registry, report = () => {}, createView = options => new (require('electron').WebContentsView)(options)) {
  this.window = window;
  this.registry = registry;
  this.report = report;
  this.createView = createView;
  this.entries = new Map();
  this.closed = false;
 }

 mount(id, owner = this.window) {
  if (this.closed) return Promise.reject(Error('Module host closed'));
  if (this.entries.has(id)) return this.entries.get(id).loading;
  const spec = this.registry[id];
  if (!spec) return Promise.reject(Error('Unknown module'));

  const view = this.createView({webPreferences: {
   sandbox: true, contextIsolation: true, nodeIntegration: false,
   partition: 'suite-preview-' + id, preload: spec.preload
  }});
  const wc = view.webContents;
  const entry = {view, owner, ready: false, failed: false, removed: false, want: false,
   epoch: 0, mountAbort: new AbortController(), suspension: Promise.resolve(), resume: Promise.resolve()};
  this.entries.set(id, entry);
  this.report(id, 'loading');
  const local = pathToFileURL(spec.entry).href;
  deniedNavigation(wc, (url, main) => allowNavigation({
   id, url, main, local, verifiedOrigin: () => entry.adapter?.verifiedOrigin?.()
  }));
  const cancelDownload = event => event.preventDefault();
  const session = wc.session;
  session.on('will-download', cancelDownload);
  session.setPermissionCheckHandler(() => false);
  session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  entry.detachListeners = () => session.removeListener('will-download', cancelDownload);
  wc.on('render-process-gone', () => this.fail(id, entry, 'renderer-crash'));
  wc.on('did-start-navigation', event => {
   if (entry.ready && event.isMainFrame && !event.isSameDocument &&
       (entry.adapter?.allowDocumentChange?.(event.url) === false || (event.url === local && id !== 'light'))) {
    this.fail(id, entry, 'renderer-reload');
   }
  });

  entry.loading = Promise.resolve().then(async () => {
   try {
    view.setVisible(false);
    owner.contentView.addChildView(view);
    const signal = entry.mountAbort.signal;
    entry.adapter = await spec.create({id, webContents: wc, owner: () => entry.owner, signal});
    if (signal.aborted) entry.adapter.deactivate?.(signal.reason);
    if (entry.removed || entry.failed || this.closed) throw Error('Module load interrupted');
    await entry.adapter.mount(view, {signal});
    if (signal.aborted) {
     entry.adapter.deactivate?.(signal.reason);
     await entry.adapter.suspend(signal.reason);
    }
    if (entry.removed || entry.failed || this.closed) throw Error('Module load interrupted');
    await wc.loadFile(spec.entry);
    if (entry.removed || entry.failed) throw Error('Module load interrupted');
    entry.ready = true;
    this.report(id, 'ready');
    return entry;
   } catch {
    this.fail(id, entry, 'mount-failed');
    await this.cleanup(entry).catch(() => {});
    throw Error('Module could not be loaded');
   }
  });
  return entry.loading;
 }

 fail(id, entry, reason) {
  if (entry.failed || entry.removed) return;
  entry.failed = true;
  void this.hide(id, reason).catch(() => {});
  this.report(id, 'failed');
 }

 async retry(id) {
  const owner = this.entries.get(id)?.owner ?? this.window;
  await this.remove(id);
  return this.mount(id, owner.isDestroyed() ? this.window : owner);
 }

 show(id, bounds) {
  const entry = this.entries.get(id);
  if (this.closed || !entry?.ready || entry.failed || entry.removed || entry.moving) return;
  if (!entry.bounds || ['x', 'y', 'width', 'height'].some(key => entry.bounds[key] !== bounds[key])) {
   entry.view.setBounds(bounds);
   entry.bounds = bounds;
  }
  if (entry.want) return entry.resume;
  entry.want = true;
  const epoch = ++entry.epoch;
  const controller = new AbortController();
  entry.resumeAbort = controller;
  const current = () => epoch === entry.epoch && !controller.signal.aborted && !this.closed && !entry.failed && !entry.removed;
  entry.resume = Promise.all([entry.resume, entry.suspension]).then(async () => {
   if (!current()) return;
   try { await entry.adapter.resume({signal: controller.signal}); }
   finally {
    if (!current()) {
     // Even an adapter that completed after cancellation must leave control inactive.
     this.deactivate(id, entry, controller.signal.reason ?? 'resume-interrupted');
     await entry.suspension.catch(() => {});
     try { await entry.adapter.suspend(controller.signal.reason ?? 'resume-interrupted'); }
     catch { this.fail(id, entry, 'resume-cleanup-failed'); }
    }
   }
   if (current()) entry.view.setVisible(true);
  }).catch(() => {
   if (current()) this.fail(id, entry, 'resume-failed');
  });
  return entry.resume;
 }

 deactivate(id, entry, reason) {
  try { entry.adapter?.deactivate?.(reason); }
  catch {
   entry.failed = true;
   this.report(id, 'failed');
  }
 }

 hide(id, reason = 'hidden') {
  const entry = this.entries.get(id);
  if (!entry) return;
  const wanted = entry.want;
  entry.want = false;
  if (wanted) entry.epoch++;
  entry.resumeAbort?.abort(reason);
  if (!entry.ready) entry.mountAbort.abort(reason);
  this.deactivate(id, entry, reason);
  if (!wanted) return entry.suspension;
  if (!entry.view.webContents.isDestroyed()) entry.view.setVisible(false);
  // Adapters without a separate hook may still revoke in the synchronous part of suspend.
  try { entry.suspension = Promise.resolve(entry.adapter.suspend(reason)); }
  catch (error) { entry.suspension = Promise.reject(error); }
  return entry.suspension;
 }

 async transfer(id, target) {
  const entry = this.entries.get(id);
  if (this.closed || !entry || entry.moving || (!entry.ready && !entry.failed) || target.isDestroyed()) throw Error('Module unavailable');
  entry.moving = true;
  try {
   await this.hide(id, 'window-transfer');
   await entry.resume;
   if (this.closed || entry.removed || target.isDestroyed()) throw Error('Transfer cancelled');
   const previous = entry.owner;
   if (previous === target) return;
   if (entry.view.webContents.isDestroyed() && entry.ready && !entry.failed) throw Error('Module view was destroyed');
   if (!entry.view.webContents.isDestroyed()) {
    if (!previous.isDestroyed()) previous.contentView.removeChildView(entry.view);
    try { target.contentView.addChildView(entry.view); }
    catch (error) {
     if (!previous.isDestroyed()) previous.contentView.addChildView(entry.view);
     throw error;
    }
   }
   entry.owner = target;
   entry.bounds = null;
  } finally { entry.moving = false; }
 }

 suspendAll(reason) {
  return Promise.allSettled([...this.entries.keys()].map(id => this.hide(id, reason)));
 }

 cleanup(entry) {
  if (entry.cleanup) return entry.cleanup;
  entry.cleanup = (async () => {
   await Promise.allSettled([entry.resume, entry.suspension]);
   try { await entry.adapter?.dispose(); }
   finally {
    entry.detachListeners();
    if (!entry.view.webContents.isDestroyed()) {
     if (!entry.owner.isDestroyed()) entry.owner.contentView.removeChildView(entry.view);
     entry.view.webContents.close();
    }
   }
  })();
  return entry.cleanup;
 }

 remove(id) {
  const entry = this.entries.get(id);
  if (!entry) return;
  if (entry.removal) return entry.removal;
  entry.removed = true;
  void this.hide(id, 'dispose')?.catch(() => {});
  entry.removal = (async () => {
   await entry.loading.catch(() => {});
   try { await this.cleanup(entry); }
   finally { this.entries.delete(id); }
  })();
  return entry.removal;
 }

 dispose() {
  this.closed = true;
  return Promise.allSettled([...this.entries.keys()].map(id => this.remove(id)));
 }
}

module.exports = {ModuleHost, deniedNavigation};
