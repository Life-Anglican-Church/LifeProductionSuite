'use strict';
function allowNavigation({id,url,main,local,verifiedOrigin}){
 if(id!=='light'||main!==true||typeof url!=='string')return false;
 if(url===local)return true;
 try{const target=new URL(url),approved=verifiedOrigin?.();if(typeof approved!=='string')return false;const origin=new URL(approved);return origin.protocol==='https:'&&approved===origin.origin&&target.protocol==='https:'&&!target.username&&!target.password&&target.origin===origin.origin;}catch{return false;}
}
module.exports={allowNavigation};
