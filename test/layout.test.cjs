const {test}=require('node:test');const assert=require('node:assert/strict');const {normalize,bounds}=require('../src/layout.cjs');
test('invalid layout is sanitized',()=>assert.deepEqual(normalize({order:['bad','show','show'],split:Infinity,vertical:-1}),{order:['show'],split:.6,vertical:.25,locked:false}));
test('panels cover entire workspace',()=>{const b=Object.values(bounds(1001,701,{}));assert.equal(b.reduce((n,r)=>n+r.width*r.height,0),1001*701)});
test('single panel fills workspace',()=>assert.deepEqual(bounds(800,600,{order:['light']}).light,{x:0,y:0,width:800,height:600}));
