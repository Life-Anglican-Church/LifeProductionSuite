'use strict';
const {randomUUID}=require('node:crypto');
const {isIPv4}=require('node:net');
class SwitchEngine {
 constructor(request,publish=()=>{}) {
  this.request=request;this.publish=publish;this.host='';this.token='';this.session=randomUUID();
  this.active=false;this.armed=false;this.state=null;this.busy=false;this.simulator=false;
  this.message='';this.pending=null;this.poll=null;this.release=Promise.resolve();this.timer=null;this.epoch=0;this.releasing=0;this.pairing=false;this.uncertain=null;
 }
 snapshot(){return {host:this.host,paired:!!(this.host&&this.token),active:this.active,armed:this.armed,state:this.state,busy:this.busy,simulator:this.simulator,waiting:!!this.pending||this.busy||!!this.releasing||this.pairing||!!this.uncertain,uncertain:!!this.uncertain,message:this.message};}
 emit(){this.publish(this.snapshot());}
 async pair(host,token){
  if(typeof host!=='string'||typeof token!=='string'||!isIPv4(host.trim())||!/^[a-f0-9]{32}$/i.test(token.trim()))throw Error('Invalid pairing details');
  if(this.pairing)throw Error('Pairing already in progress');this.pairing=true;
  try{const release=this.disarm();const epoch=this.epoch;await release;if(epoch!==this.epoch)throw Error('Pairing cancelled');if(this.uncertain)throw Error('Previous session release unconfirmed');this.host=host.trim();this.token=token.trim().toLowerCase();this.state=null;this.message='';}finally{this.pairing=false;this.emit();}await this.refresh();
 }
 async disarm({retryUncertain=true}={}){
  const host=this.host,token=this.token,id=this.session,pending=this.pending,release=this.armed||!!pending;
  this.releasing++;
  this.epoch++;this.pollAbort?.abort();this.session=randomUUID();this.armed=false;this.state=null;this.pending=null;this.emit();
  const previous=this.release;
  this.release=(async()=>{await previous;const target=(retryUncertain&&this.uncertain)||(release&&host&&token?{host,token,id}:null);if(!target)return;
   // Wait for an in-flight arm/command before releasing its session.
   if(pending)await pending.catch(()=>{});
   try{const reply=await this.request(target.host,target.token,target.id,'disarm',{});if(reply?.ok!==true)throw Error('Release not acknowledged');if(this.uncertain)this.message='';this.uncertain=null;}catch{this.uncertain=target;this.message='Remote disarm unconfirmed. Check booth.';this.emit();}
  })();
  try{await this.release;}finally{this.releasing--;this.emit();}
 }
 async resume({signal}={}){
  if(this.active||signal?.aborted)return;
  const epoch=this.epoch;await this.release;
  if(this.active||signal?.aborted||epoch!==this.epoch)return;
  this.suspension=null;
  this.active=true;this.timer=setInterval(()=>void this.refresh(),850);void this.refresh();
 }
 deactivate(){
  this.active=false;clearInterval(this.timer);this.timer=null;
  // Invalidate both a scheduled send and a resume waiting on the previous lease release.
  this.epoch++;
  return this.suspension??=this.disarm({retryUncertain:false});
 }
 async suspend(){await this.deactivate();}
 async refresh(){
  if(!this.active||!this.host||!this.token||this.poll||this.pending||this.releasing||this.pairing)return;
  const epoch=this.epoch,id=this.session,host=this.host,token=this.token;
  const controller=new AbortController();
  const task=Promise.resolve().then(()=>this.active&&epoch===this.epoch?this.request(host,token,id,'state',undefined,{signal:controller.signal}):null);
  this.poll=task;this.pollAbort=controller;
  try{
   const reply=await task;if(!reply||epoch!==this.epoch||!this.active)return;
   const s=reply.state;
   if(s&&(!Array.isArray(s.inputs)||s.inputs.some(i=>!i||!Number.isInteger(i.id)||typeof i.name!=='string')||!Number.isInteger(s.preview)||!Number.isInteger(s.program)||typeof s.dsk!=='boolean'||typeof s.transitioning!=='boolean'))throw Error('Invalid booth state');
   this.state=s?{inputs:s.inputs.map(i=>({id:i.id,name:i.name.slice(0,120)})),preview:s.preview,program:s.program,dsk:s.dsk,transitioning:s.transitioning}:null;this.busy=!!reply.busy;this.simulator=!!reply.simulator;
   if(this.message==='Booth unavailable')this.message='';
   if(this.armed&&(!s||!reply.armed)){this.message='Live control ended';await this.disarm();}
  }catch{if(epoch===this.epoch){this.message='Booth unavailable';await this.disarm();}}
  finally{if(this.poll===task){this.poll=null;this.pollAbort=null;}this.emit();}
 }
 async command(action,source){
  if(!this.active||!this.state||this.busy||this.pending||this.releasing||this.pairing||this.uncertain||(!this.armed&&action!=='arm'))return false;
  let body;const s=this.state;
  if(action==='arm'&&!this.armed)body={};
  if(action==='preview'&&Number.isInteger(source)&&s.inputs.some(i=>i.id===source))body={source};
  if(action==='dsk')body={onAir:!s.dsk};
  if((action==='cut'||action==='auto')&&!s.transitioning)body={preview:s.preview,program:s.program};
  if(!body)return false;
  const epoch=++this.epoch,id=this.session,host=this.host,token=this.token;
  const task=Promise.resolve().then(()=>this.active&&epoch===this.epoch?this.request(host,token,id,action,body):null);this.pending=task;this.emit();
  try{const reply=await task;if(reply?.ok!==true)throw Error('Command not acknowledged');if(epoch!==this.epoch||!this.active)return false;
   if(action==='arm')this.armed=true;this.state=null;this.message='';return true;
  }catch{if(epoch===this.epoch){this.message='Command unconfirmed. Check booth.';await this.disarm();}return false;}
  finally{if(this.pending===task)this.pending=null;this.emit();void this.refresh();}
 }
}
module.exports={SwitchEngine};
