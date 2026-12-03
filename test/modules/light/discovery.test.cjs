'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {parseReply,broadcastTargets,discover}=require('../../../src/modules/light/discovery.cjs');
const reply=Buffer.from(JSON.stringify({service:'lifeac-lighting',url:'https://192.168.1.5:47832/',name:'Lighting'}));
test('valid reply and spoofed origin',()=>{
 assert.equal(parseReply(reply,{address:'192.168.1.5'}).origin,'https://192.168.1.5:47832');
 assert.equal(parseReply(reply,{address:'192.168.1.6'}),null);
 assert.equal(parseReply(Buffer.alloc(4097),{address:'192.168.1.5'}),null);
});
test('interface broadcast addresses',()=>{
 assert.deepEqual(broadcastTargets({eth:[{family:'IPv4',address:'192.168.1.5',netmask:'255.255.255.0',internal:false}]}),['255.255.255.255','192.168.1.255']);
});
test('cancellation closes socket and deduplicates replies',async()=>{
 const controller=new AbortController(),socket=new EventEmitter();let closed=0;
 socket.bind=(_p,_a,cb)=>cb();socket.setBroadcast=()=>{};socket.send=()=>{};socket.close=()=>closed++;
 const pending=discover({signal:controller.signal,createSocket:()=>socket,targets:[]});
 socket.emit('message',reply,{address:'192.168.1.5'});socket.emit('message',reply,{address:'192.168.1.5'});
 controller.abort();assert.equal((await pending).length,1);assert.equal(closed,1);
});

const {rememberedTargets}=require('../../../src/modules/light/discovery.cjs');
test('remembered hostname resolves IPv4 and local alias without granting trust',async()=>{
 const names=[];const result=await rememberedTargets('https://lighting:47832',{lookup:async n=>{names.push(n);return [{address:'192.168.1.20'},{address:'::1'}];}});
 assert.deepEqual(names,['lighting','lighting.local']);assert.deepEqual(result,['192.168.1.20']);
});
test('remembered lookup times out and respects cancellation',async()=>{
 const lookup=()=>new Promise(()=>{});
 assert.deepEqual(await rememberedTargets('https://lighting:47832',{lookup,timeout:5}),[]);
 const controller=new AbortController();const pending=rememberedTargets('https://lighting:47832',{lookup,signal:controller.signal});controller.abort();assert.deepEqual(await pending,[]);
});
