'use strict';
const {normalize}=require('./layout.cjs');
const builtins={Slides:{order:['show','switch','light'],split:.6,vertical:.5},Video:{order:['switch','show','light'],split:.6,vertical:.5},Lighting:{order:['light','show','switch'],split:.7,vertical:.5}};
function normalizePresets(value){const result=Object.create(null);if(!value||typeof value!=='object'||Array.isArray(value))return result;for(const [name,layout] of Object.entries(value).slice(0,30)){if(validName(name))result[name]=normalize(layout);}return result;}
function validName(name){return typeof name==='string'&&name===name.trim()&&/^[\p{L}\p{N} _-]{1,40}$/u.test(name)&&!['__proto__','constructor','prototype'].includes(name);}
module.exports={builtins,normalizePresets,validName};
