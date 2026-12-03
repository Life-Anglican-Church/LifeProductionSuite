'use strict';
// Only ordinary scene playback and bounded master/hold controls are admitted.
// Never accept takeover, preview, host arm/release, or arbitrary extra fields.
function playbackRequest(details,origin,armed){
 if(!armed||details.method!=='POST'||details.url!==origin+'/api/command')return false;
 try{
 const parts=details.uploadData;
 if(!Array.isArray(parts)||parts.length!==1||!parts[0].bytes)return false;
 const bytes=Buffer.from(parts[0].bytes);
 if(bytes.length>4096)return false;
 const c=JSON.parse(bytes.toString('utf8'));
 if(!c||Array.isArray(c)||!['play','hold','master'].includes(c.op))return false;
 const common=['op','clientId','revision','editing','compact'];
 const specific=c.op==='play'?['sceneId','fadeMs','takeover']:c.op==='master'?['value']:[];
 if(Object.keys(c).some(k=>![...common,...specific].includes(k)))return false;
 if(c.op==='play'&&(typeof c.sceneId!=='string'||!c.sceneId||c.sceneId.length>160))return false;
 if(c.op==='master'&&(!Number.isFinite(c.value)||c.value<0||c.value>1))return false;
 if(c.takeover!==undefined&&c.takeover!==false)return false;
 if(c.clientId!==undefined&&(typeof c.clientId!=='string'||c.clientId.length>128))return false;
 if(c.revision!==undefined&&(!Number.isSafeInteger(c.revision)||c.revision<0))return false;
 if(c.compact!==undefined&&typeof c.compact!=='boolean')return false;
 if(c.editing!==undefined&&c.editing!==false)return false;
 if(c.fadeMs!==undefined&&(!Number.isFinite(c.fadeMs)||c.fadeMs<0||c.fadeMs>60000))return false;
 return true;
 }catch{return false;}
}
module.exports={playbackRequest};
