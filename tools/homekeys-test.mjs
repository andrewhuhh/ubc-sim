// The home group's contextual keys in isolated Chromium (real modules, inert callbacks, no network writes): the leasing
// sheet (lease.js), the Decor app (ui/phone/decor.js through the phone dispatcher), the decorating dock (ui/decorbar.js),
// the paint strip (ui/paintbar.js) and the recall button and pill (recall.js), on desktop and two touch sizes.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const browser = await chromium.launch();
const errors = [];
const DESKTOP = { viewport: { width: 1280, height: 800 } };
const TOUCH = [{ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, hasTouch: true, isMobile: true }, { viewport: { width: 360, height: 740 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true }];

async function mount(target, opts = DESKTOP) {
  const page = await browser.newPage(opts);
  page.setDefaultTimeout(5000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => {
    const { pathname } = new URL(route.request().url());
    if (/^\/(api\/|src\/(main\.js|world\/(world|tileload|chunks)\.js)|data\/(campus|lots|world\/|terrain))/.test(pathname)) {
      errors.push(pathname);
      return route.abort();
    }
    return route.fulfill({ path: fileURLToPath(new URL('..' + pathname, import.meta.url)) });
  });
  await page.goto('http://capture.test/tools/capture.html?ui=' + target + '&homekeys');
  await page.waitForFunction(() => window.capture);
  assert.equal(await page.evaluate(() => capture.ok), true, target);
  await page.waitForTimeout(500);
  await page.evaluate(async () => {
    const { bindings: K } = await import('/src/core/bindings.js');
    const { pushEsc, popEsc } = await import('/src/core/escape.js');
    const modal = () => popEsc(modal);
    Object.assign(window, { K, calls: [], sync: () => {}, modal: () => pushEsc(modal), unmodal: () => popEsc(modal), popEsc, pushEsc });
    /** Records an action button's press and stops it there, so nothing reaches the economy. */
    window.record = (root, sel, read) => root.addEventListener('click', (e) => {
      const b = e.target.closest(sel);
      if (!b || b.disabled) return;
      calls.push(read(b));
      e.stopImmediatePropagation();
      e.preventDefault();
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
  assert.equal(await p.locator('button.armed').count(), 1);
  assert.equal(await p.locator('button.armed').textContent(), 'Click to confirm');
  if (text) assert.match(await p.locator('.ui-arm-context').textContent(), text);
};
const none = async (p) => assert.equal(await p.locator('button.armed').count(), 0);
const cap = (p, sel) => p.locator(sel).evaluate((b) => {
  const st = getComputedStyle(b, '::before');
  return (st.display !== 'none' && !['none', 'normal'].includes(st.content) && st.visibility !== 'hidden' && b.dataset.keycap) || null;
});
const hold = async (p, code, focus) => {
  await p.keyboard.down(code);
  await p.locator(focus).focus();
  await p.keyboard.down(code);
  await p.keyboard.up(code);
};

try {
  // The leasing sheet: picks, hall neighbours, terms, the keyboard arm, pointer, native focus, ownership and remaps.
  let p = await mount('lease&arg=vanier@board');
  await p.evaluate(() => {
    const { sheet } = homeFixture;
    record(sheet.paper, '[data-do]', (b) => [b.dataset.do, +b.dataset.n || 0, b.dataset.unit, b.dataset.b]);
    window.sync = () => sheet.update();
  });
  const term = (n) => '[data-do="lease"][data-n="' + n + '"]';
  assert.equal(await cap(p, term(2)), null, 'no cap before the sheet syncs');
  await key(p);
  assert.equal(await p.evaluate(() => homeFixture.sheet.root.dataset.keys), 'app');
  assert.equal(await cap(p, term(1)), '7');
  assert.equal(await cap(p, term(4)), '9');
  assert.equal(await cap(p, '[data-pick="unit"][data-id="vaniershared"]'), '2');
  await key(p, '2', ']');
  assert.equal(await p.locator('[data-pick="unit"][aria-pressed="true"]').getAttribute('data-id'), 'vaniershared');
  assert.equal(await p.locator('[data-pick="b"][aria-pressed="true"]').getAttribute('data-id'), 'hamber');
  assert.equal(await cap(p, '[data-pick="b"][data-id="okanagan"]'), '[');
  assert.equal(await cap(p, '[data-pick="b"][data-id="robson"]'), null);
  await p.screenshot({ path: process.env.SHOTS ? process.env.SHOTS + '/lease.png' : undefined });
  await key(p, '[', '8');
  await armed(p, /Rent Place Vanier shared room · 2 weeks · \$/);
  await p.screenshot({ path: process.env.SHOTS ? process.env.SHOTS + '/lease-armed.png' : undefined });
  await check(p);
  await p.keyboard.down('8');
  await wait(p);
  await p.keyboard.down('8');
  await p.keyboard.up('8');
  await check(p);
  await armed(p);
  await key(p, '7');
  await check(p);
  await key(p, '8');
  await check(p, ['lease', 2, 'vaniershared', 'okanagan']);
  await none(p);
  await p.locator(term(1)).click();
  await check(p, ['lease', 1, 'vaniershared', 'okanagan']);
  await none(p);
  await key(p, '9');
  await none(p);
  assert.equal(await p.evaluate(() => homeFixture.sheet.root.dataset.keys), 'focus');
  await p.evaluate(() => document.activeElement.blur());
  await key(p, '9', 'Escape');
  await none(p);
  assert.equal(await p.evaluate(() => homeFixture.sheet.open), true);
  await key(p, '9');
  await armed(p, /4 weeks/);
  await p.evaluate(() => { homeFixture.sheet.pick = { unit: 'vanier', b: null }; homeFixture.sheet.render(); });
  await none(p);
  await key(p, '9');
  await check(p);
  await armed(p, /Rent Place Vanier single room · 4 weeks/);
  await key(p, 'Escape');
  for (const code of ['Enter', 'NumpadEnter']) {
    await p.evaluate(() => document.activeElement?.blur());
    await hold(p, code, term(4));
    await check(p);
    await none(p);
    await key(p, code);
    await armed(p, /4 weeks/);
    await wait(p);
    await key(p, code);
    await check(p, ['lease', 4, 'vanier', 'robson']);
  }
  await p.locator(term(2)).focus();
  await key(p);
  assert.equal(await p.evaluate(() => homeFixture.sheet.root.dataset.keys), 'focus');
  await key(p, '7');
  await none(p);
  await p.evaluate(() => document.activeElement.blur());
  for (const block of ['modal()', 'document.body.insertAdjacentHTML("beforeend", "<div id=chat class=open></div>")']) {
    await p.evaluate(block);
    await key(p);
    assert.equal(await p.evaluate(() => homeFixture.sheet.root.dataset.keys), 'off');
    assert.equal(await cap(p, term(2)), null);
    await key(p, '8', ']');
    await none(p);
    assert.equal(await p.locator('[data-pick="b"][aria-pressed="true"]').getAttribute('data-id'), 'robson');
    await p.evaluate(() => (document.getElementById('chat') ? document.getElementById('chat').remove() : unmodal()));
  }
  await p.evaluate(() => K.set('jump', 0, 'Digit8'));
  await key(p);
  assert.equal(await cap(p, term(2)), 'Num 8');
  await key(p, '8');
  await none(p);
  await key(p, 'Numpad8');
  await armed(p, /2 weeks/);
  await key(p, 'Escape');
  await p.evaluate(() => K.reset());
  assert.equal(await cap(p, term(2)), '8');
  const stale = await p.evaluate(async () => {
    const { home } = await import('/src/economy/home.js');
    const b = document.querySelector('[data-do="lease"][data-n="1"]');
    b.dataset.c = '1';
    const before = JSON.stringify(home());
    homeFixture.sheet.act(b);
    return before === JSON.stringify(home());
  });
  assert.equal(stale, true, 'a stale quote does nothing');
  await p.close();

  p = await mount('lease&arg=wesbrook@board');
  await p.evaluate(() => { record(homeFixture.sheet.paper, '[data-do]', (b) => [b.dataset.do, b.dataset.unit]); window.sync = () => homeFixture.sheet.update(); });
  await key(p, '9');
  await armed(p, /Buy Wesbrook Village condo · \$/);
  await wait(p);
  await key(p, '9');
  await check(p, ['buy', 'wesbrook']);
  await p.evaluate(async () => {
    const { economy } = await import('/src/net/ledger.js');
    Object.assign(economy().home, { unit: 'wesbrook', b: 'wesbrook', own: true });
    homeFixture.sheet.render();
  });
  await key(p, '9');
  await armed(p, /Sell back Wesbrook Village condo · \$/);
  await key(p, 'Escape');
  await p.locator('[data-do="sell"]').click();
  await check(p, ['sell', 'wesbrook']);
  await p.close();

  for (const opts of TOUCH) {
    p = await mount('lease&arg=vanier@board', opts);
    await p.evaluate(() => { record(homeFixture.sheet.paper, '[data-do]', (b) => [b.dataset.do, +b.dataset.n]); window.sync = () => homeFixture.sheet.update(); });
    await key(p, '8');
    assert.equal(await p.locator('#lease-sheet [data-keycap], #lease-sheet [data-shortcut]').count(), 0);
    await p.locator(term(2)).focus();
    await key(p, 'Enter');
    await check(p, ['lease', 2]);
    await p.locator(term(1)).tap();
    await check(p, ['lease', 1]);
    await none(p);
    await p.screenshot({ path: process.env.SHOTS ? process.env.SHOTS + '/lease-' + opts.viewport.width + '.png' : undefined });
    await p.close();
  }

  // The Decor app through the real phone dispatcher.
  const phoneSetup = async (page) => page.evaluate(async () => {
    const { Held } = await import('/src/player/held.js');
    const { opensChat } = await import('/src/core/chatkey.js');
    const { phone } = homeFixture;
    const held = new Held({ player: {}, blocked: () => false, release() {}, lock() {} });
    phone.ctx.shortcutBusy = () => !!window.chat;
    held.register({ id: 'phone', key: 'phone', free: true, root: phone.root, onKey: (e) => phone.onKey(e, held.esc), onEsc: () => phone.back() });
    held.open('phone');
    phone.root.classList.add('held-in');
    window.sync = () => phone.syncShortcuts(held.esc);
    record(phone.root, '[data-act]', (b) => [b.dataset.act, b.dataset.id || b.dataset.i || '']);
    addEventListener('keydown', (e) => {
      if (opensChat(e, true) || e.target.matches?.('input, textarea, select')) return;
      if (held.keydown(e)) e.preventDefault();
    }, true);
    sync();
  }).then(() => page.waitForFunction(() => {
    const top = homeFixture.phone.root.getBoundingClientRect().top, still = top === window.lastTop;
    window.lastTop = top;
    return still;
  }, null, { polling: 100 }));
  p = await mount('decor&arg=away');
  await phoneSetup(p);
  assert.equal(await cap(p, '[data-act="home"]'), 'G');
  await key(p, '9', '4');
  await check(p);
  await key(p, 'PageDown');
  const first = await p.locator('.money-selected').getAttribute('data-open');
  assert.equal(await cap(p, '.money-selected .ph-decor-detail'), '4');
  assert.equal(await cap(p, '.money-selected [data-act="buy"]'), '9');
  assert.equal(await p.locator('.ph-decor-list li:not(.money-selected) [data-act="buy"]').first().evaluate((b) => getComputedStyle(b, '::before').display), 'none');
  await key(p, '9');
  await armed(p, new RegExp('Buy .* · \\$'));
  await p.screenshot({ path: process.env.SHOTS ? process.env.SHOTS + '/decor-armed.png' : undefined });
  await check(p);
  await p.keyboard.down('9');
  await wait(p);
  await p.keyboard.down('9');
  await p.keyboard.up('9');
  await check(p);
  await key(p, 'PageDown');
  await armed(p);
  assert.equal(await p.locator('.money-selected').getAttribute('data-open'), first);
  await key(p, 'Escape');
  await none(p);
  await key(p, 'PageDown', 'PageUp', '9');
  await wait(p);
  await key(p, '9');
  await check(p, ['buy', first]);
  await p.locator('.ph-decor-list li:nth-child(3) [data-act="buy"]').click();
  const third = await p.locator('.ph-decor-list li:nth-child(3)').getAttribute('data-open');
  await check(p, ['buy', third]);
  await none(p);
  await p.evaluate(() => document.activeElement.blur());
  await key(p, ']');
  assert.equal(await p.locator('.ph-decor-tabs .on').getAttribute('data-tab'), 'floor');
  await key(p, 'PageDown', '4');
  const opened = await p.evaluate(() => homeFixture.phone.title.textContent);
  await key(p, '9');
  await armed(p, /Buy .* · \$/);
  await key(p, 'Escape');
  await none(p);
  await key(p, 'Escape');
  assert.equal(await p.locator('.money-selected .ph-decor-name b').textContent(), opened);
  await p.evaluate(() => K.set('track', 0, 'Semicolon'));
  assert.equal(await cap(p, '[data-act="home"]'), ';');
  await key(p, 'Semicolon');
  await check(p, ['home', '']);
  await p.evaluate(() => K.reset());
  for (const code of ['Enter', 'NumpadEnter']) {
    await p.evaluate(() => document.activeElement?.blur());
    await hold(p, code, '.money-selected [data-act="buy"]');
    await check(p);
    await none(p);
  }
  await p.evaluate(() => document.activeElement.blur());
  for (const block of ['modal()', 'window.chat = true']) {
    await p.evaluate(block);
    await key(p, 'PageDown', '9');
    await none(p);
    await check(p);
    await p.evaluate(() => { if (window.chat) window.chat = false; else unmodal(); });
  }
  await p.screenshot({ path: process.env.SHOTS ? process.env.SHOTS + '/decor-away.png' : undefined });
  await p.close();

  p = await mount('decor&arg=home');
  await phoneSetup(p);
  await key(p, '5');
  await check(p, ['arrange', '']);
  await key(p, 'PageDown', '9');
  const row = await p.locator('.money-selected').getAttribute('data-open');
  const act = await p.evaluate(() => document.querySelector('.money-selected [data-act]')?.dataset.act);
  await none(p);
  if (act) await check(p, [act, act === 'place' ? await p.locator('.money-selected [data-act]').getAttribute('data-i') : row]);
  await p.evaluate(() => document.querySelector('[data-open="desklamp"] .ph-decor-name').click());
  assert.equal(await p.locator('.ph-decor-page .money-steps').count(), 0);
  await key(p, '1');
  await check(p, ['lamp', '4']);
  await p.screenshot({ path: process.env.SHOTS ? process.env.SHOTS + '/decor-lamp.png' : undefined });
  // Up to DECOR_MAX lamps of one kind can be out: every one is reachable through the lamp selection, kept by place.
  const lamps = async () => p.evaluate(() => [...document.querySelectorAll('[data-act="lamp"]')].map((b) => [b.dataset.i, getComputedStyle(b, '::before').content !== 'none' && b.dataset.keycap ? b.dataset.keycap : null, b.classList.contains('money-selected')]));
  const reopen = () => p.evaluate(async () => {
    document.querySelector('.ph-up').click();
    document.querySelector('[data-open="desklamp"] .ph-decor-name').click();
  });
  await p.evaluate(async () => {
    const [{ economy }, { DECOR_MAX }] = await Promise.all([import('/src/net/ledger.js'), import('/src/activities/residences/decordata.js')]);
    const list = economy().home.decor;
    for (let n = 0; n < 11; n++) list.push({ id: 'desklamp', s: 0.25 + n * 0.25, t: 1, r: 0 });
    window.lampMax = DECOR_MAX;
  });
  await reopen();
  let shown = await lamps();
  assert.equal(shown.length, 12);
  assert.ok(await p.evaluate(() => lampMax) > 6, 'more than six lamps can be out');
  assert.deepEqual(shown.filter(([, k]) => k).map(([i, k]) => [i, k]), [['4', '1']]);
  for (let n = 0; n < 11; n++) await key(p, 'PageDown');
  shown = await lamps();
  assert.deepEqual(shown.filter(([, k]) => k).map(([i, k, on]) => [i, k, on]), [[shown.at(-1)[0], '1', true]]);
  await key(p, '1');
  await check(p, ['lamp', shown.at(-1)[0]]);
  await p.evaluate(async () => { const { economy } = await import('/src/net/ledger.js'); economy().home.decor.splice(0, 1); });
  await reopen();
  shown = await lamps();
  assert.equal(shown.at(-1)[1], '1', 'a removal ahead keeps the same lamp selected');
  await key(p, '1');
  await check(p, ['lamp', String(+shown.at(-1)[0])]);
  await p.evaluate(async () => { const { economy } = await import('/src/net/ledger.js'); economy().home.decor.pop(); });
  await reopen();
  shown = await lamps();
  assert.equal(shown.length, 11);
  assert.equal(shown[0][1], '1', 'the selected lamp gone, the first takes Choice 1');
  await key(p, 'PageUp');
  shown = await lamps();
  assert.equal(shown.at(-1)[1], '1', 'PgUp from the first wraps to the last reachable lamp');
  await p.screenshot({ path: process.env.SHOTS ? process.env.SHOTS + '/decor-lamps.png' : undefined });
  await p.close();

  for (const opts of TOUCH) {
    p = await mount('decor&arg=away', opts);
    await phoneSetup(p);
    await key(p, 'PageDown', '9');
    assert.equal(await p.locator('#phone [data-keycap], .money-steps, .money-selected').count(), 0);
    await p.locator('.ph-decor-list li:nth-child(2) [data-act="buy"]').tap();
    assert.equal((await p.evaluate(() => calls.splice(0))).length, 1);
    await none(p);
    await p.screenshot({ path: process.env.SHOTS ? process.env.SHOTS + '/decor-' + opts.viewport.width + '.png' : undefined });
    await p.close();
  }

  // The decorating dock: live caps, remaps, the tray's step keys (the print shelf's button too, never a poster cell) and ownership.
  p = await mount('decorbar&arg=prints');
  await p.evaluate(() => {
    const { bar } = homeFixture;
    const owner = () => popEsc(owner);
    pushEsc(owner);
    bar.acts = { pick: (id) => calls.push(['pick', id]) };
    addEventListener('keydown', (e) => { if (bar.press(e, owner)) e.stopImmediatePropagation(); }, true);
  });
  const kbd = (act) => p.locator('.dc-bar [data-act="' + act + '"] kbd').evaluate((k) => (k.hidden ? null : k.textContent));
  assert.equal(await kbd('done'), 'B');
  assert.equal(await kbd('store'), 'X');
  assert.equal(await kbd('next'), 'F');
  assert.equal(await kbd('turn'), 'R');
  const order = await p.evaluate(() => [...document.querySelectorAll('.dc-piece[data-id]')].map((b) => b.dataset.id));
  assert.deepEqual(order.slice(0, 3), ['bookshelf', 'print:' + 3, 'print']);
  assert.ok(order.slice(3, 6).every((id) => id.startsWith('poster:')));
  const [up, add1, add2] = order.slice(3, 6);
  const printAct = () => p.locator('.dc-print button').evaluate((b) => (b.checkVisibility() ? [b.textContent, b.dataset.kind, b.dataset.keycap] : null)).catch(() => null);
  const redraw = (upIds) => p.evaluate((ids) => {
    const { bar } = homeFixture, [packed, shop, on, shelf] = JSON.parse(bar.key);
    bar.key = '';
    bar.fill(packed, shop, on, ids ? shelf.map(([id, , art]) => [id, ids.includes(id) ? '✓' : '+', art]) : shelf);
  }, upIds || null);
  // Moving onto a poster only selects it and shows its action; nothing hangs, drops or arms.
  await key(p, ']');
  await check(p);
  await none(p);
  assert.deepEqual(await printAct(), ['Take down print', 'drop', 'P']);
  await key(p, '[', '[');
  await check(p, ['pick', 'print'], ['pick', 'print:3']);
  assert.equal(await printAct(), null);
  await p.keyboard.down(']');
  await p.keyboard.down(']');
  await p.keyboard.up(']');
  await check(p, ['pick', 'print']);
  await redraw();
  assert.equal(await p.locator('.dc-key').getAttribute('data-id'), 'print');
  await key(p, ']', ']', ']');
  await check(p);
  assert.deepEqual(await printAct(), ['Hang print', 'hang', 'P']);
  await key(p, ']');
  await check(p, ['pick', order[6]]);
  // The selected print's action: one fresh press arms, a second fresh press on the same print, action and home runs it.
  await key(p, '[', 'p');
  await armed(p, /Hang a print of this poster/);
  await check(p);
  await p.keyboard.down('p');
  await wait(p);
  await p.keyboard.down('p');
  await p.keyboard.up('p');
  await check(p);
  await key(p, ']');
  await armed(p);
  await check(p);
  await key(p, 'Escape');
  await none(p);
  await key(p, 'p');
  await wait(p);
  await key(p, 'p');
  await check(p, ['pick', add2]);
  await key(p, '[', 'p');
  await armed(p, /Hang/);
  await redraw();
  await armed(p, /Hang/);
  await redraw([up, add1]);
  await none(p);
  assert.deepEqual(await printAct(), ['Take down print', 'drop', 'P']);
  await key(p, 'p');
  await armed(p, /Take this print down for good/);
  await p.evaluate(() => { homeFixture.bar.home = 'gage'; });
  await redraw([up, add1]);
  await none(p);
  await key(p, 'p');
  await armed(p, /down for good/);
  await p.evaluate(() => { const { bar } = homeFixture, acts = bar.acts; bar.hide(); bar.show(acts); });
  await none(p);
  assert.equal(await printAct(), null);
  await check(p);
  await redraw([up]);
  // Held Enter moving onto the action button never arms or runs it.
  await key(p, ']', ']', ']');
  await check(p);
  assert.deepEqual(await printAct(), ['Hang print', 'hang', 'P']);
  for (const code of ['Enter', 'NumpadEnter']) {
    await hold(p, code, '.dc-print button');
    await none(p);
    await check(p);
    await p.evaluate(() => document.activeElement.blur());
  }
  // A pointer press on a poster still acts at once, and clears the keyboard selection.
  await p.locator('.dc-piece[data-id="' + up + '"]').click();
  await check(p, ['pick', up]);
  await none(p);
  assert.equal(await p.locator('.dc-key').count(), 0);
  assert.equal(await printAct(), null);
  await p.evaluate(() => document.activeElement.blur());
  await key(p, ']');
  await check(p);
  assert.equal(await p.locator('.dc-key').getAttribute('data-id'), up);
  await p.evaluate(() => { K.set('decorStore', 0, 'KeyQ'); K.set('furnish', 0, null); K.set('furnish', 1, null); });
  assert.equal(await kbd('store'), 'Q');
  assert.equal(await kbd('done'), null);
  await p.evaluate(() => K.set('forward', 0, 'BracketRight'));
  assert.equal(await cap(p, '.dc-step[data-step="1"]'), null);
  await key(p, ']');
  await check(p);
  await p.evaluate(() => { K.reset(); modal(); });
  await key(p, ']');
  await check(p);
  await p.keyboard.press('Escape');
  await key(p, ']', 'p');
  await check(p);
  await armed(p, /Hang a print/);
  await p.screenshot({ path: process.env.SHOTS ? process.env.SHOTS + '/decorbar-print.png' : undefined });
  await key(p, 'Escape', '[', '[');
  await check(p, ['pick', 'print']);
  await p.screenshot({ path: process.env.SHOTS ? process.env.SHOTS + '/decorbar.png' : undefined });
  await p.close();
  p = await mount('decorbar&arg=buy');
  assert.equal(await p.locator('.dc-bar [data-act="place"] kbd').textContent(), 'E');
  await p.close();
  for (const opts of TOUCH) {
    p = await mount('decorbar&arg=buy', opts);
    assert.equal(await p.locator('.dc-dock kbd, .dc-step').count(), 0);
    await p.screenshot({ path: process.env.SHOTS ? process.env.SHOTS + '/decorbar-' + opts.viewport.width + '.png' : undefined });
    await p.close();
  }

  // The paint strip's fixed keys, and the recall button and pill.
  p = await mount('paintbar');
  await p.screenshot({ path: process.env.SHOTS ? process.env.SHOTS + '/paintbar.png' : undefined });
  assert.equal(await cap(p, '[data-act="paint"]'), 'E');
  assert.equal(await cap(p, '[data-act="cancel"]'), 'Esc');
  assert.equal(await p.locator('.pt-keys kbd').count(), 2);
  await p.evaluate(() => { homeFixture.bar.set(0, 0, 'Paint', false); });
  assert.equal(await cap(p, '[data-act="paint"]'), null);
  await p.evaluate(() => { K.set('chat', 0, 'KeyE'); homeFixture.bar.show({}); });
  assert.equal(await p.locator('[data-act="paint"]').getAttribute('data-keycap'), null);
  await p.evaluate(() => { K.set('chat', 1, null); homeFixture.bar.show({}); });
  assert.equal(await p.locator('[data-act="paint"]').getAttribute('data-keycap'), 'Enter');
  await p.evaluate(() => { K.reset(); homeFixture.bar.set(2, 0, 'Paint', true); document.body.insertAdjacentHTML('beforeend', '<div id="chat" class="open"></div>'); });
  assert.equal(await p.locator('.pt-keys').evaluate((k) => getComputedStyle(k).visibility), 'hidden');
  await p.screenshot({ path: process.env.SHOTS ? process.env.SHOTS + '/paintbar-chat.png' : undefined });
  const recall = await p.evaluate(async () => {
    document.getElementById('chat').remove();
    const [{ Recall }, { economy }, { HOME }] = await Promise.all([import('/src/activities/residences/recall.js'), import('/src/net/ledger.js'), import('/src/economy/prices.js')]);
    const s = economy();
    Object.assign(s.home, { unit: 'brock', b: 'tallwood', since: Date.now() - HOME.week, until: Date.now() + HOME.week });
    s.backpack.items.push({ k: 'key', id: 'brock', u: 999 });
    const hud = document.body.appendChild(document.createElement('div')), bar = hud.appendChild(document.createElement('div'));
    const units = { inside: false, prepare() {}, unprep() {} };
    const r = new Recall({ units, player: { pos: { x: 0, z: 0 }, vel: { x: 0, z: 0 } }, rapture: { play() {} }, request: async () => ({ ok: false }), playing: () => true, toast() {}, hud, bar });
    const seen = () => [r.key.hidden ? null : r.key.textContent, r.pillKey.hidden ? null : r.pillKey.textContent];
    const out = [];
    r.draw(); out.push(seen());
    r.start(); r.draw(); out.push(seen());
    r.cancel(); K.set('recall', 0, 'KeyN'); r.draw(); out.push(seen());
    K.context(() => ({ driving: true })); r.draw(); out.push(seen());
    K.context(() => ({})); units.inside = true; r.draw(); out.push(seen());
    units.inside = false; s.home.recall = Date.now(); r.draw(); out.push(seen());
    K.reset();
    return out;
  });
  assert.deepEqual(recall, [['Home', null], ['Home', 'Home'], ['N', null], [null, null], [null, null], [null, null]]);
  await p.close();
  for (const opts of TOUCH) {
    p = await mount('paintbar', opts);
    assert.equal(await p.locator('.pt-bar [data-keycap], .pt-keys').count(), 0);
    await p.close();
  }

  assert.deepEqual(errors, []);
  console.log('Home: leasing sheet, Decor app, decorating dock, paint strip and recall keys passed on desktop and touch');
} finally {
  await browser.close();
}
