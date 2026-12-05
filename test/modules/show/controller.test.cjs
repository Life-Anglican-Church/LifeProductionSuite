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

test('suspension during pending verification prevents dispatch',async()=>{
 let hold=false,release,entered;const waiting=new Promise(r=>entered=r);const calls=[];
 const c=createController({transport:async(a,route,opts)=>{
  calls.push({route,opts});
  if(route==='/version')return [200,'{"api_version":1}'];
  if(hold&&route==='/v1/playlist/active'){entered();await new Promise(r=>release=r);}
  return [200,'{}'];
 }});
 c.configure({address:'http://localhost'});c.resume();await c.poll();c.arm();hold=true;
 const command=c.command('/v1/trigger/next',c.fingerprint());await waiting;c.suspend();release();
 assert.equal((await command)[0],0);assert.equal(calls.some(x=>x.opts.allowCommand),false);
});
test('playlist cue requires matching visible item identity',async()=>{
 const calls=[];const c=createController({transport:async(a,route,opts)=>{
  calls.push({route,opts});
  if(route==='/version')return [200,'{"api_version":1}'];
  if(route==='/v1/playlist/list-a')return [200,JSON.stringify({items:[{id:{index:0,uuid:'item-a'},type:'presentation'}]})];
  return [200,'{}'];
 }});
 c.configure({address:'http://localhost'});c.resume();await c.poll();c.arm();
 const route='/v1/playlist/list-a/0/trigger';
 assert.equal((await c.command(route,c.fingerprint(),{uuid:'wrong'}))[0],0);
 assert.equal(calls.some(x=>x.opts.allowCommand),false);
 assert.equal((await c.command(route,c.fingerprint(),{uuid:'ITEM-A'}))[0],200);
});
test('direct slide rejects mismatched presentation or text',async()=>{
 const calls=[];const c=createController({transport:async(a,route,opts)=>{
  calls.push({route,opts});
  const data={'/version':{api_version:1},'/v1/playlist/active':{presentation:{playlist_item:{presentation_info:{}}}},'/v1/presentation/slide_index':{presentation_index:{presentation_id:{uuid:'p-a'},index:0}},'/v1/presentation/active':{presentation:{id:{uuid:'p-a'},groups:[{slides:[{text:'Expected'}]}]}}};
  return [200,JSON.stringify(data[route]||{})];
 }});
 c.configure({address:'http://localhost'});c.resume();await c.poll();c.arm();
 const route='/v1/presentation/active/0/trigger';
 assert.equal((await c.command(route,c.fingerprint(),{presentationId:'wrong',slideText:'Expected'}))[0],0);
 assert.equal((await c.command(route,c.fingerprint(),{presentationId:'p-a',slideText:'Wrong'}))[0],0);
 assert.equal(calls.some(x=>x.opts.allowCommand),false);
 assert.equal((await c.command(route,c.fingerprint(),{presentationId:'P-A',slideText:'Expected'}))[0],200);
});

test('prop commands require a matching freshly observed activation state',async()=>{
 let active=false;const calls=[];
 const c=createController({transport:async(a,route,opts)=>{
  calls.push({route,opts});
  if(route==='/version')return [200,'{"api_version":1}'];
  if(route==='/v1/props')return [200,JSON.stringify([{id:{uuid:'prop-a'},is_active:active}])];
  if(route==='/v1/prop/prop-a/trigger')active=true;
  if(route==='/v1/prop/prop-a/clear')active=false;
  return [200,'{}'];
 }});
 c.configure({address:'http://localhost'});c.resume();await c.poll();c.arm();
 assert.equal((await c.command('/v1/prop/prop-a/clear',c.fingerprint()))[0],0);
 assert.equal((await c.command('/v1/prop/missing/trigger',c.fingerprint()))[0],0);
 assert.equal(calls.some(x=>x.opts.allowCommand),false);
 assert.equal((await c.command('/v1/prop/prop-a/trigger',c.fingerprint()))[0],200);
 assert.equal((await c.command('/v1/prop/prop-a/trigger',c.fingerprint()))[0],0);
 assert.equal((await c.command('/v1/prop/prop-a/clear',c.fingerprint()))[0],200);
 assert.equal(calls.filter(x=>x.opts.allowCommand).length,2);
});

test('arrangement and group UUID casing does not alter verified slide order',async()=>{
 const calls=[];
 const data={'/version':{api_version:1},'/v1/playlist/active':{presentation:{playlist_item:{presentation_info:{arrangement_uuid:'ARR-A',arrangement_name:'Service'}}}},'/v1/presentation/slide_index':{presentation_index:{presentation_id:{uuid:'P-A'},index:0}},'/v1/presentation/active':{presentation:{id:{uuid:'p-a'},arrangements:[{id:{uuid:'arr-a'},groups:['GROUP-B','GROUP-A']}],groups:[{id:{uuid:'group-a'},slides:[{text:'Second'}]},{id:{uuid:'group-b'},slides:[{text:'First'}]}]}}};
 const c=createController({transport:async(a,route,opts)=>{calls.push({route,opts});return [200,JSON.stringify(data[route]||{})];}});
 c.configure({address:'http://localhost'});c.resume();await c.poll();c.arm();
 const route='/v1/presentation/active/0/trigger',target={presentationId:'p-a',arrangementId:'arr-a',arrangementName:'Service',slideText:'First'};
 assert.equal((await c.command(route,c.fingerprint(),{...target,slideText:'Second'}))[0],0);
 assert.equal(calls.some(x=>x.opts.allowCommand),false);
 assert.equal((await c.command(route,c.fingerprint(),target))[0],200);
});
