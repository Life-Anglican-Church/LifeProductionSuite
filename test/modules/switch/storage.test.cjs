'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createStorage}=require('../../../src/modules/switch/storage.cjs');
const token='a'.repeat(32);
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'switch-test-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const crypto={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s).map(x=>x^42),decryptString:b=>b.map(x=>x^42).toString()};
 return {root,crypto,file:path.join(root,'lifeswitch','pairing.json')};
}
test('pairing round trips through encryption interface',t=>{
 const {root,crypto,file}=fixture(t);const store=createStorage(root,crypto);
 assert.equal(store.save('127.0.0.1',token),true);
 assert.deepEqual(store.load(),{host:'127.0.0.1',token});
 assert.equal(fs.readFileSync(file,'utf8').includes(token),false);
});
test('insecure storage backend rejected',t=>{
 const {root,crypto,file}=fixture(t);crypto.getSelectedStorageBackend=()=> 'basic_text';
 const store=createStorage(root,crypto);assert.equal(store.save('127.0.0.1',token),false);
 assert.equal(store.load(),null);assert.equal(fs.existsSync(file),false);
});
test('corrupt storage fails closed',t=>{
 const {root,crypto,file}=fixture(t);const store=createStorage(root,crypto);
 store.save('127.0.0.1',token);fs.writeFileSync(file,'broken');assert.equal(store.load(),null);
});
