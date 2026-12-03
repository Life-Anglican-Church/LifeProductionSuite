'use strict';
const {request,classify}=require('./transport.cjs');
const {validate}=require('./pairing.cjs');
function createController({transport=request,now=Date.now,onState=()=>{}}={}){
 let config=null,visible=false,disposed=false,armed=false,epoch=0,abort=new AbortController(),snapshot=null,tail=Promise.resolve(),polling=null;
 const paths=['/v1/playlist/active','/v1/presentation/slide_index','/v1/status/slide'];
 const state=()=>({visible,armed,connected:!!snapshot&&now()-snapshot.time<=4500,configured:!!config});
 function publish(){onState(state());}
 function invalidate(){epoch++;abort.abort();abort=new AbortController();armed=false;snapshot=null;polling=null;publish();}
 function configure(value){if(disposed)throw Error('Disposed');const next=value?validate(value):null;invalidate();config=next;publish();}
 function resume(){if(disposed)throw Error('Disposed');if(!visible){visible=true;invalidate();}}
 function suspend(){visible=false;invalidate();}
 function disarm(){invalidate();}
 function active(e){return visible&&!disposed&&!!config&&e===epoch;}
 async function sample(e,signal){
  const results=await Promise.all(paths.map(p=>transport(config.address,p,{signal})));
  if(!active(e)||signal.aborted)throw Error('Stale session');
  const values=results.map(([code,body])=>{if(code<200||code>=300)throw Error('Show state unavailable');const value=JSON.parse(body);if(!value||typeof value!=='object')throw Error('Invalid show state');return value;});
  return {time:now(),fingerprint:JSON.stringify(values),values};
 }
 async function poll(){
  if(!visible||disposed||!config)return null;
  if(polling)return polling;
  const e=epoch,signal=abort.signal;
  const task=(async()=>{try{const next=await sample(e,signal);if(active(e)){snapshot=next;publish();return next.values;}return null;}catch{if(active(e))invalidate();return null;}})();
  polling=task;
  try{return await task;}finally{if(polling===task)polling=null;}
 }
 function arm(){if(!visible||disposed||!config||!snapshot||now()-snapshot.time>4500)return false;armed=true;publish();return true;}
 function authorized(e=epoch){return active(e)&&armed&&!!snapshot&&now()-snapshot.time<=4500;}
 function command(route,expected){
  if(classify(route)!=='command'||!authorized()||typeof expected!=='string'||expected!==snapshot.fingerprint)return Promise.resolve([0,'Command denied']);
  const e=epoch,signal=abort.signal;
  const run=async()=>{
   if(!authorized(e))return [0,'Command denied'];
   try{
    const fresh=await sample(e,signal);
    if(!authorized(e)||fresh.fingerprint!==expected){if(active(e))invalidate();return [0,'Show state changed; re-arm required'];}
    const result=await transport(config.address,route,{signal,allowCommand:true});
    if(active(e)){if(result[0]<200||result[0]>=300)invalidate();else{snapshot=null;publish();await poll();}}
    return result;
   }catch{if(active(e))invalidate();return [0,'Command unavailable'];}
  };
  const task=tail.then(run);tail=task.catch(()=>{});return task;
 }
 async function observe(route){
  if(!visible||disposed||!config||!['observe','image'].includes(classify(route)))return [0,'Request denied'];
  const e=epoch;const result=await transport(config.address,route,{signal:abort.signal});
  return active(e)?result:[0,'Stale session'];
 }
 return {configure,resume,suspend,disarm,arm,poll,command,observe,state,authorized,
  fingerprint:()=>snapshot?.fingerprint??null,
  sessionToken:()=>epoch,
  sessionSignal:()=>abort.signal,
  dispose(){if(disposed)return;disposed=true;suspend();config=null;}
 };
}
module.exports={createController};
