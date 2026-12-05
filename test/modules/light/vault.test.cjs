'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createVault}=require('../../../src/modules/light/vault.cjs');
const pin=Array(32).fill('AB').join(':'),other=Array(32).fill('CD').join(':');
function setup(t,backend='mock'){
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'light-vault-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const safeStorage={isEncryptionAvailable:()=>true,getSelectedStorageBackend:()=>backend,encryptString:s=>Buffer.from(s).map(b=>b^123),decryptString:b=>Buffer.from(b).map(x=>x^123).toString()};
 return {directory,vault:createVault({directory,safeStorage})};
}
test('account persists only for approved fingerprint',t=>{
 const {directory,vault}=setup(t);vault.trust({origin:'https://host:47832',name:'Host',fingerprint:pin});
 vault.remember(pin,{name:'operator',password:'secret-example'});
 assert.equal(vault.saved(pin).password,'secret-example');assert.equal(vault.saved(other),null);
 assert.equal(fs.readFileSync(path.join(directory,'lighting-vault.json')).includes(Buffer.from('secret-example')),false);
 vault.trust({origin:'https://host:47832',name:'Host',fingerprint:other});assert.equal(vault.saved(other),null);
});
test('forget removes account but preserves trust',t=>{
 const {vault}=setup(t);vault.trust({origin:'https://host:47832',fingerprint:pin});vault.remember(pin,{name:'a',password:'b'});vault.forget();assert.equal(vault.saved(pin),null);assert.equal(vault.identity().fingerprint,pin);
});
test('insecure backend and unknown pin fail closed',t=>{
 const {vault}=setup(t,'basic_text');assert.equal(vault.available(),false);assert.throws(()=>vault.trust({fingerprint:pin}));assert.throws(()=>vault.remember(pin,{name:'a',password:'b'}));
});
