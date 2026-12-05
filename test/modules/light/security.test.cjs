'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {normalizeHost,allowRequest,matchesPin}=require('../../../src/modules/light/security.cjs');
test('normalizes manual HTTPS host',()=>{
 assert.equal(normalizeHost('192.168.1.4'),'https://192.168.1.4:47832');
 assert.equal(normalizeHost('https://lighting.local:1234/'),'https://lighting.local:1234');
});
test('rejects insecure or ambiguous targets',()=>{
 for(const value of ['','http://lighting.local','https://a:b@lighting.local','https://lighting.local/path','https://lighting.local/?x=1','https://lighting.local/#token']) assert.throws(()=>normalizeHost(value));
});
test('disarmed policy denies mutations and command endpoint',()=>{
 const origin='https://lighting.local:47832';
 for(const method of ['POST','PUT','PATCH','DELETE']) assert.equal(allowRequest({url:origin+'/api/command',method},origin,false),false);
 assert.equal(allowRequest({url:origin+'/api/command',method:'GET'},origin,false),false);
 assert.equal(allowRequest({url:origin+'/api/events',method:'GET'},origin,false),true);
});
test('armed policy never permits another origin',()=>{
 const origin='https://lighting.local:47832';
 assert.equal(allowRequest({url:origin+'/api/command',method:'POST'},origin,true),true);
 assert.equal(allowRequest({url:'https://evil.example/api/command',method:'POST'},origin,true),false);
 assert.equal(allowRequest({url:'not a URL',method:'GET'},origin,true),false);
});
test('invalid certificates fail closed',()=>assert.equal(matchesPin('invalid','invalid'),false));

test('explicit default HTTPS port is preserved',()=>{
 assert.equal(normalizeHost('https://host:443'),'https://host');
 assert.equal(normalizeHost('https://[::1]:443'),'https://[::1]');
 assert.throws(()=>normalizeHost('https://host\\other'));
 assert.throws(()=>normalizeHost('https://ho\nst'));
});

test('rejects normalized-away paths and empty query fragments',()=>{
 for(const value of ['https://host/.','https://host/a/..','https://host/?','https://host/#'])assert.throws(()=>normalizeHost(value));
});
test('canonical probe preserves port 443',async()=>{
 const {inspectHost}=require('../../../src/modules/light/security.cjs');
 const {EventEmitter}=require('node:events');
 let requested;
 const get=(url)=>{requested=url;const req=new EventEmitter();req.destroy=e=>{req.emit('error',e);req.emit('close');};queueMicrotask(()=>req.destroy(Error('mock')));return req;};
 await assert.rejects(inspectHost('https://host',{get}),/mock/);
 assert.equal(requested,'https://host/api/hello');
});
test('explicit padded default HTTPS port is retained and empty ports are rejected',()=>{
 assert.equal(normalizeHost('example.com:00443'),'https://example.com');
 assert.throws(()=>normalizeHost('example.com:'));
});
