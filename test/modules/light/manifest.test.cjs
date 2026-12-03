'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const manifest=require('../../../src/modules/light/manifest.cjs');
test('manifest provides local entry and preload',()=>{
 assert.equal(typeof manifest.create,'function');
 for(const file of [manifest.entry,manifest.preload])assert.equal(fs.statSync(file).isFile(),true);
});
test('local UI declares restrictive content policy',()=>{
 const html=fs.readFileSync(manifest.entry,'utf8');
 assert.match(html,/default-src 'none'/);assert.match(html,/script-src 'self'/);assert.match(html,/form-action 'none'/);
 assert.doesNotMatch(html,/<script[^>]*src=["']https?:/);
});
