'use strict';
const api=window.lifeLight;
const address=document.getElementById('address'),status=document.getElementById('status'),scan=document.getElementById('scan'),hosts=document.getElementById('hosts'),form=document.getElementById('connect');
const observe=document.getElementById('observe'),playback=document.getElementById('playback');
let verified=false,busy=false,operator=false;
function buttons(){observe.disabled=!verified||busy;playback.disabled=!verified||!operator||busy;}
async function activate(mode){
 if(!verified||busy)return;
 busy=true;buttons();
 try{if(!await api.activate(mode))report('Activation cancelled or unavailable.');}
 catch{report('Unable to activate host.');}
 finally{try{const current=await api.status();verified=!!current.host;if(current.reason)report(current.reason);}catch{verified=false;}busy=false;buttons();}
}
playback.addEventListener('click',()=>activate('playback'));
observe.addEventListener('click',()=>activate());
function report(message){status.textContent=message;}
scan.addEventListener('click',async()=>{
 scan.disabled=true;hosts.replaceChildren();report('Searching for lighting hosts…');
 try{const results=await api.discover();for(const host of results){const button=document.createElement('button');button.textContent=(host.name?host.name+' · ':'')+host.origin;button.addEventListener('click',()=>{address.value=host.origin.replace(/^(https:\/\/[^/]+)$/,(s)=>new URL(s).port?s:s+':443');address.focus();});hosts.append(button);}report(results.length?'Select a host to verify.':'No hosts found. Enter an address manually.');}
 catch{report('Discovery unavailable. Enter an address manually.');}finally{scan.disabled=false;}
});
form.addEventListener('submit',async event=>{
 event.preventDefault();if(busy)return;busy=true;verified=false;buttons();const button=form.querySelector('button');button.disabled=true;observe.disabled=playback.disabled=true;report('Checking host identity…');
 try{const host=await api.connect(address.value);operator=host.operator===true;report((operator?'Verified · Disarmed · ':'Verified · Observation only for this host version · ')+host.origin);verified=true;}
 catch{report('Host verification failed or was cancelled.');}finally{busy=false;buttons();button.disabled=false;}
});
Promise.all([api.remembered(),api.status()]).then(([host,current])=>{
 if(host?.origin&&!address.value)address.value=new URL(host.origin).port?host.origin:host.origin+':443';
 if(current.reason)report(current.reason);
 if(host?.simulator){
  address.readOnly=true;scan.closest('section').hidden=true;
  document.querySelector('main > p').textContent='Connect to the local lighting simulator.';
  playback.textContent='Arm simulator playback';
  document.querySelector('small').textContent='Simulator playback is restricted to scene, hold and master controls.';
 }
 if(host?.monitorOnly){
  scan.closest('section').hidden=form.closest('section').hidden=true;
  playback.hidden=observe.hidden=true;
  document.querySelector('small').hidden=true;
  document.querySelector('main > p').textContent='Live monitor · Equipment controls locked';
  function show(state){
   report(!state.enabled&&host.origin?'Disconnected. Use Connections to reconnect.':state.reason||(!host.origin?'Use Connections to find and verify your lighting host.':
     !state.enabled?'Disconnected. Use Connections to reconnect.':'Use Connections to manage the remembered lighting host.'));
  }
  show(current);
  setInterval(()=>void api.status().then(show).catch(()=>{}),1800);
 }
}).catch(()=>{});
