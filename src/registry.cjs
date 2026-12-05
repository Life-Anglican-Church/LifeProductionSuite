'use strict';

const show = require('./preview/show.cjs');
const video = require('./preview/switch.cjs');
const light = require('./modules/light/manifest.cjs');
const {startLightingSimulator, simulatorManifest} = require('./preview/light.cjs');

function createRegistry({mode, enabled} = {}) {
 if (mode === 'monitor') {
  const modules = {};
  for (const id of ['show', 'switch', 'light']) {
   const manifest = require('./modules/' + id + '/manifest.cjs');
   modules[id] = {...manifest, create: context => manifest.create(context, {monitorOnly: true, enabled: () => enabled(id)})};
  }
  return {modules: Object.freeze(modules), close() {}};
 }
 let lighting;
 let closed = false;
 // Keep the loopback host's startup failure local to its own panel.
 const simulatedLight = {entry: light.entry, preload: light.preload, async create(context) {
  if (closed) throw Error('Module registry closed');
  lighting ??= await startLightingSimulator();
  if (closed) { lighting.close(); throw Error('Module registry closed'); }
  return simulatorManifest(lighting).create(context);
 }};
 // Simulator registration never loads the live settings or transports.
 return {
  modules: Object.freeze({show, switch: video, light: simulatedLight}),
  close() { closed = true; lighting?.close(); }
 };
}

module.exports = {createRegistry};
