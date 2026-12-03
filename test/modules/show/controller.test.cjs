'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createController}=require('../../../src/modules/show/controller.cjs');
function setup(){
 let slide=1,time=1000,fail=false;const calls=[];
 const c=createController({now:()=>time,transport:async(address,route,opts)=>{
 calls.push({route,opts});
 if(fail)return [0,'offline'];
 if(route==='/version')return [200,'{"api_version":1}'];
 if(route==='/v1/trigger/next'){slide++;return [200,'{}'];}
 return [200,JSON.stringify({slide})];
 }});
 c.configure({address:'http://localhost'});c.resume();
 return {c,calls,change:()=>slide++,advance:()=>time+=5000,fail:()=>fail=true};
}
test('requires fresh observation and explicit arming',async()=>{
 const {c,calls}=setup();
 assert.equal(c.arm(),false);
 assert.equal((await c.command('/v1/trigger/next',''))[0],0);
 await c.poll();assert.equal(c.arm(),true);
 assert.equal((await c.command('/v1/trigger/next',c.fingerprint()))[0],200);
 assert.equal(c.state().armed,true);
 assert.equal(calls.filter(x=>x.opts.allowCommand).length,1);
});
test('changed show state blocks command and disarms',async()=>{
 const {c,calls,change}=setup();await c.poll();c.arm();change();
 assert.equal((await c.command('/v1/trigger/next',c.fingerprint()))[0],0);
 assert.equal(c.state().armed,false);assert.equal(calls.some(x=>x.opts.allowCommand),false);
});
test('suspend cancels session and resume never arms',async()=>{
 const {c}=setup();await c.poll();c.arm();
 const signal=c.sessionSignal();c.suspend();assert.equal(signal.aborted,true);
 c.resume();await c.poll();assert.equal(c.state().armed,false);
});
test('stale or failed observations deny commands',async()=>{
 const {c,advance,fail}=setup();await c.poll();c.arm();advance();
 assert.equal((await c.command('/v1/trigger/next',c.fingerprint()))[0],0);
 fail();await c.poll();assert.equal(c.state().armed,false);
});
test('observation cannot dispatch commands',async()=>{
 const {c,calls}=setup();await c.poll();c.arm();
 assert.equal((await c.observe('/v1/trigger/next'))[0],0);
 assert.equal(calls.some(x=>x.opts.allowCommand),false);
});
