'use strict';
const api=window.lifeShow,$=id=>document.getElementById(id);
let state={},snapshot=null,tab='remote',busy=false,config=null,selected='',generation=0,refreshing=false,slideGeneration=0,refreshQueued=false,slideSelection=null,thumbnailActive=0,selectedScreen='',simulator=false,monitorOnly=false,playlistRows=[],playlistKey='';const thumbnailQueue=[],thumbnailCache=new Map();
const arr=x=>Array.isArray(x)?x:[],id=x=>x?.id??x,uid=x=>id(x)?.uuid??'',name=x=>id(x)?.name??'',safe=x=>typeof x==='string'&&/^[a-z0-9-]+$/i.test(x);
const sameId=(a,b)=>typeof a==='string'&&typeof b==='string'&&!!a&&!!b&&a.toLowerCase()===b.toLowerCase();
const notice=x=>$('notice').textContent=x;
const live=()=>!monitorOnly&&state.visible&&state.connected&&state.armed&&!busy&&!!snapshot&&$('pairing').hidden;
function activeRow(active,cursor,playlist,items){
 if(!sameId(uid(active.playlist),playlist))return null;
 const reported=active.playlist_item?.id??active.item;
 const actual=uid(cursor.presentation_id);
 const candidates=items.filter(x=>!x.is_hidden&&x.type!=='header'&&(!actual||x.type!=='presentation'||!(x.presentation_info?.presentation_uuid||x.target_uuid)||sameId(x.presentation_info?.presentation_uuid||x.target_uuid,actual)));
 const unique=matches=>matches.length===1?matches[0]:null;
 const byId=unique(candidates.filter(x=>sameId(uid(x),uid(reported))));if(byId)return byId;
 const byIndex=unique(candidates.filter(x=>Number.isInteger(id(reported)?.index)&&id(x)?.index===id(reported).index&&!!name(x)&&name(x)===name(reported)));if(byIndex)return byIndex;
 return unique(candidates.filter(x=>x.type==='presentation'&&sameId(x.presentation_info?.presentation_uuid||x.target_uuid,actual)));
}
function controls(){
 const {active,cursor}=core(),row=activeRow(active,cursor,playlistKey,playlistRows);
 document.querySelectorAll('[data-playlist-item]').forEach(b=>b.classList.toggle('active',sameId(b.dataset.playlistItem,uid(row))));
 document.querySelectorAll('.slide').forEach(b=>{const same=!!slideSelection&&sameId(uid(active.playlist),slideSelection.playlist)&&sameId(uid(row),slideSelection.item)&&sameId(uid(cursor.presentation_id),slideSelection.target);b.dataset.locked=String(!same||b.dataset.safeSlide!=='true');b.classList.toggle('active',same&&Number(b.dataset.index)===cursor.index);});
 $('status').textContent=!state.visible?'Suspended':!state.configured?(monitorOnly?(state.enabled?'Waiting for ProPresenter':'Disconnected · Connections'):'Pair with ProPresenter'):!state.connected?'ProPresenter unavailable':monitorOnly?'ProPresenter · Monitor only':state.armed?(simulator?'Simulator armed':'Live control'):(simulator?'Simulator · Monitor':'Monitor');
 $('arm').textContent=state.armed?'Switch to monitor':simulator?'Arm simulator':'Enable live';
 $('arm').classList.toggle('live',!!state.armed);$('arm').hidden=monitorOnly;$('arm').disabled=monitorOnly||!state.visible||busy||(!state.connected&&!state.armed);
 document.querySelectorAll('[data-command],#logo').forEach(b=>b.disabled=!live()||b.dataset.locked==='true');
}
function button(label,route,locked=false,expectedItem){
 const b=document.createElement('button');b.textContent=label;
 if(route){b.dataset.command=route;b.dataset.locked=String(locked);b.disabled=!live()||locked;b.addEventListener('click',()=>send(route,expectedItem));}
 return b;
}
async function read(route){const r=await api.observe(route);if(!Array.isArray(r)||r[0]!==200)return null;try{return JSON.parse(r[1]);}catch{return null;}}
async function send(route,item){
 if(!live())return;busy=true;controls();
 const expected=snapshot.fingerprint;
 try{
  if(item?.playlist){const detail=await read('/v1/playlist/'+item.playlist);const match=arr(detail?.items).find(x=>id(x)?.index===item.index);if(!match||match.is_hidden||!sameId(uid(match),item.uuid)){notice('Playlist changed; refresh and review.');return;}}
  const result=await api.command(route,expected,item);notice(result?.[0]>=200&&result[0]<300?'Command accepted; confirm output.':result?.[0]===0?'Command denied or unavailable; review output.':'Command failed; verify output.');
 }catch{notice('Command unavailable; check output.');await api.disarm();}
 finally{busy=false;controls();void refresh();}
}
function core(){const v=snapshot?.values??[];return {active:v[0]?.presentation??{},cursor:v[1]?.presentation_index??{},slide:v[2]??{}};}
function leaves(entries,prefix='',depth=0){if(depth>12)return [];return arr(entries).flatMap(x=>{const label=[prefix,name(x)].filter(Boolean).join(' / ');return Array.isArray(x.playlists)?leaves(x.playlists,label,depth+1):safe(uid(x))&&x.type==='playlist'?[{key:uid(x),label}]:[];});}
async function refresh(){
 if(refreshing){refreshQueued=true;return;}
 if(!state.visible||!state.connected||!$('pairing').hidden)return;
 refreshing=true;const g=generation,t=tab;const valid=()=>g===generation&&t===tab&&state.visible;
 try{
  if(t==='remote'){
   const {cursor,slide}=core();$('current').textContent=slide.current?.text||'No current slide';$('next').textContent=slide.next?.text||'No next slide';
   const key=uid(cursor.presentation_id);if(safe(key)&&Number.isInteger(cursor.index)&&cursor.index>=0){const r=await api.observe('/v1/presentation/'+key+'/thumbnail/'+cursor.index);if(valid()){const img=$('current-image');img.hidden=!(r?.[0]===200&&/^data:image\/(?:png|jpeg);base64,/.test(r[1]));if(!img.hidden)img.src=r[1];}}
   else $('current-image').hidden=true;
  }else if(t==='playlist'){
   const catalog=leaves(await read('/v1/playlists'));if(!valid())return;
   const picker=$('playlist-picker');picker.replaceChildren(new Option('Follow active playlist',''),...catalog.map(x=>new Option(x.label,x.key)));picker.value=selected;
   const {active,cursor}=core(),playlist=selected||uid(active.playlist);
   const detail=safe(playlist)?await read('/v1/playlist/'+playlist):null;if(!valid())return;
   playlistKey=playlist;playlistRows=arr(detail?.items);
   const items=$('items');items.replaceChildren();items.className='stack';
   for(const item of arr(detail?.items).filter(x=>!x.is_hidden)){
    const index=id(item)?.index,key=uid(item),label=name(item)||item.type||'Item';
    if(item.type==='header'){const h=document.createElement('h2');h.textContent=label;items.append(h);continue;}
    const b=button(label);b.dataset.playlistItem=key;b.onclick=()=>void showSlides(item,playlist,g).catch(()=>notice('Slide preview unavailable'));items.append(b);
    if(safe(key)&&Number.isInteger(index)&&index>=0&&['presentation','audio','media','livevideo'].includes(item.type))items.append(button('Start '+label,'/v1/playlist/'+playlist+'/'+index+'/trigger',false,{playlist,index,uuid:key}));
   }
   if(!items.children.length)items.textContent='No playlist items available.';
  }else{
   const paths={macros:'/v1/macros',props:'/v1/props',looks:'/v1/looks',stage:'/v1/stage/screens'};
   const values=await read(paths[t]);if(!valid())return;const panel=$(t);panel.replaceChildren();panel.className='stack';
   if(t==='stage'){
    const [layouts,mapping]=await Promise.all([read('/v1/stage/layouts'),read('/v1/stage/layout_map')]);if(!valid())return;
    const screens=arr(values).filter(x=>safe(uid(x)));
    const picker=document.createElement('select');picker.setAttribute('aria-label','Stage screen');
    picker.append(new Option('Select stage screen',''),...screens.map(screen=>new Option(name(screen)||uid(screen),uid(screen))));
    const chosen=screens.find(screen=>sameId(uid(screen),selectedScreen));selectedScreen=chosen?uid(chosen):'';picker.value=selectedScreen;
    picker.onchange=()=>{selectedScreen=picker.value;void refresh();};panel.append(picker);
    if(chosen){
     const current=arr(mapping).find(m=>sameId(uid(m.screen),uid(chosen)));
     const h=document.createElement('h2');h.textContent=(name(chosen)||uid(chosen))+' · '+(name(current?.layout)||'Current layout unavailable');panel.append(h);
     for(const layout of arr(layouts).filter(x=>safe(uid(x)))){
      const active=sameId(uid(current?.layout),uid(layout));const b=button(name(layout)+(active?' · Current':''),'/v1/stage/screen/'+uid(chosen)+'/layout/'+uid(layout));b.classList.toggle('active',active);panel.append(b);
      if(safe(uid(current?.layout))){
      const preview=button('Monitor '+(name(current.layout)||uid(current.layout)));
      preview.onclick=async()=>{if(await api.stage(uid(current.layout))){$('stage-layout').value=uid(current.layout);document.querySelector('[data-tab=remote]').click();}else notice('Stage preview unavailable');};
      panel.append(preview);
     }
    }
    }
   }else {const current=t==='looks'?await read('/v1/look/current'):null;if(!valid())return;for(const x of arr(values).filter(x=>safe(uid(x)))){
    const route=t==='macros'?'/v1/macro/'+uid(x)+'/trigger':t==='looks'?'/v1/look/'+uid(x)+'/trigger':'/v1/prop/'+uid(x)+'/'+(x.is_active?'clear':'trigger');
    const active=t==='props'?x.is_active===true:t==='looks'&&sameId(uid(current),uid(x));const b=button((t==='props'?(x.is_active?'Clear ':'Show '):'')+name(x)+(active?' · Active':''),route,t==='props'&&typeof x.is_active!=='boolean');b.classList.toggle('active',active);panel.append(b);
   }}
   if(!panel.children.length)panel.textContent='No options available.';
  }
 }catch{if(valid())notice('Observation unavailable; retrying.');}finally{refreshing=false;controls();if(refreshQueued){refreshQueued=false;void refresh();}}
}

