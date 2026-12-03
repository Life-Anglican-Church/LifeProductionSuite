'use strict';
const ids=['show','switch','light'];
const defaults={order:ids,split:0.6,vertical:0.5,locked:false};
function normalize(value={}){
 if(!value||typeof value!=='object')value={};
 const order=Array.isArray(value.order)?[...new Set(value.order.filter(x=>ids.includes(x)))]:ids.slice();
 const clamp=(x,d)=>typeof x==='number'&&Number.isFinite(x)?Math.max(.25,Math.min(.75,x)):d;
 return {order:order.length?order:ids.slice(),split:clamp(value.split,.6),vertical:clamp(value.vertical,.5),locked:value.locked===true};
}
function bounds(width,height,value){
 const {order,split,vertical}=normalize(value);const w=Math.max(0,Math.floor(width)),h=Math.max(0,Math.floor(height));
 const x=Math.floor(w*split),y=Math.floor(h*vertical);
 return Object.fromEntries(order.map((id,i)=>[id,order.length===1?{x:0,y:0,width:w,height:h}:i===0?{x:0,y:0,width:x,height:h}:order.length===2?{x,y:0,width:w-x,height:h}:i===1?{x,y:0,width:w-x,height:y}:{x,y,width:w-x,height:h-y}]));
}
module.exports={normalize,bounds,defaults};
