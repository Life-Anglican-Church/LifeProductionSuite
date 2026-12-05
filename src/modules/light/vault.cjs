'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');

const pinPattern = /^(?:[A-F0-9]{2}:){31}[A-F0-9]{2}$/;
const tokenPattern = /^[a-f0-9]{64}$/;
function sameHost(identity, host) {
 return !!identity && !!host && identity.origin === host.origin && identity.fingerprint === host.fingerprint;
}

function createVault({directory, safeStorage, io = fs}) {
 const file = path.join(directory, 'lighting-vault.json');
 function available() {
  return safeStorage.isEncryptionAvailable() && safeStorage.getSelectedStorageBackend?.() !== 'basic_text';
 }
 function read() {
  try {
   if (!available()) return {};
   const bytes = io.readFileSync(file);
   if (bytes.length > 65536) return {};
   const data = JSON.parse(safeStorage.decryptString(bytes));
   return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  } catch { return {}; }
 }
 function write({identity, session}) {
  if (!available()) throw Error('Secure storage unavailable');
  io.mkdirSync(directory, {recursive: true, mode: 0o700});
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
   io.writeFileSync(temp, safeStorage.encryptString(JSON.stringify({identity, session})), {mode: 0o600, flag: 'wx'});
   io.renameSync(temp, file);
  } finally { try { io.unlinkSync(temp); } catch {} }
 }
 return {
  available,
  identity() {
   const identity = read().identity;
   try {
    const url = new URL(identity?.origin);
    if (url.protocol === 'https:' && identity.origin === url.origin && pinPattern.test(identity.fingerprint)) return identity;
   } catch {}
   return null;
  },
  trust({origin, name, fingerprint}) {
   const url = new URL(origin);
   if (url.protocol !== 'https:' || origin !== url.origin || !pinPattern.test(fingerprint)) throw Error('Invalid host identity');
   const data = read();
   const identity = {origin, name, fingerprint};
   write({identity, session: sameHost(data.identity, identity) ? data.session : undefined});
  },
  savedSession(host, now = Date.now() / 1000) {
   const data = read();
   const session = data.session;
   if (!sameHost(data.identity, host) || !tokenPattern.test(session?.value) ||
       !Number.isFinite(session?.expires) || session.expires <= now) return null;
   return session;
  },
  rememberSession(host, cookie, now = Date.now() / 1000) {
   const data = read();
   if (!sameHost(data.identity, host)) return;
   if (!cookie) { write({identity: data.identity}); return; }
   if (!cookie.secure || !cookie.httpOnly || !cookie.hostOnly || cookie.path !== '/' || cookie.name !== 'lifeac' ||
       !tokenPattern.test(cookie.value) || !Number.isFinite(cookie.expirationDate) || cookie.expirationDate <= now) return;
   write({identity: data.identity, session: {value: cookie.value, expires: Math.min(cookie.expirationDate, now + 43200)}});
  }
 };
}
module.exports = {createVault};
