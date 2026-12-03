'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {classify,endpoint,request}=require('../../../src/modules/show/transport.cjs');
test('separates observations, images and mutations',()=>{
 for(const p of ['/version','/v1/playlist/active','/v1/stage/layout_map','/v1/presentation/slide_index'])assert.equal(classify(p),'observe');
 for(const p of ['/v1/trigger/next','/v1/playlist/abc/2/trigger','/v1/stage/screen/abc/layout/def','/v1/prop/abc/clear'])assert.equal(classify(p),'command');
 assert.equal(classify('/v1/presentation/abc/thumbnail/1'),'image');
 for(const p of ['/v1/trigger/next?x=1','/v1/trigger/next\n','/v1/../version','/v1/trigger/%6eext','https://example.com/version'])assert.equal(classify(p),null);
});
test('rejects invalid hosts and ports',()=>{
 for(const host of ['file:///','http://user:pass@localhost','http://localhost/path','http://localhost/?q=1','http://localhost/#x'])assert.throws(()=>endpoint(host,'/version'));
 assert.throws(()=>endpoint('http://localhost','/version',65536));
 assert.equal(endpoint('https://localhost','/version',1234).href,'https://localhost:1234/version');
});
test('mock server: no unauthorized commands, no redirects, cancellation',async()=>{
 let calls=[];
 const server=http.createServer((req,res)=>{
  calls.push(req.url);
  if(req.url==='/version'){res.end('{"api_version":1}');return;}
  if(req.url==='/v1/playlists'){res.writeHead(302,{Location:'/v1/trigger/next'});res.end();return;}
  if(req.url==='/v1/trigger/next'){res.end('{}');return;}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const address='http://127.0.0.1:'+server.address().port;
 try{
  assert.equal((await request(address,'/v1/trigger/next'))[0],0);
  assert.deepEqual(calls,[]);
  assert.deepEqual(await request(address,'/version'),[200,'{"api_version":1}']);
  assert.equal((await request(address,'/v1/playlists'))[0],0);
  assert.equal(calls.includes('/v1/trigger/next'),false);
  assert.equal((await request(address,'/v1/trigger/next',{allowCommand:true}))[0],200);
  const controller=new AbortController();
  const pending=request(address,'/v1/macros',{signal:controller.signal});
  controller.abort();
  assert.equal((await pending)[0],0);
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
