'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {request}=require('../../../src/modules/switch/transport.cjs');
const token='a'.repeat(32),session='12345678-1234-1234-1234-123456789abc';
test('invalid host, token and action rejected before network',async()=>{
 await assert.rejects(request('example.com',token,session,'state'));
 await assert.rejects(request('127.0.0.1','bad',session,'state'));
 await assert.rejects(request('127.0.0.1',token,session,'unknown'));
});
test('authenticated HTTP protocol and response limits',async t=>{
 const seen=[];
 const server=http.createServer(async(req,res)=>{
  let body='';for await(const chunk of req)body+=chunk;
  seen.push({method:req.method,url:req.url,auth:req.headers.authorization,session:req.headers['x-lifeswitch-session'],body});
  if(req.url==='/state')return res.end(JSON.stringify({state:null,armed:false}));
  if(req.url==='/arm'){res.statusCode=409;return res.end('{}');}
  if(req.url==='/preview')return res.end('x'.repeat(70000));
  if(req.url==='/auto')return res.end('not json');
  res.end('{"ok":true}');
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(8765,'127.0.0.1',resolve);});
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 assert.deepEqual(await request('127.0.0.1',token,session,'state'),{state:null,armed:false});
 assert.deepEqual(await request('127.0.0.1',token,session,'cut',{preview:2,program:1}),{ok:true});
 assert.equal(seen[0].auth,'Bearer '+token);assert.equal(seen[0].session,session);
 assert.equal(seen[0].method,'GET');assert.equal(seen[1].method,'POST');
 assert.deepEqual(JSON.parse(seen[1].body),{preview:2,program:1});
 await assert.rejects(request('127.0.0.1',token,session,'arm',{}));
 await assert.rejects(request('127.0.0.1',token,session,'preview',{source:1}));
 await assert.rejects(request('127.0.0.1',token,session,'auto',{}));
});
