'use strict';
const http=require('node:http');
const {isIPv4}=require('node:net');
const actions=new Set(['state','arm','disarm','preview','cut','auto','dsk']);
function request(host,token,session,action,body,{signal}={}){
 return new Promise((resolve,reject)=>{
  if(!isIPv4(host)||!actions.has(action)||!/^[a-f0-9]{32}$/.test(token))return reject(Error('Invalid request'));
  const data=body===undefined?undefined:JSON.stringify(body);
  const headers={Authorization:'Bearer '+token,'X-LifeSWITCH-Session':session};
  if(data!==undefined){headers['Content-Type']='application/json';headers['Content-Length']=Buffer.byteLength(data);}
  const req=http.request({host,port:8765,path:'/'+action,method:data===undefined?'GET':'POST',headers,agent:false,signal},res=>{
   let size=0;const chunks=[];
   res.on('data',chunk=>{size+=chunk.length;if(size>65536){req.destroy(Error('Response too large'));return;}chunks.push(chunk);});
   res.on('error',reject);res.on('aborted',()=>reject(Error('Response aborted')));
   res.on('end',()=>{try{if(res.statusCode!==200)throw Error('Booth rejected request');const value=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid response');resolve(value);}catch(e){reject(e);}});
  });
  const timer=setTimeout(()=>req.destroy(Error('Booth timeout')),action==='state'?2200:10500);
  req.on('error',reject);req.on('close',()=>clearTimeout(timer));req.end(data);
 });
}
module.exports={request};
