'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {WorkspaceLifecycle, sanitize} = require('../src/workspace-lifecycle.cjs');

const docked = {x: 10, y: 20, width: 30, height: 40};
const detached = {x: 0, y: 0, width: 80, height: 90};
const size = [100, 100];

test('geometry clips to content and rejects invalid numbers', () => {
 assert.deepEqual(sanitize({x: -5, y: 10, width: 30, height: 100}, [100, 50]), {x: 0, y: 10, width: 25, height: 40});
 assert.equal(sanitize({x: NaN, y: 0, width: 5, height: 5}, size), null);
});

test('multiple global reasons prevent early resume', async () => {
 const shown = [];
 const host = {mount: async () => {}, show: async id => shown.push(id), hide: async () => {},
  suspendAll: async () => {}, dispose: async () => {}};
 const lifecycle = new WorkspaceLifecycle(host, ['show']);
 await lifecycle.block('locked');
 await lifecycle.block('suspended');
 await lifecycle.update({show: docked}, size);
 await lifecycle.unblock('locked');
 assert.deepEqual(shown, []);
 await lifecycle.unblock('suspended');
 assert.deepEqual(shown, ['show']);
 await lifecycle.close();
 await lifecycle.update({show: docked}, size);
 assert.deepEqual(shown, ['show']);
});

test('slow suspension and mount failures leave other modules responsive', async () => {
 const calls = [];
 let finish;
 const slow = new Promise(resolve => { finish = resolve; });
 const host = {mount: async id => { if (id === 'light') throw Error('Loading failed'); },
  show: id => calls.push('show:' + id), hide: id => {
   if (id === 'switch') { calls.push('hide:switch'); return slow; }
  }};
 const lifecycle = new WorkspaceLifecycle(host, ['switch', 'light', 'show']);
 const update = lifecycle.update({light: docked, show: docked}, size);
 await new Promise(resolve => setImmediate(resolve));
 assert.deepEqual(calls, ['hide:switch', 'show:show']);
 finish();
 await update;
});

test('main-window minimization does not interrupt a visible detached module', async () => {
 const calls = [];
 const host = {mount: async () => {}, show: (id, rect) => calls.push([id, rect]), hide: id => calls.push([id, null])};
 const lifecycle = new WorkspaceLifecycle(host, ['show', 'switch']);
 await lifecycle.update({show: docked, switch: docked}, size);
 await lifecycle.setDetached('show', detached, size);
 await lifecycle.setDockedBlock('minimized', true);
 assert.deepEqual(calls.slice(-2), [['switch', null], ['show', detached]]);
 await lifecycle.setDetached('show', null, size);
 assert.deepEqual(calls.at(-1), ['show', null]);
 await lifecycle.clearDetached('show');
 await lifecycle.setDockedBlock('minimized', false);
 assert.deepEqual(calls.slice(-2), [['show', docked], ['switch', docked]]);
});
