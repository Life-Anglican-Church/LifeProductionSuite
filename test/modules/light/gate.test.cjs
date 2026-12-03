'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createGate}=require('../../../src/modules/light/gate.cjs');
test('initially hidden and disarmed',()=>{const g=createGate();assert.equal(g.armed,false);assert.throws(()=>g.arm());});
test('resume never arms after suspension',()=>{const g=createGate();g.resume();g.arm();assert.equal(g.armed,true);g.suspend();assert.equal(g.armed,false);g.resume();assert.equal(g.armed,false);});
test('repeated resume does not change active state',()=>{const g=createGate();g.resume();g.arm();g.resume();assert.equal(g.armed,true);});
test('disposal cannot be reversed',()=>{const g=createGate();g.resume();g.arm();g.dispose();g.resume();assert.equal(g.visible,false);assert.throws(()=>g.arm());});
test('disarm invalidates pending operation generation',()=>{const g=createGate();g.resume();g.arm();const epoch=g.epoch;g.disarm();assert.notEqual(g.epoch,epoch);assert.equal(g.armed,false);});
