'use strict';
const dgram=require('node:dgram');
const os=require('node:os');
const net=require('node:net');
const {normalizeHost}=require('./security.cjs');
function parseReply(bytes,peer){
 try{
 if(bytes.length>4096 || !net.isIPv4(peer.address))return null;
 const data=JSON.parse(bytes.toString('utf8'));
 if(data.service!=='lifeac-lighting')return null;
 const u=new URL(data.url);
 if(u.hostname!==peer.address || u.protocol!=='https:' || !u.port)return null;
 return {origin:normalizeHost(data.url),name:typeof data.name==='string'?data.name.slice(0,128):'',fingerprint:typeof data.fingerprint==='string'?data.fingerprint.slice(0,128):''};
 }catch{return null;}
}
function broadcastTargets(interfaces=os.networkInterfaces()){
 const targets=new Set(['255.255.255.255']);
 for(const entry of Object.values(interfaces).flat()){
 if(!entry || entry.internal || entry.family!=='IPv4' || !net.isIPv4(entry.address) || !net.isIPv4(entry.netmask))continue;
 const mask=entry.netmask.split('.').map(Number);
 targets.add(entry.address.split('.').map((v,i)=>Number(v)|(~mask[i]&255)).join('.'));
 }
 return [...targets];
}
function discover({duration=4200,signal,createSocket=()=>dgram.createSocket('udp4'),targets=broadcastTargets()}={}){
 return new Promise(resolve=>{
 if(signal?.aborted)return resolve([]);
 const socket=createSocket(),found=new Map();let done=false,repeat,timer;
 function finish(){if(done)return;done=true;clearInterval(repeat);clearTimeout(timer);signal?.removeEventListener('abort',finish);try{socket.close();}catch{}resolve([...found.values()]);}
 signal?.addEventListener('abort',finish,{once:true});
 socket.on('error',finish);
 socket.on('message',(bytes,peer)=>{if(done)return;const result=parseReply(bytes,peer);if(result&&found.size<128)found.set(result.origin,result);});
 timer=setTimeout(finish,duration);
 try{socket.bind(0,'0.0.0.0',()=>{if(done)return;try{socket.setBroadcast(true);const send=()=>{for(const target of targets)socket.send(Buffer.from('{"service":"lifeac-discover"}'),47833,target,()=>{});};send();repeat=setInterval(send,900);}catch{finish();}});}catch{finish();}
 });
}
module.exports={discover,parseReply,broadcastTargets};
