import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const browser = await chromium.launch();
const errors = [];
async function mount(target, touch = false) {
  const page = await browser.newPage({ viewport: touch ? { width: 360, height: 740 } : { width: 1280, height: 800 }, hasTouch: touch, isMobile: touch });
  page.setDefaultTimeout(5000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname.startsWith('/api/posters/')) return route.fulfill({ status: 204 });
    if (/^\/(api\/|src\/(main\.js|world\/(world|tileload|chunks)\.js)|data\/(campus|lots|world\/|terrain))/.test(pathname)) {
      errors.push(pathname);
      return route.abort();
    }
    return route.fulfill({ path: fileURLToPath(new URL('..' + pathname, import.meta.url)) });
  });
  await page.goto('http://capture.test/tools/capture.html?ui=' + target + '&moneykeys');
  await page.waitForFunction(() => window.capture);
  assert.equal(await page.evaluate(() => capture.ok), true);
  await page.evaluate(async () => {
    const { Held } = await import('/src/player/held.js');
    const { bindings: K } = await import('/src/core/bindings.js');
    const { pushEsc, popEsc } = await import('/src/core/escape.js');
    const { opensChat } = await import('/src/core/chatkey.js');
    const { phone, transfers, market, social } = moneyFixture;
    const held = new Held({ player: {}, blocked: () => false, release() {}, lock() {} });
    const modal = () => popEsc(modal);
    Object.assign(window, moneyFixture, { K, calls: [], modal: () => pushEsc(modal) });
    const record = (...args) => {
      calls.push(args);
      return new Promise((done) => { window.finish = done; });
    };
    if (market) {
      market.buy = (r) => record('buy', r.id, r.c);
      market.delist = (id) => record('delist', id);
      market.list = (x, c) => record('list', x, c);
      market.claim = (id) => record('claim', id);
      window.fetch = async () => Response.json({ posters: [] });
    } else if (transfers) {
      Object.assign(transfers, { loaded: true, send: (...a) => record('send', ...a), ask: (...a) => record('request', ...a), answer: record });
      social.ready = true;
      transfers.waiting = [
        { code: 'LUCA4K2', id: 'first', state: 'pending', kind: 'request', c: 1250 },
        { code: 'MAYA3H6', id: 'second', state: 'pending', kind: 'request', c: 1250 },
        { code: 'MAYA3H6', id: 'third', state: 'pending', kind: 'send', c: 2500 },
      ];
      transfers.open = [...transfers.waiting, { id: 'mine', code: 'MAYA3H6', state: 'pending', kind: 'send', mine: true, c: 1250, until: Date.now() + 500000 }];
    }
    phone.ctx.shortcutBusy = () => !!window.chat;
    K.context(() => ({ table: window.atTable }));
    held.register({ id: 'phone', key: 'phone', free: true, root: phone.root, onKey: (e) => phone.onKey(e, held.esc), onEsc: () => phone.back() });
    held.open('phone');
    phone.root.classList.add('held-in');
    window.sync = () => phone.syncShortcuts(held.esc);
    window.sync();
    addEventListener('keydown', (e) => {
      if (opensChat(e, true) || e.target.matches?.('input, textarea, select')) return;
      if (held.keydown(e)) e.preventDefault();
    }, true);
  });
  return page;
}

const wait = (p) => p.waitForTimeout(420);
const key = async (p, ...keys) => {
  await p.evaluate(() => sync());
  for (const k of keys) {
    await p.keyboard.press(k);
    await p.evaluate(() => sync());
  }
};
const check = async (p, ...calls) => assert.deepEqual(await p.evaluate(() => window.calls.splice(0)), calls);
const armed = async (p, text) => {
  const b = p.locator('.ph-view button.armed');
  assert.equal(await b.textContent(), 'Click to confirm');
  assert.equal(await b.getAttribute('data-keycap'), '9');
  assert.ok(await b.evaluate((el) => getComputedStyle(el, '::before').display !== 'none' && el.scrollWidth <= el.clientWidth));
  assert.match(await p.locator('.ui-arm-context').textContent(), text);
};

