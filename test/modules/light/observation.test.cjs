'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {observationRequest}=require('../../../src/modules/light/observation.cjs');
const origin='https://host:47832';
const allow=(path,method='GET')=>observationRequest({url:origin+path,method},origin);
test('observation allows host login, state, events and static assets',()=>{
 for(const path of ['/','/app.js','/style.css','/api/state','/api/events?clientId=x'])assert.equal(allow(path),true);
 const login=body=>observationRequest({url:origin+'/api/login',method:'POST',uploadData:[{bytes:Buffer.from(JSON.stringify(body))}]},origin);
 assert.equal(login({name:'operator',password:'disposable'}),true);
 assert.equal(login({name:'operator',password:'disposable',redirect:'https://elsewhere'}),false);
 assert.equal(allow('/api/login','POST'),false);
 assert.equal(allow('/api/events?clientId=x&clientId=y'),false);
});
test('observation blocks commands, preview, mobile and unknown mutations',()=>{
 for(const path of ['/api/command','/api/mobile/pair','/api/bootstrap','/api/paired-devices','/api/unknown'])for(const method of ['GET','POST','PUT','DELETE'])assert.equal(allow(path,method),false);
 assert.equal(allow('/api/login?x=1','POST'),false);
 assert.equal(observationRequest({url:'https://other/app.js',method:'GET'},origin),false);
});
