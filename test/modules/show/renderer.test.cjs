'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../../../src/modules/show/renderer.js'),'utf8');
function fixture(){
 const element=()=>({hidden:true,dataset:{},classList:{toggle(){}},elements:{},replaceChildren(){}});
 const nodes=new Map();
 const document={body:element(),getElementById(key){if(!nodes.has(key))nodes.set(key,element());return nodes.get(key);},querySelectorAll:()=>[]};
 const api={onState(){},onSnapshot(){},onNotice(){},onLogo(){},onStage(){},status:()=>Promise.resolve({state:{},config:null})};
 const ctx=vm.createContext({window:{lifeShow:api},document,setInterval(){}});
 vm.runInContext(source,ctx);
 return vm.runInContext('activeRow',ctx);
}
const item=(uuid,index,name,target)=>({id:{uuid,index,name},type:'presentation',presentation_info:{presentation_uuid:target}});
const active=(reported)=>({playlist:{uuid:'LIST-A'},playlist_item:{id:reported}});
const cursor={presentation_id:{uuid:'P-A'}};
test('renderer resolves active cue by UUID or unique index and name',()=>{
 const resolve=fixture(),a=item('item-a',0,'Song','p-a'),b=item('item-b',1,'Song','p-a');
 assert.equal(resolve(active({uuid:'ITEM-B'}),cursor,'list-a',[a,b]),b);
 assert.equal(resolve(active({uuid:'unknown',index:0,name:'Song'}),cursor,'list-a',[a,b]),a);
 assert.equal(resolve(active({uuid:'unknown'}),cursor,'list-a',[a,b]),null);
});
test('renderer target fallback requires unique compatible visible presentation',()=>{
 const resolve=fixture(),a=item('a',0,'Song','p-a'),b=item('b',1,'Other','p-b');
 assert.equal(resolve(active({uuid:'b'}),cursor,'list-a',[a,b]),a);
 assert.equal(resolve(active({}),cursor,'list-b',[a]),null);
 assert.equal(resolve(active({}),cursor,'list-a',[{...a,is_hidden:true}]),null);
});
