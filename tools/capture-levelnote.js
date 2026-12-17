// The level notice (ui/phone/transcript.js through ui/notices.js Notices.hud) wired as main.js wires it, with no
// world: the intro's lock screen with the phone in hand (held.open('phone') at boot), the HUD and its toast, the
// phone's Held entry (busy stands in for main.js's study and knock cam, which block it and atEase; held-in once out, as Held.update sets it), openPhone, start() and updatePrompt's notices.update
// and arm each frame.
// ui=levelnote&arg=<seen>[.<level>[.play]]: seen is the stored record (`none`, a legacy level, or `<id>:<level>` for
// one account's), level the server's, and play starts play. window.__level drives it for tools/levelnote-test.mjs.
export async function levelnote(arg = '8', frames) {
  const [seen = '8', lv = '9', mode] = String(arg).split('.');
  localStorage.clear();
  const [{ store }, { account }, { TOUCH }, tsd] = await Promise.all([import('../src/core/store.js'), import('../src/net/account.js'), import('../src/core/quality.js'), import('../src/activities/transcript/transcriptdata.js')]);
  const [owner, at] = seen.includes(':') ? seen.split(':') : [null, seen];
  if (seen !== 'none') store.set('transcript', owner ? { id: owner, level: +at, by: { [owner]: +at } } : { level: +at });
  Object.assign(account, { online: true, id: 'ME7Q4KX' });
  if (TOUCH) { document.documentElement.classList.add('touch'); document.body.classList.add('touch'); }
  const [{ Phone }, { Notices }, { transcriptApp }, { Held }, { fillToast }, { autoclose, dismissable }, { bindings: K }] = await Promise.all([import('../src/ui/phone/phone.js'), import('../src/ui/notices.js'),
    import('../src/ui/phone/transcript.js'), import('../src/player/held.js'), import('../src/ui/toast.js'), import('../src/ui/ui.js'), import('../src/core/bindings.js')]);
  const body = { revealed: true, xp: +lv * tsd.LEVEL_XP + 40, level: +lv, done: [], fresh: [], have: {} };
  const real = window.fetch, log = [];
  window.fetch = async (url, o) => {
    if (!new URL(url, location.href).pathname.startsWith('/api/progress')) return real(url, o);
    log.push('fetch');
    return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
  };
  document.body.insertAdjacentHTML('beforeend', '<div id="hud" hidden><div id="toast" class="ui-toast" hidden></div></div><div id="phone"></div>');
  const $ = (id) => document.getElementById(id), noop = () => {};
  dismissable($('toast'), undefined, false);
  let state = 'intro', held = null, started = false, uiOn = true, busy = false;
  const toast = (text, ms = 2600, intent) => {
    const el = $('toast');
    fillToast(el, text, intent);
    el.hidden = false;
    autoclose(el, ms, () => { el.hidden = true; });
  };
  const setState = (next) => {
    state = next;
    if (next !== 'play') held?.close();
    $('hud').hidden = next === 'intro';
    document.body.classList.toggle('intro', next === 'intro');
  };
  const phone = new Phone({ root: $('phone'), place: 'UBC', name: () => 'Sam', look: () => null, play: () => start(true), isOut: () => held?.active === 'phone', escOwner: () => held?.esc, shortcutBusy: () => false, putAway: () => held.close(), buzz: (n) => log.push('buzz:' + n) });
  const notices = new Notices({ phone, el: $('toast'), toast, out: () => held?.active === 'phone', phoneEsc: () => held.esc, open: (app, topic) => (openPhone(app, false, topic), held.active === 'phone'),
    ready: () => state === 'play', hudFree: () => state === 'play' && !document.hidden && uiOn && !busy && !held.active && !notices.live && $('toast').hidden && $('hud').checkVisibility({ visibilityProperty: true }) });
  function openPhone(app, direct = false, topic) {
    log.push('open:' + app + ':' + state);
    if (state !== 'play') return;
    if (app) phone.openApp(app, topic, direct);
    else if (!phone.follow()) phone.home();
    if (held.open('phone')) phone.seen();
  }
  function start() {
    if (state !== 'intro') return;
    started = true;
    held.close();
    setState('play');
  }
  held = new Held({ player: {}, blocked: (obj) => busy || (state !== 'play' && !obj.anyState), release: noop, lock: noop });
  held.register({ id: 'phone', key: 'phone', free: true, anyState: true, root: $('phone'), onKey: (e) => phone.onKey(e, held.esc), onEsc: () => phone.back(), onClose: () => phone.onClose() });
  const transcript = transcriptApp({ phone, hud: (n, shown) => notices.hud(n, shown) });
  phone.addApp(transcript);
  document.body.classList.add('intro');
  held.open('phone');
  $('phone').classList.add('held-in');
  phone.rise();
  phone.setStatus('', true);
  phone.lockscreen();
  K.context(() => ({}));
  let target = null;
  const frame = () => {
    target = state === 'intro' ? null : notices.target();
    if (state !== 'intro') {
      notices.update();
      notices.arm(target?.notice);
    }
    if (held.active === 'phone') {
      $('phone').classList.add('held-in');
      phone.syncShortcuts(held.esc);
    }
    requestAnimationFrame(frame);
  };
  addEventListener('keydown', (e) => {
    if (!held.active || state !== 'play' || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    const used = held.keydown(e);
    if (used) e.preventDefault();
    if (used || !held.free) e.stopImmediatePropagation();
  }, true);
  window.__level = { phone, held, notices, transcript, log, store, account, K, body, state: () => state, target: () => target, start, openPhone, setState, started: () => started, ui: (on) => { uiOn = on; }, busy: (on) => { busy = on; }, toast };
  frame();
  await transcript.load();
  if (mode === 'play') start();
  await frames(6);
}
