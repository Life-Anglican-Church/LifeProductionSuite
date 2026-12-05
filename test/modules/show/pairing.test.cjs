'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {createStore}=require('../../../src/modules/show/pairing.cjs');
test('pairing persists only encrypted data and clears it',async()=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'show-pair-'));
 const safeStorage={isEncryptionAvailable:()=>true,getSelectedStorageBackend:()=> 'mock',encryptString:s=>Buffer.from(s).map(x=>x^173),decryptString:b=>Buffer.from(b).map(x=>x^173).toString()};
 try{
  const store=createStore({directory,safeStorage});
  await store.save({address:'http://127.0.0.1:50001',remotePort:50002,stagePort:50003,remotePassword:'test-secret',stagePassword:'stage-secret'});
  const raw=await fs.readFile(path.join(directory,'show-pairing.enc'));
  assert.equal(raw.includes(Buffer.from('test-secret')),false);
  assert.equal((await store.load()).remotePassword,'test-secret');
  await store.clear();assert.equal(await store.load(),null);
 }finally{await fs.rm(directory,{recursive:true,force:true});}
});
test('unavailable encryption refuses persistence',async()=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'show-pair-'));
 try{
  const store=createStore({directory,safeStorage:{isEncryptionAvailable:()=>false}});
  await assert.rejects(()=>store.save({address:'http://127.0.0.1:50001',remotePort:50002,stagePort:50003}));
  assert.deepEqual(await fs.readdir(directory),[]);
 }finally{await fs.rm(directory,{recursive:true,force:true});}
});
