// Staff actions on another player, isolated (tools/capture.js ui=profile&arg=staffview...): an admin viewing a player
// with no records. staffview: the profile's staff section; staffview.menu: the chat-name menu over a chat line;
// staffview.mod: the Mod app's report queue. A suffix .armed presses Kick once, .ban presses Ban once (the confirm sheet).
// The stand-in reads carry the account id an admin gets (the id line). Every admin call answers ok from a stand-in fetch;
// window.staffCalls lists them.
import { Phone } from '../src/ui/phone/phone.js';
import { profileApp } from '../src/ui/phone/profile.js';
import { TOUCH } from '../src/core/quality.js';
import { starterLook } from '../src/player/look.js';
import { account } from '../src/net/account.js';

const NAME = 'Sam Lee', CODE = 'SAML4K2', ID = '3f9c2a7e-51b4-4d0e-9a6f-0c8e7b1d2f45';

function stubFetch() {
  const calls = (window.staffCalls = []);
  const queue = { players: [{ id: ID, code: CODE, name: NAME, role: null, reports: 2, reporters: 2, last: Date.now() - 240000, reasons: [['spam', 2]], notes: [], lines: ['buy gold at ...', 'buy gold at ...'] },
    { id: '8b1e4d90-2c6a-4f3b-b7d1-5e9a0c3f6b21', code: 'PRIYA23', name: 'Priya', role: null, reports: 1, reporters: 1, last: Date.now() - 3600000, reasons: [['harassment', 1]], notes: [], lines: ['go away'] }], page: 0, more: false };
  window.fetch = async (url, init) => {
    const path = new URL(url, location.href).pathname;
    calls.push([path, init?.body ? JSON.parse(init.body) : null]);
    const body = path.endsWith('/admin/queue') ? queue : { ok: true };
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
}

function setup() {
  if (TOUCH) for (const el of [document.documentElement, document.body]) el.classList.add('touch');
  stubFetch();
  Object.assign(account, { online: true, role: 'admin', roles: new Map() });
}

const press = (root, sel) => root.querySelector(sel)?.click();
const pick = (root, step) => {
  if (step === 'armed') press(root, '[data-act="kick"]');
  if (step === 'ban') press(root, '[data-act="ban"]');
};

async function profile(step, frames) {
  const root = Object.assign(document.createElement('div'), { id: 'phone', className: 'held-in' });
  document.body.append(root);
  const me = { ...starterLook('Andrew', () => 0.17), name: 'Andrew' }, them = { ...starterLook(NAME, () => 0.42), name: NAME };
  const noop = () => {};
  const phone = new Phone({ root, place: 'UBC', name: () => me.name, look: () => me, pov: () => false, buzz: noop, isOut: () => true });
  phone.setStatus('', true);
  const social = { ready: true, code: 'ANDREW2', listen: noop, friends: new Map(), online: new Map(), relation: () => null, act: async () => null,
    player: async () => ({ id: ID, code: CODE, level: 3, races: [], fish: [] }) };
  const app = profileApp({ social, me: () => me, people: { find: () => null }, safety: { isMuted: () => false, reported: new Set() }, toast: noop, marks: { pinned: () => false } });
  phone.addApp(app);
  app.show({ code: CODE, name: NAME, look: them });
  phone.openApp('profile');
  for (let i = 0; i < 30 && !root.querySelector('.pf-lv'); i++) await frames(2);
  await document.fonts.ready;
  await frames(3);
  pick(root, step);
  await frames(3);
  root.querySelector('.ph-screen, .ph-body')?.scrollTo?.(0, 1e4);
  await frames(2);
  return root;
}

async function menu(step, frames) {
  document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="src/ui/chatmenu.css">');
  document.body.insertAdjacentHTML('beforeend', '<div id="chat"><ol id="chat-log"></ol><input id="chat-input" class="ui-input" autocomplete="off"></div>');
  const [{ Chat }, { chatMenu }] = await Promise.all([import('../src/net/chat.js'), import('../src/ui/chatmenu.js')]);
  const on = {}, noop = () => {};
  const safety = { muted: new Set(), reported: new Set(), onMute: noop, isMuted: () => false, hear: noop, show: (t) => t, mute: noop, report: async () => null };
  const chat = new Chat({ net: { on: (k, fn) => (on[k] = fn) }, players: { say: noop, clearBubbles: noop }, safety, enabled: true, name: () => 'Andrew', onClose: noop, tips: null });
  chat.setScope('local');
  const social = { code: 'ANDREW2', ready: true, relation: () => null, act: async () => null };
  chatMenu({ chat, social, safety, toast: noop, profile: noop, message: noop });
  chat.open();
  on.chat('anyone selling a rod?', 1, { name: 'Priya', code: 'PRIYA23' });
  on.chat('buy gold at the bookstore lol', 2, { name: NAME, code: CODE });
  await frames(2);
  [...document.querySelectorAll('#chat-log b.who')].at(-1).click();
  await frames(2);
  const el = document.querySelector('.chat-menu');
  pick(el, step);
  await frames(3);
  return el;
}

async function mod(step, frames) {
  const [{ modPanelApp }] = await Promise.all([import('../src/ui/phone/modpanel.js')]);
  const root = Object.assign(document.createElement('div'), { id: 'phone' });
  document.body.append(root);
  const phone = new Phone({ root, place: 'UBC', name: () => 'Andrew', look: () => null, isOut: () => true, putAway() {}, buzz() {}, play() {} });
  const app = modPanelApp({ toast() {} });
  phone.addApp(app);
  root.classList.add('held-in');
  phone.showApp('mod', true);
  phone.openApp('mod');
  for (let i = 0; i < 30 && !root.querySelector('.mp-item'); i++) await frames(2);
  pick(root, step);
  await frames(3);
  return root;
}

/** arg: staffview[.menu|.mod][.armed|.ban]. Reports the staff buttons' boxes and their nearest everyday neighbour. */
export async function staffView(arg, frames) {
  setup();
  const parts = arg.split('.'), where = ['menu', 'mod'].includes(parts[1]) ? parts[1] : 'profile', step = parts.at(-1);
  const root = await (where === 'menu' ? menu : where === 'mod' ? mod : profile)(step, frames);
  await frames(4);
  const box = (b) => { const r = b.getBoundingClientRect(); return { act: b.dataset.act, text: b.textContent.trim(), x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; };
  return { buttons: [...root.querySelectorAll('button[data-act]')].filter((b) => b.offsetParent).map(box) };
}
