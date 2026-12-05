'use strict';
const api=window.lifeswitch,$=id=>document.getElementById(id);
let view=null;
function render(v){
 view=v;const s=v.state,enabled=!v.monitorOnly&&v.active&&v.armed&&s&&!v.waiting;
 $('status').textContent=v.uncertain?'Remote disarm unconfirmed':!v.active?(v.monitorOnly&&!v.enabled?'Disconnected · Connections':'Suspended'):!v.paired?(v.monitorOnly?'Use Connections':'Pair with booth'):!s?'Waiting for switcher':(v.simulator?(v.monitorOnly?'Booth simulator · ':'Simulator · '):'ATEM · ')+(v.armed?'Armed':'Monitor only');
 const inputs=s?.inputs||[],name=id=>inputs.find(i=>i.id===id)?.name||'Input '+id;
 $('preview').textContent=s?name(s.preview):'—';$('program').textContent=s?name(s.program):'—';
 $('sources').replaceChildren(...Array.from({length:8},(_,i)=>{const id=i+1,b=document.createElement('button');b.textContent=id+' · '+name(id);b.disabled=!enabled||!inputs.some(x=>x.id===id);b.classList.toggle('preview',s?.preview===id);b.classList.toggle('program',s?.program===id);b.onclick=()=>invoke(()=>api.command('preview',id));return b;}));
 document.querySelectorAll('[data-command]').forEach(b=>{b.disabled=!enabled||(b.dataset.command!=='dsk'&&s?.transitioning);if(b.dataset.command==='dsk')b.textContent='Lower Thirds · '+(s?.dsk?'ON':'OFF');});
 $('arm').disabled=!v.active||!s||v.armed||v.waiting;$('disarm').disabled=!v.armed&&!v.waiting;$('arm').hidden=$('disarm').hidden=!!v.monitorOnly;$('pair').hidden=v.simulator||!!v.monitorOnly;$('pair').disabled=!v.active||v.uncertain;$('disarm').textContent=v.uncertain?'Retry remote disarm':'Disarm';
 $('message').textContent=v.message||'';if(!v.active||v.uncertain){for(const id of ['confirm','pairing'])if($(id).open)$(id).close('cancel');$('code').value='';}
}
async function invoke(fn){try{await fn();}catch{$('message').textContent='Request failed. Check connection.';}}
 document.querySelectorAll('[data-command]').forEach(b=>b.onclick=()=>invoke(()=>api.command(b.dataset.command)));
 $('arm').onclick=()=>$('confirm').showModal();
 $('confirm').onclose=()=>{if($('confirm').returnValue==='arm'&&view?.active)invoke(()=>api.command('arm'));$('confirm').returnValue='';};
 $('disarm').onclick=()=>invoke(()=>api.disarm());
 $('pair').onclick=()=>{$('host').value=view?.host||'';$('code').value='';$('error').textContent='';$('pairing').showModal();};
 $('cancel').onclick=()=>$('pairing').close();
 $('pair-form').onsubmit=async e=>{e.preventDefault();const b=e.target.querySelector('[type=submit]');b.disabled=true;try{const remembered=await api.pair($('host').value,$('code').value);if(remembered)$('pairing').close();else $('error').textContent='Pairing available for this session only.';}catch{$('error').textContent='Check IPv4 address and pairing code.';}finally{$('code').value='';b.disabled=false;}};
 api.subscribe(render);api.snapshot().then(render).catch(()=>{$('status').textContent='Adapter unavailable';});
