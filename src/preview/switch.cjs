'use strict';

const {entry, preload, create} = require('../modules/switch/manifest.cjs');

function createSimulator(context) {
 const host = '127.0.0.1';
 const token = '00000000000000000000000000000001';
 const state = {preview: 2, program: 1, dsk: false, transitioning: false,
  inputs: ['Wide', 'Lectern', 'Slides', 'Stage', 'Camera 3', 'Spare 1', 'Spare 2', 'Spare 3'].map((name, i) => ({id: i + 1, name}))};
 let lease = null;
 async function request(address, code, session, action, body) {
  if (address !== host || code !== token) throw Error('Simulator authentication failed');
  if (lease && lease.expires <= Date.now()) lease = null;
  if (action === 'state') {
   if (lease?.session === session) lease.expires = Date.now() + 5000;
   return {state, armed: lease?.session === session, busy: !!lease && lease.session !== session, simulator: true};
  }
  if (action === 'disarm') {
   if (lease?.session === session) lease = null;
   return {ok: true};
  }
  if (action === 'arm' && (!lease || lease.session === session)) {
   lease = {session, expires: Date.now() + 5000};
   return {ok: true};
  }
  if (lease?.session !== session) throw Error('Simulator lease required');
  if (action === 'preview') state.preview = body.source;
  else if (action === 'dsk') state.dsk = body.onAir;
  else if (['cut', 'auto'].includes(action) && body.preview === state.preview && body.program === state.program) {
   [state.preview, state.program] = [state.program, state.preview];
  } else throw Error('Simulator rejected stale command');
  return {ok: true};
 }
 return create(context, {request, simulator: true, storage: {load: () => ({host, token})}});
}

module.exports = {entry, preload, create: createSimulator};
