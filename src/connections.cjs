'use strict';

const fs = require('node:fs/promises');
const {isIPv4} = require('node:net');

const ids = ['show', 'switch', 'light'];

function normalizeConnections(value) {
 return {mode: value?.mode === 'monitor' ? 'monitor' : 'simulator',
  enabled: Object.fromEntries(ids.map(id => [id, value?.enabled?.[id] === true]))};
}

function boothPairing(value) {
 const host = value?.host?.trim?.();
 const code = value?.code?.trim?.()?.toLowerCase();
 if (typeof host !== 'string' || !isIPv4(host) || typeof code !== 'string' || !/^[a-f0-9]{32}$/.test(code)) {
  throw Error('Enter the booth IPv4 address and its 32-character pairing code.');
 }
 return {host, code};
}

function boothQr(text) {
 const url = new URL(typeof text === 'string' && text.length <= 256 ? text : '');
 if (url.protocol !== 'lifeswitch:' || url.hostname !== 'pair' || url.port || url.pathname || url.hash ||
     url.username || url.password || [...url.searchParams.keys()].sort().join(',') !== 'code,host') {
  throw Error('Select a LifeSWITCH booth pairing QR.');
 }
 return boothPairing({host: url.searchParams.get('host'), code: url.searchParams.get('code')});
}

async function readLimited(file, max) {
 const fd = await fs.open(file, 'r');
 try {
  const info = await fd.stat();
  if (!info.isFile() || info.size > max) throw Error('Unsupported file');
  const buffer = Buffer.alloc(max + 1);
  let used = 0;
  while (used < buffer.length) {
   const {bytesRead} = await fd.read(buffer, used, buffer.length - used, null);
   if (!bytesRead) break;
   used += bytesRead;
  }
  if (used > max) throw Error('File is too large');
  return buffer.subarray(0, used);
 } finally { await fd.close(); }
}

async function importedBooth(file, safeStorage) {
 if (!safeStorage.isEncryptionAvailable() || safeStorage.getSelectedStorageBackend?.() === 'basic_text') {
  throw Error('Windows protected storage is unavailable.');
 }
 const data = JSON.parse(await readLimited(file, 16384));
 if (typeof data.code !== 'string') throw Error('No protected pairing found.');
 return boothPairing({host: data.host, code: safeStorage.decryptString(Buffer.from(data.code, 'base64'))});
}

async function qrFromImage(file, nativeImage) {
 const contents = await readLimited(file, 4 * 1024 * 1024);
 // Validate the dimensions before asking Chromium to decode a selected PNG.
 if (contents.length < 33 || contents.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
     contents.toString('ascii', 12, 16) !== 'IHDR' || contents.readUInt32BE(16) > 2500 ||
     contents.readUInt32BE(20) > 2500) throw Error('Select a PNG screenshot of the booth QR.');
 const image = nativeImage.createFromBuffer(contents);
 if (image.isEmpty()) throw Error('The PNG could not be opened.');
 const {width, height} = image.getSize();
 if (width < 16 || height < 16 || width > 2500 || height > 2500) throw Error('Unsupported image dimensions.');
 const pixels = new Uint8ClampedArray(image.toBitmap());
 if (pixels.length !== width * height * 4) throw Error('Unsupported image format.');
 for (let i = 0; i < pixels.length; i += 4) [pixels[i], pixels[i + 2]] = [pixels[i + 2], pixels[i]];
 const result = require('jsqr')(pixels, width, height, {inversionAttempts: 'attemptBoth'});
 if (!result) throw Error('No readable QR found in the PNG.');
 return boothQr(result.data);
}

module.exports = {ids, normalizeConnections, boothPairing, boothQr, importedBooth, qrFromImage};
