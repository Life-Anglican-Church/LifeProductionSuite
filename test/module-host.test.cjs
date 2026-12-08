'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const {resolve} = require('node:path');
const {ModuleHost} = require('../src/module-host.cjs');

const bounds = {x: 0, y: 0, width: 100, height: 100};
const deferred = () => Promise.withResolvers();
function owner() {
 const views = new Set();
 return {views, isDestroyed: () => false, contentView: {
  addChildView: view => views.add(view), removeChildView: view => views.delete(view)
 }};
}
function createView() {
 const session = new EventEmitter();
 session.setPermissionCheckHandler = session.setPermissionRequestHandler = () => {};
 const webContents = Object.assign(new EventEmitter(), {session, isDestroyed: () => false,
  setWindowOpenHandler() {}, async loadFile() {}, close() {}});
 return {webContents, setBounds() {}, setVisible(value) {this.visible = value;}};
}
function fixture(factories) {
 const window = owner();
 const modules = Object.fromEntries(Object.entries(factories).map(([id, create]) => [id,{entry:resolve(id+'.html'),create}]));
 return new ModuleHost(window, modules, undefined, createView);
}

test('hide aborts a pending resume and fences a late completion before a later show', async () => {
 const started=deferred(), continued=deferred();
 let grant=false, count=0;
 const host=fixture({light:()=>({
  async mount(){}, deactivate(){grant=false;}, async suspend(){grant=false;}, async dispose(){},
  async resume({signal}){
   if(++count===1){started.resolve(signal);await continued.promise;grant=true;}
  }
 })});
 const entry=await host.mount('light');
 const showing=host.show('light',bounds);
 const signal=await started.promise;
 await host.hide('light','locked');
 assert.equal(signal.aborted,true);
 assert.equal(grant,false);
 const fresh=host.show('light',bounds);
 assert.equal(entry.view.visible,false);
 continued.resolve();
 await Promise.all([showing,fresh]);
 assert.equal(grant,false);
 assert.equal(entry.view.visible,true);
 assert.equal(count,2);
 await host.dispose();
});

test('shutdown aborts pending creation and deactivates the returned adapter before disposal',async()=>{
 const created=deferred(), continuing=deferred();
 const calls=[];
 const host=fixture({light:async ({signal})=>{
  created.resolve(signal);
  await continuing.promise;
  return {deactivate(){calls.push('deactivate');},async mount(){calls.push('mount');},async dispose(){calls.push('dispose');}};
 }});
 const result=assert.rejects(host.mount('light'));
 const signal=await created.promise;
 const closing=host.dispose();
 assert.equal(signal.aborted,true);
 continuing.resolve();
 await Promise.all([closing,result]);
 assert.deepEqual(calls,['deactivate','dispose']);
});

test('a mount that completes after a global block is deactivated and suspended',async()=>{
 const mounting=deferred(), continuing=deferred();
 let granted=false;
 const host=fixture({light:()=>({
  async mount(_view,{signal}){mounting.resolve(signal);await continuing.promise;granted=true;},
  deactivate(){granted=false;},async suspend(){granted=false;},async dispose(){}
 })});
 const done=host.mount('light');
 const signal=await mounting.promise;
 await host.suspendAll('sleep');
 assert.equal(signal.aborted,true);
 continuing.resolve();
 await done;
 assert.equal(granted,false);
 await host.dispose();
});

test('transfer blocks geometry resume and slow suspension leaves other modules inhibited immediately',async()=>{
 const release=deferred();
 const trace=[];
 const host=fixture({
  switch:()=>({async mount(){},async resume(){trace.push('switch resume');},
   deactivate(){trace.push('switch revoke');},async suspend(){await release.promise;},async dispose(){}}),
  light:()=>({async mount(){},async resume(){},deactivate(){trace.push('light revoke');},async suspend(){},async dispose(){}})
 });
 await Promise.all(['switch','light'].map(id=>host.mount(id)));
 await Promise.all(['switch','light'].map(id=>host.show(id,bounds)));
 const target=owner();
 const moving=host.transfer('switch',target);
 assert.equal(host.show('switch',bounds),undefined);
 const locked=host.suspendAll('locked');
 assert.ok(trace.includes('light revoke'));
 assert.equal(trace.filter(v=>v==='switch resume').length,1);
 assert.equal(target.views.size,0);
 release.resolve();
 await Promise.all([moving,locked]);
 assert.equal(target.views.size,1);
 await host.dispose();
});
