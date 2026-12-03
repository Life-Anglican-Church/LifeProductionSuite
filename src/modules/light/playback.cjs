'use strict';
// Only ordinary scene playback is admitted in the first armed mode.
// Never accept takeover, preview, host arm/release, or arbitrary extra fields.
function playbackRequest(details,origin,armed){
 if(!armed||details.method!=='POST'||details.url!==origin+'/api/command')return false;
 try{
 const parts=details.uploadData;
 if(!Array.isArray(parts)||parts.length!==1||!parts[0].bytes)return false;
 const bytes=Buffer.from(parts[0].bytes);
 if(bytes.length>4096)return false;
 const c=JSON.parse(bytes.toString('utf8'));
 if(!c||Array.isArray(c)||c.op!=='play'||typeof c.sceneId!=='string'||!c.sceneId||c.sceneId.length>160)return false;
 if(Object.keys(c).some(k=>!['op','sceneId','fadeMs','clientId','revision','editing','compact','takeover'].includes(k)))return false;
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
