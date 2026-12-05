'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {createVault} = require('../../../src/modules/light/vault.cjs');
const host = {origin: 'https://host:47832', fingerprint: Array(32).fill('AB').join(':')};
const value = 'ef'.repeat(32);
const cookie = {name:'lifeac', value, path:'/', secure:true, httpOnly:true, hostOnly:true, expirationDate:60000};

function setup(t, backend='mock') {
 const directory = fs.mkdtempSync(path.join(os.tmpdir(),'light-vault-'));
 t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const safeStorage = {isEncryptionAvailable:()=>true,getSelectedStorageBackend:()=>backend,
  encryptString:s=>Buffer.from(s).map(b=>b^123), decryptString:b=>Buffer.from(b).map(x=>x^123).toString()};
 return {directory,vault:createVault({directory,safeStorage})};
}

test('only the exact origin and fingerprint can restore an encrypted LifeLIGHT session',t=>{
 const {directory,vault}=setup(t);
 vault.trust(host);
 vault.rememberSession(host,cookie,1);
 assert.deepEqual(vault.savedSession(host,2),{value,expires:43201});
 assert.equal(vault.savedSession({...host,origin:'https://other:47832'},2),null);
 assert.equal(vault.savedSession({...host,origin:'https://host:47833'},2),null);
 assert.equal(vault.savedSession({...host,fingerprint:Array(32).fill('CD').join(':')},2),null);
 assert.equal(vault.savedSession(host,43201),null);
 assert.equal(fs.readFileSync(path.join(directory,'lighting-vault.json')).includes(Buffer.from(value)),false);
 vault.trust({...host,origin:'https://other:47832'});
 assert.equal(vault.savedSession({...host,origin:'https://other:47832'},2),null);
});

test('only the upstream host-only secure session cookie is saved, and disconnect clears it',t=>{
 const {vault}=setup(t);vault.trust(host);
 for (const invalid of [{secure:false},{httpOnly:false},{hostOnly:false},{path:'/other'},{name:'other'},{value:'wrong'},{expirationDate:0}]) {
  vault.rememberSession(host,{...cookie,...invalid},1);
  assert.equal(vault.savedSession(host,2),null);
 }
 vault.rememberSession(host,cookie,1);
 assert.ok(vault.savedSession(host,2));
 vault.rememberSession(host,null);
 assert.equal(vault.savedSession(host,2),null);
 assert.equal(vault.identity().fingerprint,host.fingerprint);
});

test('insecure backends and malformed identities fail closed',t=>{
 const {vault}=setup(t,'basic_text');
 assert.equal(vault.available(),false);
 assert.throws(()=>vault.trust(host));
 assert.throws(()=>vault.trust({...host,origin:'http://host:47832'}));
 assert.equal(vault.identity(),null);
});
