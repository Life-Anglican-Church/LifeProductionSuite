'use strict';
// Initial embedded mode is observation-only. No command body inspection is
// relied upon: every control endpoint is denied, even for administrators.
function observationRequest(details,origin){
 try{
 const u=new URL(details.url);
 if(u.protocol!=='https:'||u.origin!==origin||u.username||u.password||u.hash)return false;
 if(details.method==='POST')return u.pathname==='/api/login'&&!u.search;
 if(details.method!=='GET'&&details.method!=='HEAD')return false;
 if(u.pathname.includes('%')||u.pathname.includes('\\'))return false;
 if(u.pathname.startsWith('/api/'))return ['/api/hello','/api/state','/api/events'].includes(u.pathname);
 return u.pathname==='/'||/^\/[a-zA-Z0-9_./-]+\.(html|js|css|jpg|png|ico)$/.test(u.pathname);
 }catch{return false;}
}
module.exports={observationRequest};
