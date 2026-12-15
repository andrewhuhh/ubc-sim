import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const main = readFileSync(root + 'src/main.js', 'utf8');
const listener = main.match(/const press = new PressHold\(\);[\s\S]*?\}, true\);/)[0];
const release = main.match(/if \(K.is\(e, 'interact'\)\) press\.up.*;/)[0];
const browser = await chromium.launch();
const errors = [];

async function mount(width, height, touch) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2.625 : 1, reducedMotion: 'reduce' });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://capture.test' || /^\/(api|data\/world)\/|\/(main|world)\.js$/.test(url.pathname)) {
      errors.push(url.pathname);
      return route.abort();
    }
    return route.fulfill({ path: root + url.pathname.slice(1) });
  });
  await page.goto('http://capture.test/tools/capture.html?ui=notes&arg=hud');
  await page.waitForFunction(() => window.capture);
  await page.evaluate(async ({ listener, release }) => {
    if (!window.capture.ok) throw Error(window.capture.error);
    const n = window.__notices, { phone, el } = n.ctx;
    const { bindings: K, mouseKeys } = await import('/src/core/bindings.js');
    const { PressHold } = await import('/src/core/interact.js');
    const { pushEsc, popEsc } = await import('/src/core/escape.js');
    const { dismissable } = await import('/src/ui/ui.js');
    const { TrackOffer } = await import('/src/ui/marks/track.js');
    const api = await import('/src/ui/notices.js');
    dismissable(el, undefined, false);
    mouseKeys();
    const log = [], esc = n.ctx.phoneEsc(), record = (id) => () => { log.push(id); };
    n.ctx.open = (...args) => log.push(args.join(':'));
    const call = () => api.callNote({ call: { dir: 'in', phase: 'ringing' }, accept: record('accept'), decline: record('decline') }, 'Priya is calling');
    const frame = (target = n.target()) => {
      if (n.ctx.out()) phone.syncShortcuts(esc);
      n.arm(target?.notice);
      grant(target);
    };
    const post = (note) => { n.post(note); frame(); };
    addEventListener('keydown', (e) => {
      if (n.ctx.out() && phone.onKey(e, esc)) e.stopImmediatePropagation();
    }, true);
    const grant = new Function('K', 'notices', 'PressHold', 'state', 'focused', 'isTyping', 'target', `${listener}
      addEventListener('keyup', (e) => { ${release} });
      return (t) => { target = t; };`)(
      K, n, PressHold, 'play', () => false, (e) => e.target?.matches?.('input,textarea,select'));
    K.context(() => ({}));
    const track = new TrackOffer({ marks: { track: record('track'), untrack: record('untrack') }, ready: () => !n.ctx.out(), resolve: (t) => t });
    const chip = document.createElement('button');
    chip.addEventListener('click', record('chip'));
    addEventListener('keydown', (e) => {
      if (K.is(e, 'phone') && !e.repeat && !n.ctx.out()) chip.click();
    });
    window.track = track;
    Object.assign(window, { api, K, n, phone, log, call, post, frame, esc, record, pushEsc, popEsc });
    frame();
  }, { listener, release });
  return page;
}

