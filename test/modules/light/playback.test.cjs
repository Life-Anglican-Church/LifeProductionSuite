'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {playbackRequest}=require('../../../src/modules/light/playback.cjs');
const origin='https://host:47832';
const request=(body,armed=true)=>playbackRequest({url:origin+'/api/command',method:'POST',uploadData:[{bytes:Buffer.from(JSON.stringify(body))}]},origin,armed);
test('ordinary playback requires explicit arming',()=>{
 assert.equal(request({op:'play',sceneId:'scene1'}),true);
 assert.equal(request({op:'play',sceneId:'scene1'},false),false);
});
test('rejects takeover and all other operations',()=>{
 for(const op of ['preview','previewHeartbeat','cancelPreview','arm','release','adjust','saveScene'])assert.equal(request({op,sceneId:'scene1'}),false);
 for(const extra of [{takeover:true},{editing:true},{fadeMs:-1},{fadeMs:60001},{unknown:1}])assert.equal(request({op:'play',sceneId:'scene1',...extra}),false);
});
test('rejects opaque, multipart and malformed upload bodies',()=>{
 for(const uploadData of [undefined,[{file:'x'}],[{bytes:Buffer.from('{')}],[{bytes:Buffer.from('{}')},{bytes:Buffer.from('{}')} ]])assert.equal(playbackRequest({url:origin+'/api/command',method:'POST',uploadData},origin,true),false);
});

test('accepts exact upstream ordinary scene playback envelope but never takeover',()=>{
 const body={sceneId:'scene1',takeover:false,op:'play',editing:false,compact:true,revision:1,clientId:'client-1'};
 assert.equal(request(body),true);assert.equal(request({...body,takeover:true}),false);assert.equal(request({...body,takeover:'false'}),false);
});

test('master and hold require arming and strict operation-specific fields',()=>{
 for(const body of [{op:'hold'},{op:'master',value:0},{op:'master',value:0.5},{op:'master',value:1}]){assert.equal(request(body),true);assert.equal(request(body,false),false);}
 for(const body of [{op:'master',value:-1},{op:'master',value:1.1},{op:'master',value:'0.5'},{op:'master'},{op:'hold',value:1},{op:'hold',takeover:false},{op:'master',value:0.5,editing:true}])assert.equal(request(body),false);
});
