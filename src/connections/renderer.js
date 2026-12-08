'use strict';

const api = window.connections;
const notice = document.querySelector('#notice');
const tabs = [...document.querySelectorAll('[data-app]')];
let selected = new URLSearchParams(location.search).get('app');
if (!tabs.some(tab => tab.dataset.app === selected)) selected = 'show';
let data, busy = false, discovered = false;

function maybeDiscover() {
 if (!busy && !discovered && selected==='light' && data?.mode==='monitor' && !data.modules.light?.config) {
  discovered=true;
  void run('light','discover');
 }
}
function select(id) {
 selected = id;
 for (const tab of tabs) {
  const current = tab.dataset.app === id;
  tab.setAttribute('aria-current', current ? 'page' : 'false');
  document.getElementById(tab.dataset.app).hidden = !current || data?.mode !== 'monitor';
 }
}

function render() {
 const live = data.mode === 'monitor';
 document.querySelector('#mode').textContent = live ? 'Live monitor preview · Equipment control locked' : 'Simulator · Sample equipment and training controls';
 document.querySelector('#switch-mode').textContent = live ? 'Switch to simulator…' : 'Switch to live monitor…';
 document.querySelector('nav').hidden = !live;
 document.querySelector('#simulator-help').hidden = live;
 document.querySelector('#switch-mode').disabled = busy;
 select(selected);
 for (const [id, status] of Object.entries(data.modules)) {
  const panel = document.getElementById(id);
  const config = status.config;
  const label = !config ? 'Setup required' : !status.enabled ? 'Disconnected' :
   status.connected ? (id === 'light' && !status.authenticated ? 'Host verified · Sign in on the lighting panel' : 'Connected · Monitor only') : 'Waiting for host';
  panel.querySelector('[data-status]').textContent = [label, config?.address ?? config?.host, status.diagnostic,
   status.boothSimulator ? 'Booth reports simulator mode' : ''].filter(Boolean).join(' · ');
  const form = panel.querySelector('form');
  if (config && !form.dataset.edited) {
   for (const key of ['address', 'host', 'stagePort', 'remotePort']) {
    const field = form.elements.namedItem(key);
    if (field) {
     const endpoint = key === 'address' && id === 'light' && config.host;
     field.value = endpoint ? (new URL(endpoint).port ? endpoint : endpoint+':443') : config[key] ?? '';
    }
   }
  }
  panel.querySelector('[data-action=reconnect]').disabled = busy || !config;
  panel.querySelector('[data-action=disconnect]').disabled = busy || !config || !status.enabled;
 }
}

async function refresh() {
 data = await api.status();
 render();
 maybeDiscover();
}

async function run(id, action, payload) {
 if (busy) return;
 busy = true;
 render();
 notice.textContent = action === 'discover' ? 'Looking for LifeLIGHT hosts…' : 'Checking connection…';
 try {
  const result = await api.run(id, action, payload);
  notice.textContent = result.message ?? '';
  if (result.hosts) {
   document.querySelector('#hosts').replaceChildren(...result.hosts.map(host => {
    const item = document.createElement('li'), button = document.createElement('button');
    button.type = 'button';
    button.textContent = [host.name, host.origin].filter(Boolean).join(' · ');
    button.onclick = () => {
     const form = document.querySelector('#light form');
     form.elements.address.value = new URL(host.origin).port ? host.origin : host.origin + ':443';
     form.dataset.edited = 'true';
     form.elements.address.focus();
    };
    item.append(button);
    return item;
   }));
  }
  if (result.ok && action !== 'discover') delete document.querySelector('#' + id + ' form').dataset.edited;
 } catch { notice.textContent = 'Connection task unavailable. Reopen Connections and try again.'; }
 finally { busy = false; await refresh().catch(() => {}); }
}

for (const tab of tabs) tab.onclick = () => { select(tab.dataset.app); notice.textContent = ''; maybeDiscover(); };
for (const panel of document.querySelectorAll('section')) {
 const form = panel.querySelector('form');
 form.addEventListener('input', () => { form.dataset.edited = 'true'; });
 form.addEventListener('submit', event => {
  event.preventDefault();
  if (busy) return;
  const value = Object.fromEntries(new FormData(form));
  for (const key of ['stagePort', 'remotePort']) {
   if (value[key]) value[key] = Number(value[key]); else delete value[key];
  }
  for (const input of form.querySelectorAll('input[type=password]')) input.value = '';
  void run(panel.id, 'configure', value);
 });
 for (const button of panel.querySelectorAll('[data-action]')) button.onclick = () => void run(panel.id, button.dataset.action);
}
document.querySelector('#switch-mode').onclick = () => {
 if (!busy) void api.switchMode().catch(() => { notice.textContent = 'Unable to change operation mode.'; });
};
void refresh().catch(() => { notice.textContent = 'Connection status unavailable.'; });
setInterval(() => { if (!busy) void refresh().catch(() => {}); }, 1800);
