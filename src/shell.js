'use strict';
const ids=['show','switch','light'],names={show:'LifeSHOW',switch:'LifeSWITCH',light:'LifeLIGHT'};
const main=document.querySelector('main'),focus=document.querySelector('#focus'),lock=document.querySelector('#lock'),reset=document.querySelector('#reset'),status=document.querySelector('#status'),modules=document.querySelector('#modules');
let state={order:ids.slice(),split:.6,vertical:.5,locked:false},queue=Promise.resolve();
const moduleStatus = Object.create(null);
const moving = new Set();
const detachedBar = document.querySelector('#detached');
let initialized = false, mode='simulator';
const modeStatus=document.querySelector('#operation-mode');
const modeLabel=()=>mode==='monitor'?'Live monitor · Controls locked':'Simulator preview';
function connections(id){void window.workspace.connections(id).catch(()=>{status.textContent='Connections unavailable';});}
document.querySelector('#connections').onclick=()=>connections();
function action(text, label, callback) {
 const button = document.createElement('button');
 button.textContent = text;
 button.setAttribute('aria-label', label);
 button.onclick = callback;
 return button;
}
async function move(id, detached) {
 if (state.locked || moving.has(id)) return;
 moving.add(id);
 render();
 try {
  await queue;
  await (detached ? window.workspace.detach(id) : window.workspace.dock(id));
 } catch { status.textContent = names[id] + ' could not be ' + (detached ? 'detached' : 'redocked'); }
 finally { moving.delete(id); render(); }
}
const panels = Object.fromEntries(ids.map(id => {
 const el = document.createElement('section');
 el.className = id;
 const heading = document.createElement('h2');
 heading.textContent = names[id];
 const toolbar = document.createElement('div');
 toolbar.className = 'panel-toolbar';
 const detach = action('Detach', 'Detach ' + names[id], () => move(id, true));
 const connection = action('Connection', 'Open '+names[id]+' connection settings', () => {
  if(id==='light'&&mode==='simulator')void window.workspace.lightConnection().catch(()=>{status.textContent='Lighting connection unavailable';});
  else connections(id);
 });
 toolbar.append(heading, detach);
 if (connection) toolbar.append(connection);
 const message = document.createElement('p');
 message.className = 'panel-message';
 const retry = action('Retry', 'Retry ' + names[id], () => {
  void window.workspace.retry(id).catch(() => { status.textContent = names[id] + ' could not restart'; });
 });
 el.append(toolbar, message, retry);
 main.append(el);
 return [id, {el, detach, connection, message, retry}];
}));
const detachedControls = Object.fromEntries(ids.map(id => {
 const item = document.createElement('div');
 const go = action(names[id] + ' ↗', 'Focus detached ' + names[id], () => void window.workspace.focus(id));
 const dock = action('Redock', 'Redock ' + names[id], () => move(id, false));
 const retry = action('Retry', 'Retry detached ' + names[id], () => void window.workspace.retry(id).catch(() => {}));
 item.append(go, dock, retry);
 detachedBar.append(item);
 return [id, {item, dock, retry}];
}));
const checks=Object.fromEntries(ids.map(id=>{const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';label.append(input,names[id]);modules.append(label);input.addEventListener('change',()=>{if(state.locked||moduleStatus[id]?.detached)return;if(input.checked)state.order.push(id);else if(state.order.length>1)state.order=state.order.filter(x=>x!==id);render();save()});return [id,input]}));
function save(){const snapshot=JSON.parse(JSON.stringify(state));queue=queue.catch(()=>{}).then(()=>window.workspace.save(snapshot)).then(()=>{status.textContent='Layout saved'}).catch(()=>{status.textContent='Layout could not be saved'})}
function place(el,x,y,w,h){Object.assign(el.style,{left:x+'px',top:y+'px',width:Math.max(0,w)+'px',height:Math.max(0,h)+'px'})}
function divider(axis){const el=document.createElement('button');el.className='divider '+axis;el.setAttribute('aria-label',axis==='vertical'?'Resize primary panel':'Resize secondary panels');main.append(el);const key=axis==='vertical'?'split':'vertical';const clamp=v=>Math.max(.25,Math.min(.75,v));el.addEventListener('pointerdown',e=>{if(state.locked||e.button!==0)return;el.setPointerCapture(e.pointerId)});el.addEventListener('pointermove',e=>{if(!el.hasPointerCapture(e.pointerId)||state.locked)return;const r=main.getBoundingClientRect();state[key]=clamp(axis==='vertical'?(e.clientX-r.left)/r.width:(e.clientY-r.top)/r.height);render()});for(const event of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(event,()=>save());el.addEventListener('keydown',e=>{if(state.locked)return;const delta=axis==='vertical'?{ArrowLeft:-.025,ArrowRight:.025}[e.key]:{ArrowUp:-.025,ArrowDown:.025}[e.key];if(delta){e.preventDefault();state[key]=clamp(state[key]+delta);render();save()}});return el}
const v=divider('vertical'),h=divider('horizontal');
let geometryFrame=0,modalActive=false;
function publishGeometry() {
 if (!initialized || geometryFrame) return;
 geometryFrame = requestAnimationFrame(() => {
  geometryFrame = 0;
  const rects = {};
  if (!modalActive) for (const id of state.order) {
   if (moduleStatus[id]?.detached) continue;
   const {el} = panels[id];
   const rect = el.getBoundingClientRect();
   const toolbar = el.firstElementChild.getBoundingClientRect();
   const top = Math.ceil(toolbar.bottom + 1);
   rects[id] = {x: Math.ceil(rect.left + 2), y: top,
    width: Math.max(0, Math.floor(rect.width - 4)), height: Math.max(0, Math.floor(rect.bottom - top - 2))};
  }
  window.workspace.geometry(rects).catch(() => { status.textContent = 'Module layout unavailable'; });
 });
}
function render() {
 const docked = state.order.filter(id => !moduleStatus[id]?.detached);
 const w = main.clientWidth, H = main.clientHeight;
 const x = Math.floor(w * state.split), y = Math.floor(H * state.vertical), n = docked.length;
 for (const id of ids) {
  const {el, detach, connection, message, retry} = panels[id];
  const {phase, detached} = moduleStatus[id] ?? {};
  el.hidden = !docked.includes(id);
  checks[id].checked = state.order.includes(id) || !!detached;
  checks[id].disabled = !initialized || state.locked || !!detached || (state.order.length === 1 && checks[id].checked);
  detach.disabled = !initialized || state.locked || moving.has(id) || phase !== 'ready';
  if (connection) connection.disabled = phase !== 'ready';
  retry.hidden = phase !== 'failed';
  message.textContent = phase === 'failed' ? names[id] + ' couldn’t load.' : phase === 'ready' ? '' : 'Loading ' + names[id] + '…';
  const controls = detachedControls[id];
  controls.item.hidden = !detached;
  controls.retry.hidden = phase !== 'failed';
  controls.dock.disabled = state.locked || moving.has(id);
 }
 detachedBar.hidden = !ids.some(id => moduleStatus[id]?.detached);
 docked.forEach((id, i) => {
  const {el} = panels[id];
  if (n === 1) place(el, 6, 6, w - 12, H - 12);
  else if (i === 0) place(el, 6, 6, x - 10, H - 12);
  else if (n === 2) place(el, x + 4, 6, w - x - 10, H - 12);
  else if (i === 1) place(el, x + 4, 6, w - x - 10, y - 10);
  else place(el, x + 4, y + 4, w - x - 10, H - y - 10);
 });
 v.hidden = n < 2 || state.locked;
 h.hidden = n < 3 || state.locked;
 place(v, x - 3, 6, 6, H - 12);
 place(h, x + 4, y - 3, w - x - 10, 6);
 for (const option of focus.options) option.disabled = !docked.includes(option.value);
 focus.value = docked[0] ?? '';
 focus.disabled = state.locked || !n;
 reset.disabled = state.locked;
 lock.textContent = state.locked ? 'Unlock layout' : 'Lock layout';
 document.querySelectorAll('#preset,#savePreset').forEach(el => el.disabled = state.locked);
 updatePresetButtons();
 publishGeometry();
}
focus.addEventListener('change', () => {
 state.order = [focus.value, ...state.order.filter(id => id !== focus.value)];
 render(); save();
});
lock.addEventListener('click', () => { state.locked = !state.locked; render(); save(); });
reset.addEventListener('click', () => {
 state = {order: ids.slice(), split: .6, vertical: .5, locked: false};
 render(); save();
});
window.workspace.onModuleStatus((id, value) => { moduleStatus[id] = value; render(); });
Promise.all([window.workspace.load(), window.workspace.moduleStatus(), window.workspace.mode()]).then(([layout, statuses, kind]) => {
 state = layout;mode=kind;modeStatus.textContent=modeLabel();modeStatus.dataset.mode=mode;
 for (const id of ids) moduleStatus[id] ??= statuses[id];
}).catch(() => { status.textContent = 'Could not load layout'; }).finally(() => { initialized = true; render(); });

const preset=document.querySelector('#preset'),dialog=document.querySelector('#presetDialog'),nameInput=document.querySelector('#presetName'),errorEl=document.querySelector('#presetError');let catalog={builtins:{},custom:{}};
function selected(){const [kind,...parts]=preset.value.split(':');const name=parts.join(':');return {kind,name,layout:Object.hasOwn(catalog[kind]||{},name)?catalog[kind][name]:null}}
function updatePresetButtons(){const p=document.querySelector('#preset');document.querySelector('#applyPreset').disabled=state.locked||!p.value;document.querySelector('#deletePreset').disabled=state.locked||!p.value.startsWith('custom:')}
function refresh(data){catalog=data;const old=preset.value;preset.replaceChildren(new Option('Choose preset',''));for(const kind of ['builtins','custom'])for(const name of Object.keys(data[kind]))preset.add(new Option(name,kind+':'+name));preset.value=old;updatePresetButtons()}
dialog.addEventListener('close',()=>{modalActive=false;publishGeometry()});
preset.addEventListener('change',updatePresetButtons);
document.querySelector('#applyPreset').addEventListener('click',()=>{const p=selected();if(state.locked||!p.layout)return;state={...p.layout,order:p.layout.order.slice(),locked:false};render();save()});
document.querySelector('#savePreset').addEventListener('click',()=>{if(state.locked||modalActive)return;nameInput.value='';errorEl.textContent='';modalActive=true;window.workspace.geometry({}).then(()=>dialog.showModal()).catch(()=>{modalActive=false;publishGeometry();status.textContent='Could not suspend modules for settings'})});
document.querySelector('#confirmPreset').addEventListener('click',async e=>{e.preventDefault();if(state.locked)return;const name=nameInput.value.trim();if(!name){errorEl.textContent='Enter a name';return}if(Object.hasOwn(catalog.custom,name)&&!window.confirm('Replace this saved workspace?'))return;try{refresh(await window.workspace.savePreset(name,state));preset.value='custom:'+name;dialog.close();updatePresetButtons()}catch{errorEl.textContent='Unable to save. Use a unique name of up to 40 letters, numbers, spaces or hyphens.'}});
document.querySelector('#deletePreset').addEventListener('click',async()=>{const p=selected();if(state.locked||p.kind!=='custom'||!window.confirm('Delete '+p.name+'?'))return;try{refresh(await window.workspace.deletePreset(p.name))}catch{status.textContent='Could not delete preset'}});
window.workspace.listPresets().then(refresh).catch(()=>{status.textContent='Could not load presets'});new ResizeObserver(render).observe(main);
