'use strict';
const {jsonUpload} = require('./playback.cjs');

function observationRequest(details, origin, simulator = false) {
 try {
  const u = new URL(details.url);
  if (u.protocol !== 'https:' || u.origin !== origin || u.username || u.password || u.hash) return false;
  if (details.method === 'POST') {
   if (u.pathname !== '/api/login' || u.search) return false;
   const login = jsonUpload(details, 16 * 1024);
   if (simulator && login?.role === 'demo' && Object.keys(login).length === 1) return true;
   return !!login && Object.keys(login).length === 2 && typeof login.name === 'string' &&
    login.name.length <= 256 && typeof login.password === 'string' && login.password.length <= 4096;
  }
  if (!['GET', 'HEAD'].includes(details.method) || u.pathname.includes('%')) return false;
  if (u.pathname.startsWith('/api/')) {
   if (u.pathname === '/api/events') {
    const query = [...u.searchParams];
    return !query.length || query.length === 1 && query[0][0] === 'clientId' && /^[\w.-]{1,128}$/.test(query[0][1]);
   }
   return !u.search && ['/api/hello','/api/state'].includes(u.pathname);
  }
  return u.pathname === '/' || /^\/[a-zA-Z0-9_./-]+\.(html|js|css|jpg|png|ico)$/.test(u.pathname);
 } catch { return false; }
}
module.exports = {observationRequest};
