const {test}=require('node:test');const assert=require('node:assert/strict');const {placeWindow}=require('../src/window-placement.cjs');
const primary={id:1,workArea:{x:0,y:0,width:1920,height:1040}},left={id:2,workArea:{x:-1280,y:0,width:1280,height:720}};
test('retains a window on a left-hand monitor',()=>assert.deepEqual(placeWindow({x:-1000,y:20,width:800,height:600},[primary,left],1),{x:-1000,y:20,width:800,height:600}));
test('recovers window when monitor disconnected',()=>assert.deepEqual(placeWindow({x:-1000,y:20,width:800,height:600},[primary],1),{x:560,y:220,width:800,height:600}));
test('clamps oversized window to usable work area',()=>assert.deepEqual(placeWindow({x:0,y:0,width:3000,height:2000},[primary],1),primary.workArea));
test('invalid saved geometry uses default',()=>assert.deepEqual(placeWindow({x:NaN},[primary],1),{x:560,y:220,width:800,height:600}));
