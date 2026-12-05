'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {session}=require('../../../src/modules/show/socket.cjs');
class Socket extends EventEmitter{
 sent=[];terminated=false;
 send(raw,cb){this.sent.push(JSON.parse(raw));cb?.();}
 terminate(){this.terminated=true;}
 close(code){this.emit('close',code);}
 message(data){this.emit('message',JSON.stringify(data));}
}
function setup(overrides={}){
 const socket=new Socket(),events=[];
 const cancel=session({address:'http://localhost',port:1025,password:'test',mode:'logo',authorized:()=>true,createSocket:()=>socket,onEvent:(...args)=>events.push(args),...overrides});
 socket.emit('open');
 return {socket,events,cancel};
}
test('logo requires authenticated controller',()=>{
 const {socket,events}=setup();
 socket.message({action:'authenticate',authenticated:1,controller:0});
 assert.equal(socket.sent.length,1);assert.equal(events[0][0],'error');assert.ok(socket.terminated);
});
test('logo rechecks authorization immediately before dispatch',()=>{
 let armed=true;const {socket,events}=setup({authorized:()=>armed});
 armed=false;socket.message({action:'authenticate',authenticated:1,controller:1});
 assert.equal(socket.sent.length,1);assert.equal(events[0][0],'cancelled');
});
test('authenticated logo submitted once, never claims verified output',()=>{
 const {socket,events}=setup();
 const auth={action:'authenticate',authenticated:1,controller:1};
 socket.message(auth);socket.message(auth);
 assert.deepEqual(socket.sent.map(x=>x.action),['authenticate','clearToLogo']);
 assert.equal(events[0][0],'submitted');assert.equal(events.length,1);
});
test('abort before authentication prevents logo',()=>{
 const controller=new AbortController();const {socket,events}=setup({signal:controller.signal});
 controller.abort();socket.message({action:'authenticate',authenticated:1,controller:1});
 assert.equal(socket.sent.length,1);assert.equal(events[0][0],'cancelled');
});
test('stage authenticates, selects unique layout, streams and cancels',()=>{
 const {socket,events,cancel}=setup({mode:'stage',layout:'Worship',authorized:()=>false});
 socket.message({acn:'ath',ath:1});
 socket.message({acn:'asl',ary:[{nme:'Worship',uid:'abc'}]});
 socket.message({RVLiveStream_action:'RVLiveStream_frameData',RVLiveStream_frameData:'/9j/AAAA'});
 assert.deepEqual(socket.sent.map(x=>x.acn),['ath','asl','fv']);
 assert.deepEqual(events.map(x=>x[0]),['waiting','frame']);
 cancel();socket.message({RVLiveStream_action:'RVLiveStream_frameData',RVLiveStream_frameData:'/9j/AAAA'});
 assert.equal(events.length,3);
});
test('ambiguous stage layout rejected',()=>{
 const {socket,events}=setup({mode:'stage',layout:'Worship'});
 socket.message({acn:'ath',ath:1});socket.message({acn:'asl',ary:[{nme:'Worship',uid:'a'},{nme:'Worship',uid:'b'}]});
 assert.equal(socket.sent.length,2);assert.equal(events[0][0],'error');
});
