'use strict';
const assert = require('node:assert/strict');
const {join} = require('node:path');
const {once} = require('node:events');

async function check(archive) {
 const {WebSocket, WebSocketServer} = require(join(archive,'node_modules','ws'));
 const server = new WebSocketServer({host:'127.0.0.1',port:0});
 let client;
 try {
  await once(server,'listening');
  server.on('connection', socket=>socket.on('message', bytes=>socket.send(bytes)));
  client = new WebSocket('ws://127.0.0.1:'+server.address().port);
  await once(client,'open');
  client.send('installed WebSocket fixture');
  const [reply]=await once(client,'message');
  assert.equal(reply.toString(),'installed WebSocket fixture');
  console.log('Installed Electron loaded ws from app.asar and completed a WebSocket round trip');
 } finally {
  client?.terminate();
  await new Promise(resolve=>server.close(resolve));
 }
}
const timeout=setTimeout(()=>{console.error('Installed ws timed out');process.exit(1);},10000);
check(process.argv[2]).catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>clearTimeout(timeout));
