'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {SwitchEngine}=require('../../../src/modules/switch/engine.cjs');
const token='a'.repeat(32);
function fixture(){
 const calls=[];let armed=false;
 const engine=new SwitchEngine(async(host,code,id,action,body)=>{
  calls.push({id,action,body});
  if(action==='arm')armed=true;
  if(action==='disarm')armed=false;
  return {ok:true,armed,state:{inputs:[{id:1,name:'Camera'}],preview:1,program:2,dsk:false,transitioning:false}};
 });
 return {engine,calls};
}
async function ready(e){await e.pair('127.0.0.1',token);await e.resume();await e.poll;await new Promise(setImmediate);}
test('resume observes, suspend disarms, resume never arms',async t=>{
 const {engine:e,calls}=fixture();t.after(()=>e.suspend());await ready(e);
 assert.equal(await e.command('cut'),false);
 assert.equal(await e.command('arm'),true);await e.suspend();
 assert.equal(e.snapshot().armed,false);assert.equal(calls.filter(c=>c.action==='disarm').length,1);
 await e.resume();assert.equal(e.snapshot().armed,false);assert.equal(calls.filter(c=>c.action==='arm').length,1);
});
test('suspend during pending arm releases original session',async t=>{
 const {engine:e,calls}=fixture();t.after(()=>e.suspend());await ready(e);
 const original=e.request;let unblock;
 e.request=async(...args)=>{if(args[3]==='arm')await new Promise(r=>unblock=r);return original(...args);};
 const arm=e.command('arm');await Promise.resolve();const suspension=e.suspend();
 assert.equal(e.snapshot().armed,false);unblock();assert.equal(await arm,false);await suspension;
 assert.equal(calls.find(c=>c.action==='arm').id,calls.find(c=>c.action==='disarm').id);
});
test('invalid pairing rejected without network',async()=>{
 const {engine:e,calls}=fixture();await assert.rejects(e.pair('example.com',token));assert.equal(calls.length,0);
});

test('failed remote disarm prevents rearm until explicit retry',async t=>{
 const {engine:e,calls}=fixture();t.after(()=>e.suspend());await ready(e);
 assert.equal(await e.command('arm'),true);
 const original=e.request;let fail=true;
 e.request=async(...args)=>{if(args[3]==='disarm'&&fail)throw Error('Offline');return original(...args);};
 await e.suspend();assert.equal(e.snapshot().armed,false);assert.ok(e.uncertain);
 await e.resume();await e.poll;await new Promise(setImmediate);
 assert.equal(await e.command('arm'),false);
 await assert.rejects(e.pair('127.0.0.2',token));
 fail=false;await e.disarm();assert.equal(e.uncertain,null);
 assert.equal(calls.filter(c=>c.action==='arm').length,1);
});

test('concurrent resume creates only one polling timer',async t=>{
 const {engine:e}=fixture();t.after(()=>e.suspend());
 await Promise.all([e.resume(),e.resume()]);
 const timer=e.timer;await e.resume();assert.equal(e.timer,timer);
 await e.suspend();assert.equal(e.timer,null);
});
test('suspend invalidates unfinished resume',async()=>{
 const {engine:e}=fixture();const resume=e.resume();await e.suspend();await resume;
 assert.equal(e.active,false);assert.equal(e.timer,null);
});

test('missing command acknowledgement fails closed',async t=>{
 const {engine:e}=fixture();t.after(()=>e.suspend());await ready(e);
 const original=e.request;e.request=(...args)=>args[3]==='arm'?Promise.resolve({}):original(...args);
 assert.equal(await e.command('arm'),false);assert.equal(e.armed,false);
});

test('suspension prevents a queued command from reaching the booth', async t => {
 const {engine, calls} = fixture();
 t.after(() => engine.suspend());
 await ready(engine);
 assert.equal(await engine.command('arm'), true);
 await engine.poll;
 const command = engine.command('cut');
 const suspension = engine.suspend();
 assert.equal(engine.snapshot().armed, false);
 assert.equal(await command, false);
 await suspension;
 assert.equal(calls.filter(call => call.action === 'cut').length, 0);
 assert.equal(calls.filter(call => call.action === 'disarm').length, 1);
});
