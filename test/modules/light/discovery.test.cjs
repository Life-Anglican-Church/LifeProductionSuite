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
