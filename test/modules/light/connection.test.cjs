'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createConnection}=require('../../../src/modules/light/connection.cjs');
const pin=Array(32).fill('AB').join(':'),origin='https://host:47832';
function setup(overrides={}){
 let identity=null,approvals=0;
 const vault={identity:()=>identity,available:()=>true,trust:i=>identity=i};
 const connection=createConnection({vault,inspect:async()=>({origin,name:'Host',fingerprint:pin}),approve:async()=>{approvals++;return true;},...overrides});
 return {connection,approvals:()=>approvals};
}
test('first connection requires approval; matching pin reconnects',async()=>{
 const {connection,approvals}=setup();await connection.connect('host');assert.equal(connection.current.fingerprint,pin);await connection.connect('host');assert.equal(approvals(),1);
});
test('declined trust never activates host',async()=>{
 const {connection}=setup({approve:async()=>false});await assert.rejects(connection.connect('host'));assert.equal(connection.current,null);
});
test('cancelled inspection cannot activate or approve',async()=>{
 let finish;const {connection,approvals}=setup({inspect:()=>new Promise(r=>finish=r)});
 const pending=connection.connect('host');connection.cancel();finish({origin,fingerprint:pin});await assert.rejects(pending);assert.equal(connection.current,null);assert.equal(approvals(),0);
});
test('dispose during approval prevents connection',async()=>{
 let entered,finish;const started=new Promise(r=>entered=r);
 const {connection}=setup({approve:()=>{entered();return new Promise(r=>finish=r);}});
 const pending=connection.connect('host');await started;connection.dispose();finish(true);await assert.rejects(pending);assert.equal(connection.current,null);await assert.rejects(connection.connect('host'));
});
test('mismatched probe origin fails closed',async()=>{
 const {connection}=setup({inspect:async()=>({origin:'https://other:47832',fingerprint:pin})});await assert.rejects(connection.connect('host'));assert.equal(connection.current,null);
});

test('cancellation aborts the transport signal',async()=>{
 let signal;
 const {connection}=setup({inspect:(_origin,options)=>{signal=options.signal;return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}));}});
 const pending=connection.connect('host');connection.cancel();await assert.rejects(pending);assert.equal(signal.aborted,true);assert.equal(connection.current,null);
});
test('same certificate on a different origin requires new explicit approval',async()=>{
 const vault={identity:()=>({origin:'https://other:47832',fingerprint:pin}),available:()=>false};
 const {connection}=setup({vault,approve:async()=>false});
 await assert.rejects(connection.connect('host'),/declined/);
});

test('background reconnect cannot approve a replacement or change an explicit HTTPS port',async()=>{
 const pin=Array(32).fill('AB').join(':'), saved={origin:'https://host',fingerprint:pin};
 let approvals=0,replacement=false;
 const vault={identity:()=>saved,available:()=>true,trust:()=>assert.fail('background reconnect must not rewrite identity')};
 const connection=createConnection({vault,approve:async()=>{approvals++;return true;},inspect:async origin=>{
  assert.equal(origin,saved.origin);
  return {...saved,fingerprint:replacement?Array(32).fill('CD').join(':'):pin};
 }});
 await connection.connect(saved.origin,{knownOnly:true});
 replacement=true;
 await assert.rejects(connection.connect(saved.origin,{knownOnly:true}),/changed/);
 assert.equal(approvals,0);
 assert.equal(connection.current,null);
});
