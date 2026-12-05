'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {mkdtemp, writeFile, rm} = require('node:fs/promises');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {boothQr, importedBooth, normalizeConnections} = require('../src/connections.cjs');

const code = 'af'.repeat(16);
const host = '192.168.10.5';

test('mode and reconnect require explicit persisted selections', () => {
 assert.deepEqual(normalizeConnections({mode:'armed',enabled:{light:'true',show:1,switch:true}}),
  {mode:'simulator',enabled:{show:false,switch:true,light:false}});
 assert.equal(normalizeConnections({mode:'monitor'}).mode, 'monitor');
});

test('booth QR accepts the upstream pairing URI and rejects extra and ambiguous parameters', () => {
 assert.deepEqual(boothQr(`lifeswitch://pair?host=${host}&code=${code.toUpperCase()}`), {host,code});
 for (const uri of [
  `lifeswitch://pair?host=${host}&code=${code}&host=127.0.0.1`,
  `https://pair?host=${host}&code=${code}`,
  `lifeswitch://pair/?host=${host}&code=${code}`,
  `lifeswitch://pair?host=example.org&code=${code}`,
  `lifeswitch://pair?host=${host}&code=${code}#other`
 ]) assert.throws(() => boothQr(uri));
});

test('standalone booth import validates protected storage and the result', async t => {
 const dir = await mkdtemp(join(tmpdir(),'life-import-test-'));
 t.after(() => rm(dir,{recursive:true,force:true}));
 const file = join(dir,'remote-settings.json');
 await writeFile(file,JSON.stringify({host,code:Buffer.from('sealed').toString('base64')}));
 const storage = {isEncryptionAvailable:()=>true,decryptString:bytes=>{assert.equal(bytes.toString(),'sealed');return code;}};
 assert.deepEqual(await importedBooth(file,storage), {host,code});
 await assert.rejects(importedBooth(file,{...storage,getSelectedStorageBackend:()=> 'basic_text'}), /protected storage/);
 await assert.rejects(importedBooth(file,{...storage,decryptString:()=> 'invalid pairing'}));
});
