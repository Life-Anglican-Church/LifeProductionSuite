'use strict';

const show = require('./preview/show.cjs');
const video = require('./preview/switch.cjs');
const {startLightingSimulator, simulatorManifest} = require('./preview/light.cjs');

async function createRegistry() {
 const lighting = await startLightingSimulator();
 // The distributable preview has no production registry or live-mode switch.
 return {modules: Object.freeze({show, switch: video, light: simulatorManifest(lighting)}),
  close: () => lighting.close()};
}

module.exports = {createRegistry};
