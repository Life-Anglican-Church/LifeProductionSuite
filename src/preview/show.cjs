'use strict';

const {EventEmitter} = require('node:events');
const {entry, preload, create} = require('../modules/show/manifest.cjs');

const password = 'simulator';
const config = {address: 'http://127.0.0.1', remotePassword: password, stagePassword: password};
const playlist = {uuid: 'service', name: 'Sunday service'};
const presentation = {uuid: 'welcome', name: 'Welcome'};
const item = {id: {...presentation, index: 0}, type: 'presentation'};
const slides = ['Welcome to Life Anglican Church', 'We’re glad you’re here', 'Please take a seat'].map(text => ({text}));
const layouts = [{id: {uuid: 'main', name: 'LifeSHOW Main Preview'}}, {id: {uuid: 'notes', name: 'Speaker notes'}}];
const screen = {id: {uuid: 'stage', name: 'Stage monitor'}};

function createSimulator(context) {
 let index = 0;
 let layout = layouts[0];
 let saved = config;
 const sockets = new Set();
 const transport = async (_address, route, {signal, allowCommand} = {}) => {
  if (signal?.aborted) throw Error('Cancelled');
  if (allowCommand) {
   const slide = /^\/v1\/presentation\/active\/(\d+)\/trigger$/.exec(route);
   if (route === '/v1/trigger/next') index = Math.min(slides.length - 1, index + 1);
   else if (route === '/v1/trigger/previous') index = Math.max(0, index - 1);
   else if (route === '/v1/playlist/service/0/trigger') index = 0;
   else if (slide && slides[Number(slide[1])]) index = Number(slide[1]);
   else {
    const selected = layouts.find(x => route === '/v1/stage/screen/stage/layout/' + x.id.uuid);
    if (!selected) return [404, ''];
    layout = selected;
   }
   return [204, ''];
  }
  const document = {id: presentation, groups: [{slides}]};
  const routes = {
   '/version': {api_version: 1},
   '/v1/playlist/active': {presentation: {playlist, playlist_item: item}},
   '/v1/playlists': [{id: playlist, type: 'playlist'}],
   '/v1/playlist/service': {items: [item]},
   '/v1/presentation/slide_index': {presentation_index: {presentation_id: presentation, index}},
   '/v1/status/slide': {current: slides[index], next: slides[index + 1]},
   '/v1/presentation/active': document,
   '/v1/presentation/welcome': document,
   '/v1/stage/screens': [screen],
   '/v1/stage/layouts': layouts,
   '/v1/stage/layout_map': [{screen, layout}],
   '/v1/macros': [], '/v1/props': [], '/v1/looks': []
  };
  return Object.hasOwn(routes, route) ? [200, JSON.stringify(routes[route])] : [404, ''];
 };
 function createSocket(url) {
  const socket = new EventEmitter();
  function respond(value) { queueMicrotask(() => { if (sockets.has(socket)) socket.emit('message', JSON.stringify(value)); }); }
  socket.terminate = () => sockets.delete(socket);
  socket.close = code => queueMicrotask(() => socket.emit('close', code));
  socket.send = (raw, done) => {
   const msg = JSON.parse(raw);
   if (msg.action === 'authenticate') respond({action: 'authenticate', authenticated: msg.password === password, controller: true});
   else if (msg.action === 'clearToLogo' && url.pathname === '/remote') index = 0;
   else if (msg.acn === 'ath') respond({acn: 'ath', ath: msg.pwd === password});
   else if (msg.acn === 'asl') respond({acn: 'asl', ary: layouts.map(x => ({uid: x.id.uuid, nme: x.id.name}))});
   else if (msg.acn === 'fv') {
    const frame = require('node:fs').readFileSync(require('node:path').join(__dirname, 'stage.jpg')).toString('base64');
    respond({RVLiveStream_action: 'RVLiveStream_frameData', RVLiveStream_frameData: frame});
    const timer = setInterval(() => respond({RVLiveStream_action: 'RVLiveStream_frameData', RVLiveStream_frameData: frame}), 750);
    socket.terminate = () => { clearInterval(timer); sockets.delete(socket); };
   }
   done();
  };
  sockets.add(socket);
  queueMicrotask(() => { if (sockets.has(socket)) socket.emit('open'); });
  return socket;
 }
 return create(context, {transport, createSocket, simulator: true, store: {
  load: async () => saved,
  save: async () => { saved = config; },
  clear: async () => { saved = config; }
 }});
}

module.exports = {entry, preload, create: createSimulator};
