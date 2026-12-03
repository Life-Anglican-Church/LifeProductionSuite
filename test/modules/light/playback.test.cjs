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
