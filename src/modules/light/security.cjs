'use strict';
const https = require('node:https');
const { X509Certificate } = require('node:crypto');
function normalizeHost(value) {
 if(typeof value !== 'string' || !value.trim() || value.length > 512) throw Error('Enter a lighting host address');
 const s=value.trim();
 if(/[\\\\\s]/.test(s))throw Error('Invalid host address');
 const input=s.includes('://')?s:'https://'+s;
 const u=new URL(input);
 if(!/^https:\/\/[^/?#]+\/?$/i.test(input))throw Error('Use an HTTPS host without a path');
 const authority=input.split('://')[1]?.split('/')[0]||'';
 if(u.protocol!=='https:' || u.username || u.password || u.pathname!=='/' || u.search || u.hash) throw Error('Use an HTTPS host without a path');
 const rawPort=authority.match(/:(\d+)$/)?.[1];
 if(authority.endsWith(':')) throw Error('Enter a valid HTTPS port');
 if(!u.port && Number(rawPort)!==443) u.port='47832';
 return u.origin;
}
function inspectHost(address,{get=https.get,timeout=5000,signal}={}) {
 // The connection manager passes a canonical origin, including implicit port 443.
 const parsed=new URL(address);
 if(parsed.protocol!=='https:'||parsed.origin!==address)throw Error('Expected canonical HTTPS origin');
 const origin=parsed.origin;
 return new Promise((resolve,reject)=>{
  if(signal?.aborted)return reject(Error('Connection cancelled'));
  let timer;
  const req=get(origin+'/api/hello',{rejectUnauthorized:false,agent:false},res=>{
   const cert=res.socket?.getPeerCertificate(); let size=0; const chunks=[];
   res.on('error',reject);
   res.on('data',chunk=>{size+=chunk.length;if(size>4096)req.destroy(Error('Invalid host reply'));else chunks.push(Buffer.from(chunk));});
   res.on('end',()=>{try{
    const info=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if(res.statusCode!==200 || info.service!=='lifeac-lighting' || !cert?.raw) throw Error('Incompatible lighting host');
    const presented=new X509Certificate(cert.raw);
    if(!validCertificate(presented))throw Error('Lighting certificate has expired or is not yet valid');
    resolve({origin,name:typeof info.name==='string'?info.name.slice(0,128):'',fingerprint:presented.fingerprint256,
     version:typeof info.version==='string'?info.version.slice(0,64):null});
   }catch(e){reject(e);}});
  });
  timer=setTimeout(()=>req.destroy(Error('Lighting host probe timed out')),timeout);
  const abort=()=>req.destroy(Error('Connection cancelled'));
  signal?.addEventListener('abort',abort,{once:true});
  if(signal?.aborted)abort();
  req.on('error',reject);req.on('close',()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);});
 });
}
// The probe above sends no credentials. All subsequent traffic must use the
// explicitly approved certificate, including when the OS trusts another one.
function validCertificate(cert,now=Date.now()){
 return Date.parse(cert.validFrom)<=now && now<Date.parse(cert.validTo);
}
function matchesPin(cert,pin){
 try{const parsed=new X509Certificate(cert);return typeof pin==='string'&&parsed.fingerprint256===pin&&validCertificate(parsed);}catch{return false;}
}
function allowRequest({url,method},origin,armed){
 try{const u=new URL(url);if(u.origin!==origin || u.username || u.password)return false;
 return armed || (['GET','HEAD'].includes(method) && !u.pathname.startsWith('/api/command'));
 }catch{return false;}
}
module.exports={normalizeHost,inspectHost,matchesPin,allowRequest};