try {
  const p = await mount('market&arg=mixed');
  await key(p, '9', '4');
  await check(p);
  await p.evaluate(() => { K.set('weapon3', 0, 'Digit7'); });
  assert.equal(await p.locator('[data-mode="mine"]').getAttribute('data-keycap'), '7');
  await key(p, '3');
  assert.equal(await p.locator('[data-mode].on').getAttribute('data-mode'), 'buy');
  await key(p, '7', '1', ']', '[');
  assert.equal(await p.locator('[data-filter].on').getAttribute('data-filter'), 'all');
  for (const state of ['chat', 'atTable']) {
    await p.evaluate((s) => { window[s] = true; sync(); }, state);
    await key(p, 'PageDown', '7');
    assert.equal(await p.locator('.money-selected').count(), 0);
    assert.equal(await p.locator('[data-mode].on').getAttribute('data-mode'), 'buy');
    await p.evaluate((s) => { window[s] = false; sync(); }, state);
  }
  await p.evaluate(() => { modal(); sync(); });
  await key(p, 'PageDown', 'Escape');
  await p.evaluate(() => { phone.openTray(true); sync(); });
  await key(p, 'PageDown');
  assert.equal(await p.locator('.money-selected').count(), 0);
  await p.evaluate(() => { phone.openTray(false); sync(); });
  await wait(p);
  await p.evaluate(() => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'PageDown', isComposing: true, bubbles: true }));
    Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => false });
    window.dispatchEvent(new Event('blur'));
    sync();
  });
  await key(p, 'PageDown');
  await p.evaluate(() => { delete document.hasFocus; sync(); });
  assert.equal(await p.locator('.money-selected').count(), 0);
  await key(p, 'PageUp');
  assert.equal(await p.evaluate(() => document.querySelector('.money-selected') === document.querySelector('.ph-decor-list').lastElementChild), true);
  await p.evaluate(() => { phone.body.scrollTop = 0; });
  await key(p, '4', '9');
  assert.equal(await p.locator('.ph-decor-page, button.armed').count(), 0);
  await key(p, 'PageDown', 'PageDown', '4');
  assert.equal(await p.locator('.ph-decor-page [data-buy]').getAttribute('data-buy'), 'l:a2');
  await check(p);
  await key(p, 'Escape', 'PageDown', '9');
  await armed(p, /Kraken.*4,500/);
  await p.evaluate(() => { market.open.reverse(); marketPing(); });
  await wait(p);
  await armed(p, /Kraken.*4,500/);
  await key(p, 'Numpad9', '9');
  await check(p, ['buy', 'a1', 450000]);
  await p.evaluate(() => finish({ error: 'funds' }));
  await key(p, 'PageDown', '9');
  await p.evaluate(() => { market.open[0].c++; marketPing(); });
  assert.equal(await p.locator('button.armed').count(), 0);
  await key(p, '9');
  await check(p);
  await key(p, 'PageDown', '9');
  await p.evaluate(() => { market.open[0].item = { ...market.open[0].item, u: 78 }; marketPing(); });
  assert.equal(await p.locator('button.armed').count(), 0);
  await key(p, ']', 'PageDown', '4', '2', '9');
  assert.equal(await p.locator('[data-paint].on').getAttribute('data-paint'), '1');
  await p.locator('[data-paint="2"]').click();
  assert.equal(await p.locator('button.armed').count(), 0);
  await key(p, 'Escape', '2');
  await p.waitForTimeout(100);
  await key(p, 'PageDown', '4', '9');
  await armed(p, /List .*Tyee/);
  await key(p, 'Escape');
  await p.locator('.ph-mk-price').fill('0');
  await key(p, 'Escape', '9');
  assert.equal(await p.locator('[data-act="list"]').isDisabled(), true);
  await check(p);
  await p.locator('.ph-mk-price').fill('2400');
  await key(p, '9');
  assert.equal(await p.locator('button.armed').count(), 0);
  await p.locator('.ph-mk-price').fill('2400');
  await key(p, 'Escape', '9');
  await armed(p, /List .*2,400/);
  await p.evaluate(() => marketPing());
  await wait(p);
  await key(p, '9');
  await armed(p, /List .*2,400/);
  await check(p);
  await wait(p);
  await p.locator('[data-act="list"]').click();
  await key(p, '9');
  await check(p, ['list', { u: 1 }, 240000]);
  await p.evaluate(() => finish({ error: 'busy' }));
  await p.locator('[data-act="list"]').click();
  await check(p, ['list', { u: 1 }, 240000]);
  await p.close();

  const m = await mount('market&arg=mine');
  await key(m, 'PageDown', '9');
  await armed(m, /Delist/);
  await wait(m);
  await key(m, '9');
  await check(m, ['delist', 'm1']);
  await m.evaluate(() => finish({ error: 'failed' }));
  await key(m, 'PageUp', '5');
  await check(m, ['claim', 'm3']);
  await m.close();

  const prints = await mount('market&arg=printmine');
  await key(prints, 'PageUp', '6');
  assert.equal(await prints.locator('.rp-dialog h2').textContent(), 'Report print');
  await check(prints);
  await prints.close();
  const car = await mount('market&arg=carkeys');
  await car.locator('[data-map]').evaluate((button) => button.addEventListener('click', () => calls.push(['map', button.dataset.map])));
  await key(car, '4');
  await check(car, ['map', 'thunderbird']);
  await car.close();

  const b = await mount('bank');
  await key(b, '5');
  const submit = b.locator('.bk-form button[type="submit"]');
  assert.equal(await submit.textContent(), 'Click to confirm');
  await b.locator('[name="c"]').fill('13');
  await key(b, 'Escape', '9');
  assert.equal(await submit.textContent(), 'Send');
  await b.locator('[name="c"]').fill('12.50');
  await key(b, 'Escape', '5');
  await b.locator('[name="to"]').selectOption('MAYA3H6');
  await key(b, '9');
  assert.equal(await submit.textContent(), 'Send');
  await key(b, '5');
  await b.locator('[name="memo"]').fill('food');
  await key(b, '9');
  assert.equal(await submit.textContent(), 'Send');
  await key(b, 'Escape', '5', '9', '9');
  await check(b, ['send', 'MAYA3H6', 1250, 'food9']);
  await b.evaluate(() => finish('funds'));
  assert.equal(await submit.textContent(), 'Send');
  await key(b, '2', '6', '6');
  await check(b, ['request', 'MAYA3H6', 1250, 'food9']);
  await b.evaluate(() => finish(null));
  await key(b, '9', 'PageDown', '9');
  await armed(b, /Pay Lucas Chan.*12.50/);
  await b.waitForTimeout(3100);
  await key(b, '9');
  await armed(b, /Pay Lucas Chan/);
  await check(b);
  await b.evaluate(() => { transfers.waiting[0].code = 'MAYA3H6'; bank.draw(); });
  await key(b, '9');
  assert.equal(await b.locator('button.armed').count(), 0);
  await b.evaluate(() => { transfers.waiting[0].code = 'LUCA4K2'; bank.draw(); });
  await key(b, 'PageDown', '9');
  await b.evaluate(() => { transfers.waiting.reverse(); bank.draw(); });
  await key(b, '9');
  await check(b);
  await key(b, 'PageDown', 'PageDown');
  await b.keyboard.down('9');
  await wait(b);
  await b.keyboard.down('9');
  await b.keyboard.up('9');
  await armed(b, /Pay Maya.*12.50/);
  await check(b);
  await key(b, '9', '9');
  await check(b, ['pay', 'second']);
  await b.evaluate(() => { transfers.waiting[1].memo = 'changed'; bank.draw(); });
  assert.equal(await b.locator('[data-act="pay"][data-id="second"]').isDisabled(), true);
  await b.evaluate(() => finish('gone'));
  await b.locator('[data-act="pay"][data-id="first"]').click();
  await check(b, ['pay', 'first']);
  await b.evaluate(() => finish('gone'));
  for (const code of ['Enter', 'NumpadEnter']) {
    const pay = b.locator('[data-act="pay"][data-id="second"]');
    await b.keyboard.down(code);
    await pay.focus();
    await b.keyboard.down(code);
    await b.keyboard.up(code);
    await check(b);
    assert.equal(await b.locator('button.armed').count(), 0);
    await key(b, code);
    await armed(b, /Pay Maya/);
    await wait(b);
    await key(b, code);
    await check(b, ['pay', 'second']);
    await b.evaluate(() => finish('gone'));
  }
  await key(b, 'PageDown', '5');
  await check(b, ['accept', 'third']);
  await b.evaluate(() => finish(null));
  await key(b, 'PageDown', '4');
  await check(b, ['decline', 'third']);
  await b.evaluate(() => finish(null));
  await key(b, 'PageUp', '4');
  await check(b, ['cancel', 'mine']);
  await b.evaluate(() => finish(null));
  await key(b, 'PageDown', 'PageDown', '9');
  await armed(b, /Pay Maya/);
  await check(b);
  await key(b, 'Escape');
  await b.locator('[data-act="pay"][data-id="second"]').click();
  await check(b, ['pay', 'second']);
  await b.evaluate(() => { finish(null); transfers.verified = false; });
  await key(b, '1');
  await b.locator('[data-act="email"]').evaluate((button) => button.addEventListener('click', () => calls.push(['email'])));
  await key(b, '4');
  await check(b, ['email']);
  await b.close();
  for (const target of ['bank', 'market&arg=mine']) {
    const t = await mount(target, true);
    if (target === 'bank') {
      await t.locator('[name="memo"]').focus();
      await key(t, '9', 'Enter');
      assert.equal(await t.locator('.bk-form button[type="submit"]').textContent(), 'Click to confirm');
      await check(t);
      await t.locator('.ph-up').tap();
      await t.locator('[data-act="pay"]').first().tap();
      await check(t, ['pay', 'first']);
    } else {
      await key(t, 'PageDown', '9');
      assert.equal(await t.locator('.money-selected, .armed').count(), 0);
      await t.locator('[data-delist="m1"]').focus();
      await key(t, 'NumpadEnter');
      assert.equal(await t.locator('[data-delist="m1"]').textContent(), 'Click to confirm');
      await check(t);
    }
    assert.equal(await t.locator('.ph-view [data-keycap], .money-steps').count(), 0);
    await t.close();
  }
  assert.deepEqual(errors, []);
  console.log('Bank and Marketplace: contextual keys, native focus, ownership, identity, guarded actions and touch passed');
} finally {
  await browser.close();
}
