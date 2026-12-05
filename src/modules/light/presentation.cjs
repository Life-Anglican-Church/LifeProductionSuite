'use strict';

// Presentation only. The request gate is authoritative even if the desk page is compromised.
async function installPresentation(wc, armed) {
 if (typeof wc.insertCSS !== 'function') return;
 const operatorOnly = '#master,#midi-mute,#service-dim,#release-dark,#release-lights,.scene-play,#light-controls-panel';
 const restricted = '#folder-add,#settings-button,#setup-controller,#preview-on,#preview-off,.drag-grip';
 await wc.insertCSS(restricted + ' { display:none!important }' +
  (armed ? '' : operatorOnly + ' { pointer-events:none!important; opacity:.45 }'));
 if (typeof wc.executeJavaScriptInIsolatedWorld !== 'function') return;
 const caption = armed ? 'Lighting controls armed' : 'Monitor Mode';
 await wc.executeJavaScriptInIsolatedWorld(119, [{code:`(() => {
   const notice = document.createElement('aside');
   notice.textContent = ${JSON.stringify(caption)} + ' · Ctrl+Shift+L returns to connection';
   notice.setAttribute('role','status');
   Object.assign(notice.style,{position:'fixed',right:'6px',bottom:'6px',zIndex:'1000',background:'#1b2536',
     color:'#fff',padding:'5px 9px',borderRadius:'5px',font:'12px system-ui',pointerEvents:'none'});
   document.body.append(notice);
   const deniedLabels = new Set(['Live Edit','Edit','Edit scene','Duplicate','Delete scene','Take control','Release controller']);
   const annotate = () => {
     if (!${JSON.stringify(armed)}) {
       for (const element of document.querySelectorAll(${JSON.stringify(operatorOnly)})) element.inert = true;
     }
     for (const button of document.querySelectorAll('#scene-menu button, #dialog button')) {
       if (deniedLabels.has(button.textContent.trim())) button.hidden = true;
     }
   };
   annotate();
   new MutationObserver(annotate).observe(document.body,{childList:true,subtree:true});
 })()`}]);
}
module.exports = { installPresentation };
