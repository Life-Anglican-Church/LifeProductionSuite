'use strict';

const show = require('./preview/show.cjs');
const video = require('./preview/switch.cjs');
const light = require('./modules/light/manifest.cjs');
const {startLightingSimulator, simulatorManifest} = require('./preview/light.cjs');

function createRegistry() {
 let lighting;
 let closed = false;
 // Keep the loopback host's startup failure local to its own panel.
 const simulatedLight = {entry: light.entry, preload: light.preload, async create(context) {
  if (closed) throw Error('Module registry closed');
  lighting ??= await startLightingSimulator();
  if (closed) { lighting.close(); throw Error('Module registry closed'); }
  return simulatorManifest(lighting).create(context);
 }};
 // The distributable preview has no production registry or live-mode switch.
 return {
  modules: Object.freeze({show, switch: video, light: simulatedLight}),
  close() { closed = true; lighting?.close(); }
 };
}

module.exports = {createRegistry};
