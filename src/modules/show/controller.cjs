'use strict';
const {request,classify}=require('./transport.cjs');
const {validate}=require('./pairing.cjs');
const sameId=(a,b)=>typeof a==='string'&&typeof b==='string'&&!!a&&!!b&&a.toLowerCase()===b.toLowerCase();
const optionalId=(a,b)=>a==null&&b==null||sameId(a,b);
function createController({transport=request,now=Date.now,onState=()=>{}}={}){
 let config=null,visible=false,disposed=false,armed=false,epoch=0,abort=new AbortController(),snapshot=null,tail=Promise.resolve(),polling=null,verifiedEpoch=-1,executing=false;
 const paths=['/v1/playlist/active','/v1/presentation/slide_index','/v1/status/slide'];
 const state=()=>({visible,armed:armed&&!!snapshot&&now()-snapshot.time<=4500,connected:!!snapshot&&now()-snapshot.time<=4500,configured:!!config});
 function publish(){onState(state());}
 function invalidate(){epoch++;abort.abort();abort=new AbortController();armed=false;snapshot=null;polling=null;publish();}
 function configure(value){if(disposed)throw Error('Disposed');const next=value?validate(value):null;invalidate();config=next;publish();}
 function resume(){if(disposed)throw Error('Disposed');if(!visible){visible=true;invalidate();}}
 function suspend(){visible=false;invalidate();}
 function disarm(){invalidate();}
 function active(e){return visible&&!disposed&&!!config&&e===epoch;}
 async function sample(e,signal){
  if(verifiedEpoch!==e){const [code,body]=await transport(config.address,'/version',{signal});if(!active(e)||code!==200||JSON.parse(body)?.api_version==null)throw Error('Unverified ProPresenter API');verifiedEpoch=e;}
  const results=await Promise.all(paths.map(p=>transport(config.address,p,{signal})));
  if(!active(e)||signal.aborted)throw Error('Stale session');
  const values=results.map(([code,body])=>{if(code===404)return {};if(code<200||code>=300)throw Error('Show state unavailable');const value=JSON.parse(body);if(!value||Array.isArray(value)||typeof value!=='object')throw Error('Invalid show state');return value;});
  return {time:now(),fingerprint:JSON.stringify(values),values};
 }
 async function poll(){
  if(!visible||disposed||!config)return null;
  if(executing)return null;
  if(polling)return polling;
  const e=epoch,signal=abort.signal;
  const task=(async()=>{try{const next=await sample(e,signal);if(active(e)){snapshot=next;publish();return next.values;}return null;}catch{if(active(e))invalidate();return null;}})();
  polling=task;
  try{return await task;}finally{if(polling===task)polling=null;}
 }
 function arm(){if(!visible||disposed||!config||!snapshot||now()-snapshot.time>4500)return false;armed=true;publish();return true;}
 function authorized(e=epoch){return active(e)&&armed&&!!snapshot&&now()-snapshot.time<=4500;}
 function command(route,expected,target){
  if(classify(route)!=='command'||!authorized()||typeof expected!=='string'||expected!==snapshot.fingerprint)return Promise.resolve([0,'Command denied']);
  const e=epoch,signal=abort.signal;
  const run=async()=>{
   if(!authorized(e))return [0,'Command denied'];
   executing=true;
   try{
    if(polling)await polling;
    if(!authorized(e))return [0,'Command denied'];
    const fresh=await sample(e,signal);
    if(!authorized(e)||fresh.fingerprint!==expected){if(active(e))invalidate();return [0,'Show state changed; re-arm required'];}
    const itemRoute=/^\/v1\/playlist\/([a-z0-9-]+)\/([0-9]+)\/trigger$/i.exec(route);
    if(itemRoute){
     if(!target||typeof target.uuid!=='string')return [0,'Playlist identity required'];
     const [code,body]=await transport(config.address,'/v1/playlist/'+itemRoute[1],{signal});
     const items=code===200?JSON.parse(body)?.items:null;
     const item=Array.isArray(items)?items.find(x=>x?.id?.index===Number(itemRoute[2])):null;
     if(!item||item.is_hidden||!sameId(item.id.uuid,target.uuid)||!['presentation','audio','media','livevideo'].includes(item.type))return [0,'Playlist item changed'];
    }
    const slideRoute=/^\/v1\/presentation\/active\/([0-9]+)\/trigger$/i.exec(route);
    if(slideRoute){
     const active=fresh.values[0]?.presentation?.playlist_item;
     const cursor=fresh.values[1]?.presentation_index;
     const presentationId=cursor?.presentation_id?.uuid;
     if(!target||!presentationId||!sameId(target.presentationId,presentationId))return [0,'Presentation changed'];
     const info=active?.presentation_info??{};
     if(!optionalId(target.arrangementId,info.arrangement_uuid)||(target.arrangementName??null)!==(info.arrangement_name??null))return [0,'Arrangement changed'];
     const [code,body]=await transport(config.address,'/v1/presentation/active',{signal});
     const raw=code===200?JSON.parse(body):null,p=raw?.presentation??raw;
     if(!p||!Array.isArray(p.groups)||(p.id?.uuid&&!sameId(p.id.uuid,presentationId)))return [0,'Slide order unavailable'];
     const arrangements=Array.isArray(p.arrangements)?p.arrangements:[];
     const arrangement=arrangements.find(a=>info.arrangement_uuid?sameId(a.id?.uuid,info.arrangement_uuid):info.arrangement_name&&a.id?.name===info.arrangement_name);
     const ordered=Array.isArray(arrangement?.groups)?arrangement.groups.map(k=>p.groups.find(g=>sameId(g.id?.uuid,k))):[];
     const master=(!info.arrangement_uuid&&!info.arrangement_name)||String(info.arrangement_name).toLowerCase()==='master';
     if(!(ordered.length&&ordered.every(Boolean))&&!master)return [0,'Slide order unverified'];
     const slides=(ordered.length&&ordered.every(Boolean)?ordered:p.groups).flatMap(g=>Array.isArray(g.slides)?g.slides:[]);
     const slide=slides[Number(slideRoute[1])];
     if(!slide||slide.enabled===false||typeof target.slideText!=='string'||(slide.text??'')!==target.slideText)return [0,'Slide changed'];
    }
    const propRoute=/^\/v1\/prop\/([a-z0-9-]+)\/(trigger|clear)$/i.exec(route);
    if(propRoute){
     const [code,body]=await transport(config.address,'/v1/props',{signal});
     const props=code===200?JSON.parse(body):null;
     const prop=Array.isArray(props)?props.find(p=>sameId(p.id?.uuid,propRoute[1])):null;
     if(!prop||typeof prop.is_active!=='boolean'||prop.is_active!==(propRoute[2]==='clear'))return [0,'Prop state changed'];
    }
    if(!authorized(e)||signal.aborted)return [0,'Command denied'];
    if(itemRoute||slideRoute||propRoute){
     const current=await sample(e,signal);
     if(!authorized(e)||current.fingerprint!==expected){if(active(e))invalidate();return [0,'Show state changed; re-arm required'];}
    }
    const result=await transport(config.address,route,{signal,allowCommand:true});
    if(active(e)){if(result[0]<200||result[0]>=300)invalidate();else{snapshot=null;publish();const next=await sample(e,signal);if(active(e)){snapshot=next;publish();}}}
    return result;
   }catch{if(active(e))invalidate();return [0,'Command unavailable'];}finally{executing=false;}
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
