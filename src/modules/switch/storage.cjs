'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {isIPv4}=require('node:net');
function createStorage(root,safeStorage){
 const file=path.join(root,'lifeswitch','pairing.json');
 function available(){return safeStorage.isEncryptionAvailable()&&safeStorage.getSelectedStorageBackend?.()!=='basic_text';}
 return {
  load(){try{if(!available())return null;const saved=JSON.parse(fs.readFileSync(file,'utf8'));const token=safeStorage.decryptString(Buffer.from(saved.code,'base64'));return isIPv4(saved.host)&&/^[a-f0-9]{32}$/.test(token)?{host:saved.host,token}:null;}catch{return null;}},
  save(host,token){const tmp=file+'.tmp';try{if(!available())throw Error('Encryption unavailable');if(!isIPv4(host)||!/^[a-f0-9]{32}$/.test(token))throw Error('Invalid pairing');fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});fs.writeFileSync(tmp,JSON.stringify({host,code:safeStorage.encryptString(token).toString('base64')}),{mode:0o600});fs.renameSync(tmp,file);return true;}catch{try{fs.unlinkSync(tmp);}catch{}try{fs.unlinkSync(file);}catch{}return false;}}
 };
}
module.exports={createStorage};
