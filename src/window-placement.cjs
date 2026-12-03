'use strict';
function placeWindow(saved,displays,primaryId){
 const valid=displays.filter(d=>d.workArea&&[d.workArea.x,d.workArea.y,d.workArea.width,d.workArea.height].every(Number.isFinite)&&d.workArea.width>0&&d.workArea.height>0);
 if(!valid.length)throw Error('No usable display');
 const finite=saved&&['x','y','width','height'].every(k=>Number.isFinite(saved[k]))&&saved.width>0&&saved.height>0;
 const overlap=d=>{if(!finite)return 0;const a=d.workArea;return Math.max(0,Math.min(a.x+a.width,saved.x+saved.width)-Math.max(a.x,saved.x))*Math.max(0,Math.min(a.y+a.height,saved.y+saved.height)-Math.max(a.y,saved.y));};
 const ranked=valid.slice().sort((a,b)=>overlap(b)-overlap(a));
 const display=overlap(ranked[0])>0?ranked[0]:valid.find(d=>d.id===primaryId)||valid[0],a=display.workArea;
 const width=Math.min(a.width,Math.max(Math.min(360,a.width),Math.round(finite?saved.width:800)));
 const height=Math.min(a.height,Math.max(Math.min(260,a.height),Math.round(finite?saved.height:600)));
 const x=Math.round(Math.max(a.x,Math.min(a.x+a.width-width,finite&&overlap(display)>0?saved.x:a.x+(a.width-width)/2)));
 const y=Math.round(Math.max(a.y,Math.min(a.y+a.height-height,finite&&overlap(display)>0?saved.y:a.y+(a.height-height)/2)));
 return {x,y,width,height};
}
module.exports={placeWindow};
