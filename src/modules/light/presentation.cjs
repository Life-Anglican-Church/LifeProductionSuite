'use strict';

// Presentation only. The request gate is authoritative even if the desk page changes.
async function installPresentation(wc, armed, returnPath) {
 if (typeof wc.insertCSS !== 'function') return;
 const operatorOnly = '#master,#midi-mute,#service-dim,#release-dark,#release-lights,.scene-play,#light-controls-panel';
 const restricted = '#folder-add,#settings-button,#setup-controller,#preview-on,#preview-off,#save-look,.drag-grip';
 await wc.insertCSS(restricted + ' { display:none!important }' +
  (armed ? '' : operatorOnly + ' { pointer-events:none!important; opacity:.45 }'));
 if (typeof wc.executeJavaScriptInIsolatedWorld !== 'function') return;
 await wc.executeJavaScriptInIsolatedWorld(119, [{code:`(() => {
  const panel = document.createElement('aside');
  const caption = document.createElement('span');
  const connection = document.createElement('button');
  caption.setAttribute('role','status');
  connection.type = 'button';
  connection.textContent = 'Connection settings';
  connection.title = 'Disarm and return to connection settings (Ctrl+Shift+L)';
  connection.onclick = () => location.assign(${JSON.stringify(returnPath)});
  Object.assign(panel.style,{position:'fixed',right:'6px',bottom:'6px',zIndex:'1000',background:'#1b2536',
   color:'#fff',padding:'5px 9px',borderRadius:'5px',font:'12px system-ui',display:'flex',gap:'8px',alignItems:'center'});
  panel.append(caption,connection);
  document.body.append(panel);
  const editing = /^(?:live edit(?:ing)?|edit(?: scene)?|duplicate(?: scene)?|delete(?: scene)?|take control|release controller|disconnect controller|unlock admin)$/i;
  const output = /^(?:run scene|play scene|hold|blackout|release custom|release all)$/i;
  function annotate() {
   const login = document.querySelector('#login');
   const signIn = login instanceof HTMLElement && !login.hidden;
   const text = signIn ? 'Sign in to LifeLIGHT' : ${JSON.stringify(armed ? 'Lighting controls armed' : 'Monitor mode')};
   if (caption.textContent !== text) caption.textContent = text;
   if (!${JSON.stringify(armed)}) {
    for (const element of document.querySelectorAll(${JSON.stringify(operatorOnly)})) element.inert = true;
   }
   for (const button of document.querySelectorAll('#scene-menu button, #dialog button')) {
    const label = button.textContent.trim();
    if (editing.test(label) && !button.hidden) button.hidden = true;
    if (!${JSON.stringify(armed)} && output.test(label)) button.inert = true;
   }
  }
  annotate();
  new MutationObserver(annotate).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
 })()`}]);
}
module.exports = {installPresentation};
