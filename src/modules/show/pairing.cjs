'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const crypto=require('node:crypto');
const {endpoint}=require('./transport.cjs');
function validate(value){
 if(!value||typeof value!=='object')throw Error('Invalid configuration');
 const {address,remotePort,stagePort,remotePassword='',stagePassword=''}=value;
 const host=endpoint(address,'/');
 for(const port of [remotePort,stagePort])if(port!==undefined)endpoint(address,'/',port);
 for(const password of [remotePassword,stagePassword])if(typeof password!=='string'||password.length>1024)throw Error('Invalid credential');
 return {address:host.origin,remotePort,stagePort,remotePassword,stagePassword};
}
function createStore({directory,safeStorage}){
 const file=path.join(directory,'show-pairing.enc');
 let queue=Promise.resolve();
 function serialize(fn){const next=queue.then(fn);queue=next.catch(()=>{});return next;}
 function check(){
  if(!safeStorage.isEncryptionAvailable()||safeStorage.getSelectedStorageBackend?.()==='basic_text')throw Error('Secure credential storage unavailable');
 }
 return {
  load:()=>serialize(async()=>{
   let bytes;try{bytes=await fs.readFile(file);}catch(e){if(e.code==='ENOENT')return null;throw Error('Cannot read pairing');}
   check();
   if(bytes.length>16384)throw Error('Invalid pairing');
   try{return validate(JSON.parse(safeStorage.decryptString(bytes)));}catch{throw Error('Cannot decrypt pairing');}
  }),
  save:value=>serialize(async()=>{
   const config=validate(value);check();
   const bytes=safeStorage.encryptString(JSON.stringify(config));
   await fs.mkdir(directory,{recursive:true,mode:0o700});
   const temp=file+'.'+crypto.randomUUID()+'.tmp';
   try{await fs.writeFile(temp,bytes,{mode:0o600,flag:'wx'});await fs.rename(temp,file);}
   finally{await fs.rm(temp,{force:true});}
  }),
  clear:()=>serialize(()=>fs.rm(file,{force:true}))
 };
}
module.exports={createStore,validate};
