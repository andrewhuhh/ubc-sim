import { Held } from '../src/player/held.js';
import { bindings as K } from '../src/core/bindings.js';
import { Notices } from '../src/ui/notices.js';
import { icon } from '../src/ui/kit/icons.js';
import { courierApp } from '../src/ui/phone/courier.js';

/** The phone held as main.js holds it (player/held.js routing, its notices and the Courier app) for tools/phone-input-test.mjs: ui=phonehome&arg=<persona>.input[.<view>]. */
export async function mountInput(phone, view) {
  const noop = () => {};
  const held = new Held({ player: {}, blocked: () => false, release: noop, lock: noop });
  const log = [], out = () => held.active === 'phone';
  K.context(() => ({}));
  const notices = new Notices({ phone, el: document.createElement('div'), toast: noop, out, open: (id) => phone.openApp(id) });
  Object.assign(phone.ctx, {
    isOut: out, putAway: () => held.close(), shortcutBusy: () => false,
    play: () => log.push('play'), rename: async () => ({ ok: true }), dressRandom: () => log.push('quick'), setPov: (v) => log.push(v), setFun: (v) => log.push(v),
  });
  held.register({
    id: 'phone', root: phone.root, key: 'phone', free: true, onEsc: () => phone.back(), onClose: () => phone.onClose(),
    onKey: (e) => {
      const app = K.is(e, 'map') ? 'map' : K.is(e, 'players') ? 'near' : K.is(e, 'tips') ? 'tips' : null;
      if (!app) return phone.onKey(e);
      if (!e.repeat) phone.app === app ? held.close() : phone.openApp(app);
      return true;
    },
  });
  held.open('phone');
  phone.root.classList.add('held-in');
  phone.addApp({ id: 'shop', name: 'Shop', icon: icon('shopping-bag') });
  phone.addApp({ id: 'market', name: 'Marketplace', icon: icon('store') });
  const courier = { job: { from: 'bluechip', to: 'brock', pay: 480, state: 'picked' }, onChange: noop, refresh: noop, left: () => 63000, data: { board: [] }, cancel: () => log.push('drop'), track: () => log.push('track') };
  const app = courierApp({ courier });
  const entry = phone.apps.get('courier');
  Object.assign(entry, app);
  app.render(entry.el);
  const note = (from) => ({ icon: 'user', open: ['friends'], from, text: 'Friend request', acts: ['Accept', 'Decline'].map((label) => ({ label, run: () => { log.push(from + label); } })) });
  const ask = () => ({ icon: 'sparkles', label: 'Who are you?', ask: true, acts: ['Student', 'Alum', 'Incoming', 'Visiting', 'Skip'].map((label) => ({ label, run: () => { log.push(label); } })) });
  const grant = () => notices.arm(notices.target()?.notice);
  window.shell = { phone, held, K, log, notices, note, ask };
  phone.home();
  if (view === 'tray') {
    for (const n of [note('Robin'), note('Jules'), ask()]) phone.notify(n, false);
    phone.openTray(true);
  } else if (view === 'banner') {
    phone.openApp('friends');
    notices.post(note('Robin'));
  } else if (view === 'start' || view === 'view' || view === 'lock') {
    phone.rise();
    phone.setStatus('', true);
    if (view === 'lock') phone.lockscreen();
    else {
      phone.onboard(true);
      if (view === 'view') phone.renderStep(3);
    }
  } else if (view) phone.openApp(view);
  addEventListener('keydown', (e) => {
    if (!out() || ['lock', 'onboard'].includes(phone.screen) || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    if (!held.keydown(e)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
  const frame = () => {
    grant();
    requestAnimationFrame(frame);
  };
  frame();
}
