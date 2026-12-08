'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const {listPackage} = require('@electron/asar');

const archive = process.argv[2] || 'dist/win-unpacked/resources/app.asar';
const packaged = new Set(listPackage(archive).map(name => name.replace(/^[/\\]/, '').split(path.sep).join('/')));
const required = [
 'src/main.cjs', 'src/index.html', 'src/preload.cjs', 'node_modules/ws/index.js',
 'src/connections.cjs', 'src/connections/index.html', 'src/connections/preload.cjs',
 'src/connections/renderer.js', 'src/connections/style.css', 'node_modules/jsqr/dist/jsQR.js',
 'src/preview/show.cjs', 'src/preview/switch.cjs', 'src/preview/light.cjs',
 'src/preview/fixture-cert.pem', 'src/preview/fixture-key.pem', 'src/preview/stage.jpg',
 'src/modules/show/controller.cjs', 'src/modules/show/socket.cjs',
 'src/modules/switch/engine.cjs', 'src/modules/switch/transport.cjs',
 'src/modules/light/security.cjs', 'src/modules/light/playback.cjs', 'src/modules/light/presentation.cjs'
];
for (const id of ['show', 'switch', 'light']) {
 for (const file of ['manifest.cjs', 'preload.cjs', 'index.html', 'renderer.js']) {
  required.push('src/modules/' + id + '/' + file);
 }
}
for (const file of required) assert.ok(packaged.has(file), 'Missing packaged file ' + file);
assert.ok(!packaged.has('src/modules/light/runtime-check.cjs'), 'Development harness must stay outside the installer');
console.log('All required preview assets are packaged');
