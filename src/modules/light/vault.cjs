'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
function createVault({directory,safeStorage,io=fs}){
 const file=path.join(directory,'lighting-vault.json');
 function available(){return safeStorage.isEncryptionAvailable() && safeStorage.getSelectedStorageBackend?.()!=='basic_text';}
 function read(){try{if(!available())return {};const raw=io.readFileSync(file);if(raw.length>65536)return {};const data=JSON.parse(safeStorage.decryptString(raw));return data&&typeof data==='object'&&!Array.isArray(data)?data:{};}catch{return {};}}
 function write(data){if(!available())throw Error('Secure storage unavailable');io.mkdirSync(directory,{recursive:true,mode:0o700});const temp=file+'.'+crypto.randomUUID()+'.tmp';try{io.writeFileSync(temp,safeStorage.encryptString(JSON.stringify(data)),{mode:0o600,flag:'wx'});io.renameSync(temp,file);}finally{try{io.unlinkSync(temp);}catch{}}}
 function validPin(pin){return typeof pin==='string'&&/^(?:[A-F0-9]{2}:){31}[A-F0-9]{2}$/.test(pin);}
 return {
 available,
 browserIdentity(){const i=read().browserIdentity;return typeof i==='string'?i:null;},
 setBrowserIdentity(identity){const data=read();data.browserIdentity=identity;write(data);},
 identity(){const i=read().identity;return i&&validPin(i.fingerprint)?i:null;},
 trust({origin,name,fingerprint}){if(!validPin(fingerprint))throw Error('Invalid certificate fingerprint');const data=read();if(data.identity?.fingerprint!==fingerprint||data.identity?.origin!==origin)delete data.account;data.identity={origin,name,fingerprint};write(data);},
 saved(pin){const data=read();return validPin(pin)&&data.identity?.fingerprint===pin?data.account??null:null;},
 remember(pin,credentials){const data=read();if(!validPin(pin)||data.identity?.fingerprint!==pin)throw Error('Untrusted host');if(typeof credentials?.name!=='string'||typeof credentials?.password!=='string'||credentials.name.length>256||credentials.password.length>4096)throw Error('Invalid credentials');data.account={name:credentials.name,password:credentials.password};write(data);},
 forget(){const data=read();delete data.account;write(data);}
 };
}
module.exports={createVault};
