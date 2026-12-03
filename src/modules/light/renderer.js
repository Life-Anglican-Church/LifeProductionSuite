'use strict';
const api=window.lifeLight;
const address=document.getElementById('address'),status=document.getElementById('status'),scan=document.getElementById('scan'),hosts=document.getElementById('hosts'),form=document.getElementById('connect');
const observe=document.getElementById('observe'),playback=document.getElementById('playback');
playback.addEventListener('click',async()=>{playback.disabled=observe.disabled=true;try{if(!await api.activate('playback'))report('Playback activation cancelled or unavailable.');}catch{report('Unable to arm playback.');}finally{playback.disabled=observe.disabled=false;}});
observe.addEventListener('click',async()=>{observe.disabled=true;try{if(!await api.activate())report('Observation cancelled or unavailable.');}catch{report('Unable to open observation.');}finally{observe.disabled=false;}});
function report(message){status.textContent=message;}
scan.addEventListener('click',async()=>{
 scan.disabled=true;hosts.replaceChildren();report('Searching for lighting hosts…');
 try{const results=await api.discover();for(const host of results){const button=document.createElement('button');button.textContent=(host.name?host.name+' · ':'')+host.origin;button.addEventListener('click',()=>{address.value=host.origin;address.focus();});hosts.append(button);}report(results.length?'Select a host to verify.':'No hosts found. Enter an address manually.');}
 catch{report('Discovery unavailable. Enter an address manually.');}finally{scan.disabled=false;}
});
form.addEventListener('submit',async event=>{
 event.preventDefault();const button=form.querySelector('button');button.disabled=true;observe.disabled=playback.disabled=true;report('Checking host identity…');
 try{const host=await api.connect(address.value);report('Verified · Disarmed · '+host.origin);observe.disabled=playback.disabled=false;}
 catch{report('Host verification failed or was cancelled.');}finally{button.disabled=false;}
});
api.remembered().then(host=>{if(host&&!address.value)address.value=host.origin;}).catch(()=>{});
