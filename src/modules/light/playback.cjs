'use strict';
const common = ['op', 'clientId', 'revision', 'editing', 'compact'];
const id = value => typeof value === 'string' && /^[\w.-]{1,160}$/.test(value);
const integer = (value, max) => Number.isInteger(value) && value >= 0 && value <= max;
const number = (value, max) => Number.isFinite(value) && value >= 0 && value <= max;
const shape = (value, keys) => value !== null && typeof value === 'object' &&
 !Array.isArray(value) && Object.keys(value).every(key => keys.includes(key));

function fixtureChange(change) {
 if (!shape(change, ['fixtureId', 'offset', 'value', 'brightness']) || !id(change.fixtureId)) return false;
 if (Object.hasOwn(change, 'brightness')) return Object.keys(change).length === 2 && integer(change.brightness, 255);
 return integer(change.offset, 511) && integer(change.value, 65535);
}

const operations = {
 play: [['sceneId', 'fadeMs', 'takeover'], c => id(c.sceneId) &&
  (c.takeover === undefined || c.takeover === false) && (c.fadeMs === undefined || number(c.fadeMs, 60_000))],
 master: [['value'], c => number(c.value, 1)],
 hold: [[], () => true],
 blackout: [[], () => true],
 darkOutput: [[], () => true],
 serviceDim: [['enabled'], c => typeof c.enabled === 'boolean'],
 midiMute: [['enabled'], c => typeof c.enabled === 'boolean'],
 manualAdjust: [['fixtureId', 'offset', 'value'], c => id(c.fixtureId) && integer(c.offset, 511) && integer(c.value, 65535)],
 manualBatch: [['changes'], c => Array.isArray(c.changes) && c.changes.length > 0 && c.changes.length <= 512 &&
  c.changes.every(fixtureChange) &&
  new Set(c.changes.map(change => JSON.stringify([change.fixtureId,change.offset]))).size === c.changes.length],
 releaseOverrides: [['fixtureIds'], c => c.fixtureIds === undefined ||
  (Array.isArray(c.fixtureIds) && c.fixtureIds.length > 0 && c.fixtureIds.length <= 512 &&
   c.fixtureIds.every(id) && new Set(c.fixtureIds).size === c.fixtureIds.length)]
};

function jsonUpload(details, limit) {
 const parts = details.uploadData;
 if (!Array.isArray(parts) || parts.length !== 1 || !ArrayBuffer.isView(parts[0]?.bytes) ||
     Object.hasOwn(parts[0], 'file') || Object.hasOwn(parts[0], 'blobUUID') || parts[0].bytes.byteLength > limit) return null;
 try { return JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(parts[0].bytes)); }
 catch { return null; }
}

const simulatorOperations = new Set(['play', 'master', 'hold']);
function playbackRequest(details, origin, armed, {simulator = false} = {}) {
 if (!armed || details.method !== 'POST' || details.url !== origin + '/api/command') return false;
 const c = jsonUpload(details, 128 * 1024);
 if (!c || !Object.hasOwn(operations, c.op) || simulator && !simulatorOperations.has(c.op)) return false;
 const [keys, validate] = operations[c.op];
 return shape(c, [...common, ...keys]) &&
  (c.clientId === undefined || typeof c.clientId === 'string' && /^[\w.-]{1,128}$/.test(c.clientId)) &&
  (c.revision === undefined || Number.isSafeInteger(c.revision) && c.revision >= 0) &&
  (c.compact === undefined || typeof c.compact === 'boolean') &&
  (c.editing === undefined || c.editing === false) && validate(c);
}
module.exports = { playbackRequest, jsonUpload };
