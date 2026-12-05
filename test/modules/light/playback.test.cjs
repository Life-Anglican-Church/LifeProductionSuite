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

test('accepts the pinned upstream fixture, service and cue envelopes only while armed',()=>{
 const base={editing:false,compact:true,revision:17,clientId:'807b2fa9-de47-4d2e-8b9d-63a6bb7162fa'};
 const operations=[
  {op:'darkOutput'}, {op:'blackout'}, {op:'serviceDim',enabled:false}, {op:'midiMute',enabled:true},
  {op:'manualAdjust',fixtureId:'fixture-12',offset:2,value:4096},
  {op:'manualBatch',changes:[{fixtureId:'fixture-12',brightness:111},{fixtureId:'fixture-13',offset:1,value:127}]},
  {op:'releaseOverrides'}, {op:'releaseOverrides',fixtureIds:['fixture-12']}
 ];
 for(const op of operations){
  assert.equal(request({...base,...op}),true);
  assert.equal(request({...base,...op},false),false);
  assert.equal(request({...base,...op,editing:true}),false);
 }
});
test('rejects incompatible data and privileged operators',()=>{
 for(const value of [
  {op:'mini'},
  {op:'manualBatch',changes:[{fixtureId:'fixture',brightness:4,offset:2}]},
  {op:'manualBatch',changes:[{fixtureId:'fixture',offset:-1,value:1}]},
  {op:'manualBatch',changes:[{fixtureId:'fixture',offset:0,value:65536}]},
  {op:'manualBatch',changes:[{fixtureId:'fixture',brightness:20},{fixtureId:'fixture',brightness:30}]},
  {op:'manualBatch',changes:[{fixtureId:'fixture',offset:0,value:1,unexpected:true}]},
  {op:'manualAdjust',fixtureId:'fixture',offset:0,value:1.1},
  {op:'releaseOverrides',fixtureIds:['fixture','fixture']},
  {op:'midiMute',enabled:1},{op:'serviceDim',enabled:'false'},
  {op:'adminUnlock',pin:'0000'},{op:'setFootprint'},{op:'takeover'},{op:'cancelPreview',clientId:'x'}
 ])assert.equal(request(value),false);
});

test('simulator remains restricted to its three fixture operations', () => {
 const origin = 'https://lighting:47832';
 const allows = body => playbackRequest({method:'POST',url:origin+'/api/command',
  uploadData:[{bytes:Buffer.from(JSON.stringify(body))}]},origin,true,{simulator:true});
 assert.equal(allows({op:'master',value:.5}),true);
 assert.equal(allows({op:'play',sceneId:'fixture',takeover:false}),true);
 assert.equal(allows({op:'hold'}),true);
 assert.equal(allows({op:'blackout'}),false);
 assert.equal(allows({op:'manualAdjust',fixtureId:'fixture',offset:0,value:50}),false);
});