function thumbnail(route,valid,apply){
 if(!valid())return;
 const cached=thumbnailCache.get(route);
 if(cached&&Date.now()-cached.time<15000){apply(cached.value);return;}
 thumbnailQueue.push({route,valid,apply});drainThumbnails();
}
function drainThumbnails(){
 while(thumbnailActive<3&&thumbnailQueue.length){
  const job=thumbnailQueue.shift();if(!job.valid())continue;
  thumbnailActive++;
  Promise.resolve().then(()=>api.observe(job.route)).then(r=>{
   if(r?.[0]!==200||typeof r[1]!=='string'||!/^data:image\/(?:png|jpeg);base64,/.test(r[1]))return;
   if(!job.valid())return;
   thumbnailCache.delete(job.route);thumbnailCache.set(job.route,{time:Date.now(),value:r[1]});
   while(thumbnailCache.size>32)thumbnailCache.delete(thumbnailCache.keys().next().value);
   job.apply(r[1]);
  }).catch(()=>{}).finally(()=>{thumbnailActive--;drainThumbnails();});
 }
}

async function showSlides(item,playlist,g){
 const selection=++slideGeneration;slideSelection=null;const panel=$('slides');panel.replaceChildren();panel.className='stack';
 const {active,cursor}=core(),target=item.presentation_info?.presentation_uuid||item.target_uuid||uid(item);
 if(!safe(target)||item.type!=='presentation')return;
 const activeItem=active.playlist_item||active.item;
 const isActive=sameId(uid(activeRow(active,cursor,playlist,playlistRows)),uid(item))&&sameId(uid(cursor.presentation_id),target);
 const response=await read(isActive?'/v1/presentation/active':'/v1/presentation/'+target);
 if(g!==generation||selection!==slideGeneration||tab!=='playlist')return;
 const p=response?.presentation??response,groups=arr(p?.groups),info=(isActive?activeItem?.presentation_info:null)??item.presentation_info??{};
 const arrangement=arr(p?.arrangements).find(x=>sameId(uid(x),info.arrangement_uuid)||(!info.arrangement_uuid&&info.arrangement_name&&name(x)===info.arrangement_name));
 const ordered=arr(arrangement?.groups).map(k=>groups.find(x=>sameId(uid(x),k)));
 const verified=ordered.length>0&&ordered.every(Boolean);
 const master=!info.arrangement_uuid&&!info.arrangement_name||String(info.arrangement_name).toLowerCase()==='master';
 const slides=(verified?ordered:groups).flatMap(x=>arr(x.slides));
 slideSelection={playlist,item:uid(item),target};
 for(const [index,slide] of slides.entries()){
  const b=button(slide.text||slide.label||'Slide '+(index+1),'/v1/presentation/active/'+index+'/trigger',!isActive||!(verified||master)||slide.enabled===false,{presentationId:target,arrangementId:info.arrangement_uuid,arrangementName:info.arrangement_name,slideText:slide.text??''});
  b.classList.add('slide');b.dataset.index=String(index);b.dataset.safeSlide=String((verified||master)&&slide.enabled!==false);panel.append(b);
  if(index<24)thumbnail('/v1/presentation/'+target+'/thumbnail/'+index,()=>selection===slideGeneration&&g===generation&&b.isConnected&&state.visible,src=>{const img=document.createElement('img');img.alt='';img.loading='lazy';img.src=src;b.prepend(img);});
 }
 if(!slides.length)panel.textContent='No slides available.';controls();
}
api.onState(s=>{state=s;if(!s.visible||!s.connected){snapshot=null;generation++;slideSelection=null;playlistRows=[];playlistKey='';thumbnailCache.clear();thumbnailQueue.length=0;$('slides').replaceChildren();$('stage-image').hidden=true;$('current-image').hidden=true;}controls();});
api.onSnapshot(s=>{snapshot=s;controls();if(tab==='remote'){const {slide}=core();$('current').textContent=slide.current?.text||'';$('next').textContent=slide.next?.text||'';}});
api.onNotice(notice);api.onLogo(e=>notice(e.message));
api.onStage(e=>{if(e.kind==='frame'){$('stage-image').src=e.message;$('stage-image').hidden=false;}else{$('preview-status').textContent=e.message;if(e.kind!=='waiting')$('stage-image').hidden=true;}});
$('arm').onclick=async()=>{if(state.armed)await api.disarm();else if($('pairing').hidden)await api.arm();};
$('settings').onclick=async()=>{await api.disarm();await api.closeStage();$('pairing').hidden=!$('pairing').hidden;generation++;controls();};
$('pair').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),value={address:f.get('address'),remotePassword:f.get('remotePassword'),stagePassword:f.get('stagePassword')};for(const k of ['remotePort','stagePort'])if(f.get(k))value[k]=Number(f.get(k));const result=await api.pair(value);e.target.elements.remotePassword.value='';e.target.elements.stagePassword.value='';if(!result?.config)notice(result?.error||'Connection could not be saved');else{$('pairing').hidden=true;notice('Connection saved');}};
$('forget').onclick=async()=>{if(await api.forget()===true){$('pair').reset();notice('Connection removed');}else notice('Connection could not be removed; retry.');};
$('logo').onclick=async()=>{if(!live())return;busy=true;controls();try{if(await api.logo(snapshot.fingerprint)!==true)notice('Logo command denied');}catch{notice('Logo command unavailable');}finally{busy=false;controls();}};
$('preview').onclick=async()=>{if(await api.stage($('stage-layout').value)!==true)notice('Stage preview unavailable');};
$('preview-stop').onclick=async()=>{await api.closeStage();$('stage-image').hidden=true;};
$('playlist-picker').onchange=e=>{selected=e.target.value;generation++;slideSelection=null;$('slides').replaceChildren();void refresh();};
document.querySelectorAll('footer [data-command]').forEach(b=>b.onclick=()=>send(b.dataset.command));
document.querySelectorAll('#tabs button').forEach(b=>b.onclick=()=>{tab=b.dataset.tab;generation++;for(const x of document.querySelectorAll('main>section'))x.hidden=x.id!==tab;for(const x of document.querySelectorAll('#tabs button'))x.classList.toggle('active',x===b);if(tab!=='remote')void api.closeStage();void refresh();});
api.status().then(s=>{state=s.state;config=s.config;simulator=!!s.simulator;monitorOnly=!!s.monitorOnly;document.body.classList.toggle('monitor',monitorOnly);$('settings').hidden=simulator||monitorOnly;if(config){for(const k of ['address','remotePort','stagePort'])$('pair').elements[k].value=config[k]??'';}else if(!monitorOnly)$('pairing').hidden=false;controls();});
setInterval(()=>void refresh(),2500);