try {
  const page = await mount(1280, 800, false);
  const run = (fn) => page.evaluate(fn);
  const caps = () => run(() => [...n.top.el.querySelectorAll('[data-keycap]')].map((b) => b.dataset.keycap));
  const expect = async (...events) => assert.deepEqual(await run(() => log.splice(0)), events);
  const press = (key) => page.keyboard.press(key);
  await run(() => post(call()));
  assert.deepEqual(await caps(), ['9', 'E', '8']);
  await press('9');
  await expect('call');
  await run(() => post(call()));
  await page.keyboard.down('e');
  await expect('accept', 'call');
  await run(() => post(call()));
  await page.keyboard.down('e');
  await page.keyboard.up('e');
  await expect();
  await press('8');
  await expect('decline');
  for (const key of ['Enter', 'NumpadEnter']) {
    for (const i of [0, 1]) {
      await run(() => post(call()));
      await page.keyboard.down(key);
      await page.locator(`#toast [data-i="${i}"]`).focus();
      await run(() => frame());
      await page.keyboard.down(key);
      await page.keyboard.up(key);
      await expect();
      await press(key);
      await expect(...(i ? ['decline'] : ['accept', 'call']));
    }
  }
  await run(() => { post(call()); frame({ act: record('world') }); });
  assert.deepEqual(await caps(), ['9', '8']);
  await press('e');
  await expect('world');
  await run(() => {
    K.set('track', 0, 'Digit8');
    K.set('phone', 0, 'Digit9');
    track.attach(document.body, { name: 'Campus' });
    frame({ act: record('world') });
  });
  assert.deepEqual(await caps(), ['Num 9', 'Num 8']);
  await press('8');
  await press('9');
  await press('e');
  await expect('track', 'chip', 'world');
  await press('Numpad8');
  await expect('decline');
  await run(() => { K.reset(); post(call()); });
  await run(() => {
    frame({ act: record('tap'), hold: { act: record('hold') } });
    dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', repeat: true }));
    dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE' }));
  });
  await expect();
  await press('e');
  await expect('tap');
  await page.keyboard.down('e');
  await run(() => frame());
  await page.keyboard.up('e');
  await expect();
  await run(() => { frame(); n.post(call()); });
  await press('e');
  await press('8');
  await expect();
  await run(() => { K.set('interact', 0, 'Digit8'); K.set('forward', 1, 'Numpad8'); frame(); });
  assert.deepEqual(await caps(), ['9', '8']);
  await press('e');
  await press('Numpad8');
  await expect();
  await press('8');
  await expect('accept', 'call');
  await run(() => { K.set('interact', 0, null); post(call()); });
  assert.deepEqual(await caps(), ['9', '8']);
  await run(() => { K.set('interact', 0, 'MouseBack'); frame(); });
  assert.deepEqual(await caps(), ['9', 'Mouse 4', '8']);
  await run(() => dispatchEvent(new MouseEvent('mousedown', { button: 3 })));
  await expect('accept', 'call');
  await run(() => { K.reset(); post(call()); pushEsc(esc); frame(); });
  assert.deepEqual(await caps(), []);
  await press('8');
  await press('e');
  await run(() => {
    popEsc(esc);
    frame();
    for (const init of [{ isComposing: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { metaKey: true }, { repeat: true }]) {
      for (const code of ['KeyE', 'Digit8', 'Digit9']) dispatchEvent(new KeyboardEvent('keydown', { code, ...init }));
    }
    n.live.box.children[1].disabled = true;
    frame();
  });
  assert.deepEqual(await caps(), ['9', 'E']);
  await press('8');
  await expect();
  await run(() => {
    post(api.messageNote('C', 'Maya', 'Coming?'));
    for (const tag of ['input', 'select', 'textarea', 'div', 'button']) {
      const f = document.createElement(tag);
      if (tag === 'div') f.contentEditable = 'true';
      document.body.append(f);
      f.focus();
      frame();
      if (n.live.el.querySelector('[data-keycap]')) throw Error(tag + ' focus kept caps');
      for (const code of ['KeyE', 'Digit9']) f.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
      f.remove();
    }
    frame();
  });
  await expect();
  await press('e');
  await expect('messages:C');
  await run(() => {
    post(call());
    phone.ctx.shortcutBusy = () => true;
    frame();
  });
  assert.deepEqual(await caps(), []);
  await press('e');
  await press('8');
  await run(() => {
    phone.ctx.shortcutBusy = () => false;
    K.context(() => ({ table: true }));
    frame();
  });
  assert.deepEqual(await caps(), []);
  await press('8');
  await expect();
  await run(() => {
    K.context(() => ({}));
    const calls = { call: { dir: 'in', phase: 'ringing' }, accept: record('wrong call'), decline: record('decline') };
    post(api.callNote(calls, 'Maya is calling'));
    calls.call = { dir: 'in', phase: 'ringing' };
  });
  await press('e');
  await press('8');
  await expect();
  await run(() => {
    const party = { invites: new Map([['a', {}]]), accept: record('join'), decline: record('decline') };
    post(api.partyNote(party, 'a', 'Maya'));
    party.invites.set('a', {});
  });
  await press('e');
  await press('8');
  await run(() => {
    const inv = { id: 'v', from: ['a', 'Maya'], expires: Date.now() + 30000 };
    post(api.visitNote({ invites: new Map([['v', inv]]), go: record('go') }, inv));
    inv.expires = Date.now() - 1;
    frame();
  });
  assert.deepEqual(await caps(), []);
  await press('e');
  await expect();
  await run(() => {
    const flip = { cur: { dir: 'in', phase: 'ask', until: performance.now() + 10000 } };
    post(api.flipNote(flip, 'Flip for $5?'));
    flip.cur = { ...flip.cur };
  });
  await press('e');
  await press('9');
  await expect();
  await run(() => post(api.flipNote({ cur: { dir: 'in', phase: 'ask', until: performance.now() + 10000 }, answer: record('wager') }, 'Flip for $5?')));
  await press('e');
  await expect('flip');
  for (const [i, id] of ['student', 'alum', 'incoming', 'visiting', 'skip'].entries()) {
    await run(() => post(api.whoNote(['student', 'alum', 'incoming', 'visiting', 'skip'], (id) => log.push(id))));
    assert.deepEqual(await caps(), ['4', '5', '6', '7', '8']);
    await press('e');
    await press(String(i + 4));
    await expect(id);
  }
  await run(() => { n.derbyStart('Derby'); frame(); });
  await press('e');
  await expect();
  await press('4');
  await expect('derby');
  await run(() => {
    const social = {
      name: () => 'Maya', relation: () => 'incoming', canWave: () => true, isFriend: () => true,
      act: async (id) => { log.push(id); }, wave: async (id) => { log.push('wave:' + id); return 'ok'; },
    };
    const party = { invites: new Map([['a', { at: performance.now() }]]), accept: () => { log.push('join'); return true; }, decline: record('decline') };
    const inv = { id: 'v', from: ['a', 'Maya'], expires: Date.now() + 30000 };
    const visits = { hosting: true, go: record('go'), invite: record('invite'), invites: new Map([['v', inv]]) };
    window.variants = [
      api.friendNote(social, { code: 'a' }), api.friendNote(social, { code: 'b' }),
      api.joinNote(social, 'Maya joined', [{ code: 'a' }]), api.waveNote(social, 'b'),
      api.partyNote(party, 'a', 'Maya'), api.partyNote(party, 'a', 'Maya'), api.partyNote({ ...party, id: 'p' }, 'a', 'Maya'),
      api.visitNote(visits, inv), api.visitAskNote(visits, 'a', 'Maya'), api.openNote({ icon: 'wallet', label: 'Transfer', open: ['bank'] }),
    ];
  });
  for (const key of ['e', '8', 'e', 'e', 'e', '8', 'e', 'e', 'e', 'e']) {
    await run(() => post(variants.shift()));
    await press(key);
  }
  await expect('accept', 'decline', 'wave:a', 'wave:b', 'join', 'decline', 'party', 'go', 'invite', 'bank');
  await run(() => {
    post(call());
    n.ctx.out = phone.ctx.isOut = () => true;
    phone.root.hidden = false;
    pushEsc(esc);
    post(call());
  });
  assert.equal(await page.locator('#toast [data-keycap]').count(), 0);
  await page.waitForFunction(() => n.top.box.checkVisibility({ opacityProperty: true }));
  assert.equal(await run(() => phone.ctx.bannerActs({ ...phone.bannerNote }, []) === null), true);
  assert.equal(await run(() => phone.ctx.bannerActs(phone.bannerNote) === null), true);
  await run(() => { phone.ctx.bannerActs(phone.bannerNote, ['Digit8', 'Numpad8']); });
  assert.equal(await page.locator('.ph-banner [data-i="1"][data-keycap]').count(), 0);
  assert.equal(await run(() => phone.ctx.bannerActs(phone.bannerNote, []) === n.top.box), true);
  assert.equal(await page.locator('.ph-banner [data-i="1"]').getAttribute('data-keycap'), '8');
  assert.equal(await run(async () => {
    const { pressShortcut } = await import('/src/ui/kit/shortcut.js');
    const e = { type: 'keydown', code: 'Digit8', target: document.body, preventDefault() {} };
    return pressShortcut(e, phone.ctx.bannerActs(phone.bannerNote, []), esc);
  }), true);
  await expect('decline');
  await run(() => post(call()));
  await run(() => { phone.openTray(true); frame(); });
  assert.equal(await page.locator('.ph-banner .note-acts [data-keycap]').count(), 0);
  await press('e');
  await expect();
  await run(() => { phone.openTray(false); frame(); });
  await press('e');
  await expect('accept', 'call');
  assert.equal(await run(() => phone.ctx.bannerActs(phone.bannerNote, []) === null), true);
  await page.close();

  for (const [width, height] of [[412, 915], [360, 740]]) {
    const touch = await mount(width, height, true);
    await touch.addStyleTag({ content: ':root { --ui-safe-t: 40px; --ui-safe-b: 24px; }' });
    await touch.evaluate(() => post(call()));
    assert.equal(await touch.locator('#toast [data-keycap], #toast .note-open').count(), 0);
    await touch.keyboard.press('8');
    await touch.keyboard.press('e');
    assert.deepEqual(await touch.evaluate(() => log.splice(0)), ['accept', 'call']);
    await touch.evaluate(() => { K.set('interact', 0, 'Digit6'); post(call()); });
    await touch.keyboard.press('e');
    await touch.keyboard.press('Digit6');
    assert.deepEqual(await touch.evaluate(() => log.splice(0)), ['accept', 'call']);
    await touch.evaluate(() => post(call()));
    await touch.tap('#toast [data-i="1"]');
    assert.deepEqual(await touch.evaluate(() => log), ['decline']);
    await touch.close();
  }
  assert.deepEqual(errors, []);
  console.log('notices: isolated identity, priority, Track, focus, remaps, ask, banner, touch taps and hardware keys OK');
} finally {
  await browser.close();
}
