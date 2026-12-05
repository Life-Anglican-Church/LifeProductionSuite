'use strict';
const api=window.lifeLight;
const address=document.getElementById('address'),status=document.getElementById('status'),scan=document.getElementById('scan'),hosts=document.getElementById('hosts'),form=document.getElementById('connect');
const observe=document.getElementById('observe'),playback=document.getElementById('playback');
let verified=false,busy=false;
function buttons(){observe.disabled=playback.disabled=!verified||busy;}
async function activate(mode){
 if(!verified||busy)return;
 busy=true;buttons();
 try{if(!await api.activate(mode))report('Activation cancelled or unavailable.');}
 catch{report('Unable to activate host.');}
 finally{try{verified=!!(await api.status()).host;}catch{verified=false;}busy=false;buttons();}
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
 try{const host=await api.connect(address.value);report('Verified · Disarmed · '+host.origin);verified=true;}
 catch{report('Host verification failed or was cancelled.');}finally{busy=false;buttons();button.disabled=false;}
});
api.remembered().then(host=>{if(host&&!address.value)address.value=host.origin;if(host?.simulator){address.readOnly=true;scan.closest('section').hidden=true;document.querySelector('main > p').textContent='Connect to the local lighting simulator.';playback.textContent='Arm simulator playback';document.querySelector('small').textContent='Simulator playback is restricted to scene, hold and master controls.';}}).catch(()=>{});

api.remembered().then(info=>{
 if(!info?.monitorOnly)return;
 for(const section of document.querySelectorAll('main > section'))if(!section.contains(status))section.hidden=true;
 observe.hidden=playback.hidden=true;
 document.querySelector('small').hidden=true;
 document.querySelector('main > p').textContent='Live monitor · Equipment control locked';
 const refresh=async()=>{
  try{
   const state=await api.status();
   report(!state.enabled&&info.origin?'Disconnected. Use Connections to reconnect.':state.diagnostic||(info.origin?'Connecting to the remembered lighting host. Use Connections to manage it.':'Open Connections to find and verify your lighting host.'));
  }catch{report('Lighting monitor is suspended.');}
 };
 void refresh();
 setInterval(refresh,1800);
}).catch(()=>{});
