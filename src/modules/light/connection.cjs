'use strict';
const {normalizeHost,inspectHost}=require('./security.cjs');
function createConnection({vault,inspect=inspectHost,approve}){
 let current=null,generation=0,disposed=false,busy=false,controller=null;
 return {
 get current(){return current?{...current}:null;},
 get busy(){return busy;},
 async connect(address,{knownOnly=false}={}){
 if(disposed||busy)throw Error('Connection unavailable');
 busy=true;controller=new AbortController();const run=++generation;current=null;
 const check=()=>{if(disposed||run!==generation)throw Error('Connection cancelled');};
 try{
 const saved=vault.identity();
 const origin=knownOnly&&saved?.origin===address?address:normalizeHost(address),info=await inspect(origin,{signal:controller.signal});check();
 if(info.origin!==origin||! /^(?:[A-F0-9]{2}:){31}[A-F0-9]{2}$/.test(info.fingerprint))throw Error('Invalid host identity');
 const remembered=vault.identity();
 if(remembered?.fingerprint!==info.fingerprint||remembered?.origin!==origin){
 if(knownOnly)throw Error('Saved lighting identity changed; verify it in Connections.');
 if(!await approve({origin,name:info.name,fingerprint:info.fingerprint,changed:!!remembered}))throw Error('Host trust declined');
 check();
 }
 if(!knownOnly&&vault.available())vault.trust(info);
 current={origin,name:info.name,fingerprint:info.fingerprint,version:info.version??null};return {...current};
 }finally{busy=false;controller=null;}
 },
 cancel(){controller?.abort();generation++;current=null;},
 dispose(){controller?.abort();disposed=true;generation++;current=null;}
 };
}
module.exports={createConnection};
