// Money safety in the phone's Marketplace and Bank with no assigned keys, by click, tap and the focused button's own
// Enter: through the isolated captures (tools/capture.html?ui=market&arg=mixed|price|mine, a stand-in market at
// window.__market, and ui=phonehome&arg=resident.input.bank, the phone held as main.js holds it with the bank's
// transfers at window.__transfers). A listing whose price or item changes, or that goes, between arm and confirm
// disarms and buys nothing, and a refused buy leaves nothing armed; a reorder keeps the arm on its listing. List is
// off for a price of 0, a non-number or one outside the band; an edit disarms it; a market poll keeps the typed price
// and never lists; a composing IME updates nothing until it commits; List, Buy, Delist and Claim send the exact item and
// amount once, and a refused List can list again. Bank Send arms and sends once with the exact recipient, amount and
// memo, any edit disarms it, Enter in a field only arms it, a held or carried Enter never sends, and a refusal resets
// it; Request sends at once. Pay, Accept, Decline and Cancel answer the right transfer once; a pending Pay stays off
// when its row changes; a refused Pay comes back; a key-armed Pay disarms when its sender or order changes and on its
// timeout. No request reaches the network.
// node tools/phonemoney-test.mjs
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const browser = await chromium.launch();
const failures = [];

async function mount(ui, touch = false) {
  const page = await browser.newPage(touch ? { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2.625 } : { viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(5000);
  page.on('pageerror', (err) => failures.push(err.message));
  await page.route('**/*', (route) => {
    const req = route.request(), { origin, pathname } = new URL(req.url());
    if (origin === 'http://capture.test' && pathname === '/api/home/prints' && req.method() === 'GET') return route.fulfill({ json: { posters: [] } });
    if (origin !== 'http://capture.test' || /^\/(api\/|data\/(?!thumbs\/))|\/(main|world|chunks|tileload)\.js$/.test(pathname)) {
      failures.push(req.method() + ' ' + pathname);
      return route.abort();
    }
    return route.fulfill({ path: root + pathname.slice(1) });
  });
  await page.goto('http://capture.test/tools/capture.html?ui=' + ui);
  await page.waitForFunction(() => window.capture);
  await page.evaluate(() => { if (!window.capture.ok) throw Error(window.capture.error); });
  await page.evaluate(() => {
    window.calls = [];
    window.record = (...a) => { window.calls.push(a); return new Promise((done) => { window.finish = done; }); };
  });
  return page;
}

const settle = (p, ms = 420) => p.waitForTimeout(ms);
const calls = (p) => p.evaluate(() => window.calls.splice(0));
const armedCount = (p) => p.locator('button.armed').count();
const context = (p) => p.locator('.ui-arm-context').evaluate((c) => (c.hidden ? '' : c.textContent));
const label = (p, sel) => p.locator(sel).evaluate((b) => b.textContent);
async function armedAt(p, sel, ask, name) {
  assert.equal(await p.locator(sel).evaluate((b) => b.classList.contains('armed') && b.textContent), 'Click to confirm', name + ': armed');
  assert.match(await context(p), ask, name + ': the ask names it');
}
const ping = (p) => p.evaluate(() => window.marketPing());

try {
  // Buy: drift between arm and confirm.
  const m = await mount('market&arg=mixed');
  await m.evaluate(() => {
    window.__market.buy = (r) => window.record('buy', r.id, r.c);
    window.__market.delist = (id) => window.record('delist', id);
  });
  const STUR = '[data-buy="l:a2"]', KRAKEN = '[data-buy="l:a1"]';
  await m.click(STUR);
  await armedAt(m, STUR, /sturgeon.*\$145\.00/i, 'Buy');
  await settle(m);
  await m.click(STUR);
  assert.deepEqual(await calls(m), [['buy', 'a2', 14500]], 'Buy sends the listing and its price once');
  await m.evaluate(() => window.finish({ error: 'funds' }));
  await settle(m, 100);
  assert.equal(await label(m, STUR), '$145.00', 'a refused buy shows its price again');
  assert.equal(await armedCount(m), 0, 'a refused buy leaves nothing armed');

  await m.click(STUR);
  await armedAt(m, STUR, /\$145\.00/, 'Buy again');
  await m.evaluate(() => { window.__market.open[1].c = 14600; window.marketPing(); });
  await settle(m, 100);
  assert.equal(await armedCount(m), 0, 'a price change between arm and confirm disarms');
  assert.equal(await label(m, STUR), '$146.00', 'and shows the new price');
  await m.click(STUR);
  assert.deepEqual(await calls(m), [], 'the next press after a price change only arms');
  await armedAt(m, STUR, /\$146\.00/, 'Buy at the new price');
  await settle(m);
  await m.click(STUR);
  assert.deepEqual(await calls(m), [['buy', 'a2', 14600]], 'the confirm sends the price it showed');
  await m.evaluate(() => window.finish({ error: 'funds' }));
  await settle(m, 100);

  await m.locator(STUR).focus();
  await m.keyboard.press('Enter');
  await armedAt(m, STUR, /sturgeon/i, 'Buy by Enter');
  await m.evaluate(() => { const r = window.__market.open[1]; r.item = { ...r.item, kg: 185 }; window.marketPing(); });
  await settle(m, 100);
  assert.equal(await armedCount(m), 0, 'an item change between arm and confirm disarms');
  await settle(m);
  await m.keyboard.press('Enter');
  assert.deepEqual(await calls(m), [], 'an Enter after the item changed buys nothing');

  await m.click(STUR);
  await m.evaluate(() => { window.__market.open.splice(1, 1); window.marketPing(); });
  await settle(m, 100);
  assert.equal(await armedCount(m) + await m.locator(STUR).count(), 0, 'a listing that goes disarms with it');
  await settle(m);
  await m.mouse.click(5, 5);
  assert.deepEqual(await calls(m), [], 'a gone listing buys nothing');

  await m.click(KRAKEN);
  await m.evaluate(() => { window.__market.open.reverse(); window.marketPing(); });
  await settle(m);
  await armedAt(m, KRAKEN, /Kraken.*\$4,500\.00/, 'a reorder keeps the arm on its listing');
  await m.click(KRAKEN);
  assert.deepEqual(await calls(m), [['buy', 'a1', 450000]], 'and the confirm buys that listing');
  await m.evaluate(() => window.finish(null));
  await m.close();

  // List: the price field, edits, polls and the exact listing.
  const l = await mount('market&arg=price');
  await l.evaluate(() => { window.__market.list = (what, c) => window.record('list', what, c); });
  const LIST = '[data-act="list"]', PRICE = '.ph-mk-price';
  const listOff = () => l.locator(LIST).isDisabled();
  assert.equal(await l.locator(PRICE).inputValue(), '2400');
  assert.equal(await label(l, LIST), 'List · $2,400.00');
  for (const v of ['0', '', 'abc', '-5']) {
    await l.locator(PRICE).fill(v);
    assert.equal(await listOff(), true, 'List is off at "' + v + '"');
    assert.equal(await label(l, LIST), 'List · —', 'and shows no price at "' + v + '"');
  }
  for (const v of ['0.01', '9999999']) {
    await l.locator(PRICE).fill(v);
    assert.equal(await listOff(), true, 'List is off outside the band at ' + v);
    assert.equal(await l.locator('.ui-field.bad').count(), 1, 'and the field says so at ' + v);
  }
  await l.locator(LIST).click({ force: true });
  await settle(l, 100);
  assert.deepEqual(await calls(l), [], 'a press on an off List sends nothing');

  await l.locator(PRICE).fill('2400');
  await l.locator(LIST).focus();
  await l.keyboard.press('Enter');
  await armedAt(l, LIST, /List .*\$2,400\.00/, 'List by Enter');
  await l.locator(PRICE).fill('2500');
  assert.equal(await armedCount(l), 0, 'editing the price disarms List');
  await l.locator(LIST).focus();
  await settle(l);
  await l.keyboard.press('Enter');
  assert.deepEqual(await calls(l), [], 'the first Enter after an edit only arms');
  await armedAt(l, LIST, /List .*\$2,500\.00/, 'List re-armed at the new price');

  await ping(l);
  await settle(l);
  assert.equal(await l.locator(PRICE).inputValue(), '2500', 'a poll keeps the typed price');
  assert.deepEqual(await calls(l), [], 'a poll lists nothing');
  assert.equal(await armedCount(l), 0, 'a poll drops a key-armed List');
  await l.locator(LIST).focus();
  await l.keyboard.press('Enter');
  assert.deepEqual(await calls(l), [], 'after a poll the first Enter only arms');
  await settle(l);
  await armedAt(l, LIST, /List .*\$2,500\.00/, 'List armed at the typed price after a poll');
  await l.keyboard.press('Enter');
  assert.deepEqual(await calls(l), [['list', { u: 1 }, 250000]], 'a fresh Enter lists the item at the typed price once');
  assert.equal(await listOff(), true, 'List is off while the answer is pending');
  await l.evaluate(() => window.finish({ error: 'busy' }));
  await settle(l, 100);
  assert.equal(await listOff(), false, 'a refused List comes back');
  assert.equal(await l.locator(PRICE).inputValue(), '2500', 'with the typed price');
  assert.equal(await l.evaluate(() => window.toasts.at(-1)), 'The market is busy. Try again');
  await l.click(LIST);
  assert.deepEqual(await calls(l), [['list', { u: 1 }, 250000]], 'a click lists again at once');
  await l.locator(LIST).click({ force: true });
  assert.deepEqual(await calls(l), [], 'a press while pending lists nothing');
  await l.evaluate(() => window.finish(null));
  await settle(l, 100);
  assert.equal(await l.locator('[data-mode].on').getAttribute('data-mode'), 'mine', 'a listed item goes to Mine');
  await l.close();

  // List: a composing IME commits once.
  const ime = await mount('market&arg=price');
  await ime.evaluate(() => { window.__market.list = (what, c) => window.record('list', what, c); });
  await ime.locator(PRICE).fill('');
  const field = await ime.locator(PRICE).elementHandle();
  const cdp = await ime.context().newCDPSession(ime);
  await cdp.send('Input.imeSetComposition', { text: '24', selectionStart: 2, selectionEnd: 2 });
  assert.equal(await field.evaluate((f) => f.isConnected && f === document.activeElement && f.value), '24', 'composing stays in the same field');
  assert.equal(await label(ime, '[data-act="list"]'), 'List · —', 'a composition updates nothing');
  await cdp.send('Input.insertText', { text: '2400' });
  await settle(ime, 100);
  assert.equal(await label(ime, '[data-act="list"]'), 'List · $2,400.00', 'the commit sets the price');
  assert.equal(await ime.evaluate(() => document.activeElement?.matches('.ph-mk-price') && document.activeElement.value), '2400', 'and keeps the field focused');
  assert.deepEqual(await calls(ime), [], 'typing lists nothing');
  await ime.close();

  // Mine: Delist and Claim send the right listing.
  const mine = await mount('market&arg=mine');
  await mine.evaluate(() => {
    window.__market.delist = (id) => window.record('delist', id);
    window.__market.claim = (id) => window.record('claim', id);
  });
  await mine.click('[data-delist="m2"]');
  await settle(mine);
  await mine.click('[data-delist="m2"]');
  assert.deepEqual(await calls(mine), [['delist', 'm2']], 'Delist sends its own listing');
  await mine.evaluate(() => window.finish(null));
  await settle(mine, 100);
  await mine.click('[data-claim="m3"]');
  assert.deepEqual(await calls(mine), [['claim', 'm3']], 'Claim sends its listing at once');
  await mine.evaluate(() => window.finish({ error: 'full' }));
  await settle(mine, 100);
  assert.equal(await mine.evaluate(() => window.toasts.at(-1)), 'No room for it');
  await mine.close();

  // Touch: List lists on one tap.
  const tl = await mount('market&arg=price', true);
  await tl.evaluate(() => { window.__market.list = (what, c) => window.record('list', what, c); });
  await tl.tap(LIST);
  assert.deepEqual(await calls(tl), [['list', { u: 1 }, 240000]], 'touch: one tap lists once');
  assert.equal(await armedCount(tl), 0, 'touch: a tap never arms List');
  await tl.close();

  // Bank.
  const seed = (p) => p.evaluate(() => {
    const t = window.__transfers, until = Date.now() + 864e5;
    Object.assign(t, { send: (...a) => window.record('send', ...a), ask: (...a) => window.record('request', ...a), answer: (act, id) => window.record(act, id) });
    t.open = [
      { id: 'first', kind: 'request', mine: false, state: 'pending', c: 1250, code: 'CODE000', until },
      { id: 'second', kind: 'request', mine: false, state: 'pending', c: 1250, code: 'CODE001', until },
      { id: 'third', kind: 'send', mine: false, state: 'pending', c: 2500, code: 'CODE001', until },
      { id: 'mine', kind: 'send', mine: true, state: 'pending', c: 1250, code: 'CODE001', until },
    ];
    window.bankDraw = () => window.__phone.apps.get('bank').draw();
    window.bankDraw();
  });
  const b = await mount('phonehome&arg=resident.input.bank');
  await seed(b);
  const SUBMIT = '[data-app="bank"] .bk-form button[type="submit"]', NOTE = '[data-app="bank"] .bk-form .bk-note';
  const field2 = (n) => b.locator('[data-app="bank"] [name="' + n + '"]');
  const ask = () => b.locator(SUBMIT).getAttribute('aria-description');
  await b.click('[data-app="bank"] [data-act="new"][data-id="send"]');
  await field2('c').fill('12.50');
  await field2('memo').fill('food');
  await b.click(SUBMIT);
  assert.equal(await label(b, SUBMIT), 'Click to confirm', 'Send arms');
  assert.equal(await ask(), 'Send $12.50 to Koerner Ghost', 'and names the amount and recipient');
  assert.deepEqual(await calls(b), [], 'arming sends nothing');
  await field2('c').fill('13');
  assert.equal(await label(b, SUBMIT), 'Send', 'editing the amount disarms Send');
  await field2('c').fill('12.50');
  await b.click(SUBMIT);
  await field2('to').selectOption('CODE001');
  assert.equal(await label(b, SUBMIT), 'Send', 'changing the recipient disarms Send');
  await b.click(SUBMIT);
  assert.equal(await ask(), 'Send $12.50 to maya.k');
  await field2('memo').fill('food9');
  assert.equal(await label(b, SUBMIT), 'Send', 'editing the memo disarms Send');
  assert.equal(await b.locator(NOTE).textContent(), 'Returns in 24 h unless accepted.', 'and clears the ask');
  await field2('memo').press('Enter');
  assert.equal(await label(b, SUBMIT), 'Click to confirm', 'Enter in a field only arms Send');
  assert.deepEqual(await calls(b), [], 'and sends nothing');
  await b.keyboard.press('Enter');
  assert.deepEqual(await calls(b), [], 'a second Enter after the field lets go sends nothing');
  await b.locator(SUBMIT).dblclick();
  assert.deepEqual(await calls(b), [['send', 'CODE001', 1250, 'food9']], 'a double click on armed Send sends once, exactly');
  assert.equal(await b.locator(SUBMIT).isDisabled(), true, 'Send is off while pending');
  await b.evaluate(() => window.finish('funds'));
  await settle(b, 100);
  assert.equal(await label(b, SUBMIT), 'Send', 'a refused send resets the button');
  assert.equal(await b.locator(SUBMIT).isDisabled(), false);
  assert.equal(await b.locator(NOTE).textContent(), 'Not enough money.');
  assert.deepEqual([await field2('to').inputValue(), await field2('c').inputValue(), await field2('memo').inputValue()], ['CODE001', '12.5', 'food9'], 'and keeps the form');

  await b.evaluate(() => document.activeElement?.blur());
  await b.keyboard.down('Enter');
  await b.locator(SUBMIT).focus();
  for (let i = 0; i < 6; i++) { await b.keyboard.down('Enter'); await b.waitForTimeout(30); }
  await b.keyboard.up('Enter');
  assert.equal(await label(b, SUBMIT), 'Send', 'a held Enter carried onto Send never arms it');
  await b.locator(SUBMIT).focus();
  await b.keyboard.down('Enter');
  for (let i = 0; i < 12; i++) { await b.keyboard.down('Enter'); await b.waitForTimeout(30); }
  await b.keyboard.up('Enter');
  assert.equal(await label(b, SUBMIT), 'Click to confirm', 'a held Enter on Send only arms it');
  assert.deepEqual(await calls(b), [], 'a held Enter never sends');
  await b.locator(SUBMIT).focus();
  await b.keyboard.press('Enter');
  assert.deepEqual(await calls(b), [['send', 'CODE001', 1250, 'food9']], 'a fresh Enter on armed Send sends once');
  await b.evaluate(() => window.finish('funds'));
  await settle(b, 100);

  await b.click('[data-app="bank"] [data-kind="request"]');
  assert.equal(await label(b, SUBMIT), 'Request');
  await b.click(SUBMIT);
  assert.deepEqual(await calls(b), [['request', 'CODE001', 1250, 'food9']], 'Request asks at once, exactly');
  await b.evaluate(() => window.finish(null));
  await settle(b, 100);
  assert.equal(await b.locator('[data-app="bank"] .bk-form').count(), 0, 'a sent request closes the form');

  const PAY = (id) => '[data-app="bank"] [data-act="pay"][data-id="' + id + '"]';
  await b.click(PAY('first'));
  assert.deepEqual(await calls(b), [['pay', 'first']], 'a click pays its request once');
  assert.equal(await b.locator(PAY('first')).isDisabled(), true, 'Pay is off while pending');
  await b.locator(PAY('first')).click({ force: true });
  assert.deepEqual(await calls(b), [], 'a press while pending pays nothing');
  await b.evaluate(() => window.finish('gone'));
  await settle(b, 100);
  assert.equal(await b.locator('[data-app="bank"] .bk-note').textContent(), 'Already closed.', 'a refused Pay says why');
  assert.equal(await b.locator(PAY('first')).isDisabled(), false, 'and Pay comes back');

  await b.click(PAY('second'));
  assert.deepEqual(await calls(b), [['pay', 'second']]);
  await b.evaluate(() => { window.__transfers.open[1].memo = 'changed'; window.bankDraw(); });
  assert.equal(await b.locator(PAY('second')).isDisabled(), true, 'a pending Pay stays off when its row changes');
  await b.evaluate(() => window.finish('gone'));
  await b.waitForTimeout(2600);

  await b.locator(PAY('second')).focus();
  await b.keyboard.press('Enter');
  await armedAt(b, PAY('second'), /Pay maya\.k · \$12\.50/, 'Pay by Enter');
  await b.evaluate(() => { window.__transfers.open[1].code = 'CODE002'; window.bankDraw(); });
  await settle(b, 100);
  assert.equal(await armedCount(b), 0, 'a sender change disarms Pay');
  await b.keyboard.press('Enter');
  assert.deepEqual(await calls(b), [], 'and the next Enter pays nobody');
  await b.locator(PAY('second')).focus();
  await settle(b);
  await b.keyboard.press('Enter');
  await armedAt(b, PAY('second'), /Pay Koerner Ghost · \$12\.50/, 'Pay re-arms on the new sender');
  assert.deepEqual(await calls(b), []);
  await b.keyboard.press('Escape');
  await b.evaluate(() => { window.__transfers.open[1].code = 'CODE001'; window.bankDraw(); });

  await b.locator(PAY('second')).focus();
  await b.keyboard.press('Enter');
  await b.evaluate(() => { window.__transfers.open.reverse(); window.bankDraw(); });
  await settle(b);
  assert.equal(await armedCount(b), 0, 'a reorder disarms Pay');
  await b.keyboard.press('Enter');
  assert.deepEqual(await calls(b), [], 'and the next Enter pays nobody');
  await b.evaluate(() => { window.__transfers.open.reverse(); window.bankDraw(); });

  await b.locator(PAY('first')).focus();
  await b.keyboard.press('Enter');
  await armedAt(b, PAY('first'), /Pay Thunderbird_22/, 'Pay armed');
  await b.waitForTimeout(3100);
  assert.equal(await armedCount(b), 0, 'an armed Pay times out');
  await b.keyboard.press('Enter');
  assert.deepEqual(await calls(b), [], 'an Enter after the timeout only re-arms');
  await armedAt(b, PAY('first'), /Pay Thunderbird_22/, 'Pay re-armed');
  await b.keyboard.press('Escape');
  assert.equal(await armedCount(b), 0, 'Esc disarms Pay');
  await b.click(PAY('first'));
  assert.deepEqual(await calls(b), [['pay', 'first']], 'a click after Esc pays at once');
  await b.evaluate(() => window.finish(null));
  await settle(b, 100);

  for (const [act, id] of [['accept', 'third'], ['decline', 'third'], ['cancel', 'mine']]) {
    await b.click('[data-app="bank"] [data-act="' + act + '"][data-id="' + id + '"]');
    assert.deepEqual(await calls(b), [[act, id]], act + ' answers ' + id + ' once');
    await b.evaluate(() => window.finish(null));
    await settle(b, 100);
  }

  await b.evaluate(() => { window.__transfers.verified = false; window.bankDraw(); });
  await b.click('[data-app="bank"] [data-act="new"][data-id="send"]');
  assert.equal(await b.locator(SUBMIT).count(), 0, 'an unverified account cannot send');
  await b.click('[data-app="bank"] [data-act="email"]');
  assert.equal(await b.evaluate(() => window.__phone.app), 'settings', 'and Add email opens Settings');
  assert.deepEqual(await calls(b), []);
  await b.close();

  // Touch: Send arms on one tap and sends on the next; a hardware Enter in the memo only arms.
  const tb = await mount('phonehome&arg=resident.input.bank', true);
  await seed(tb);
  await tb.tap('[data-app="bank"] [data-act="new"][data-id="send"]');
  await tb.locator('[data-app="bank"] [name="c"]').fill('12.50');
  await tb.locator('[data-app="bank"] [name="memo"]').focus();
  await tb.keyboard.press('Enter');
  assert.equal(await label(tb, SUBMIT), 'Click to confirm', 'touch: Enter in the memo only arms Send');
  assert.deepEqual(await calls(tb), []);
  await tb.tap(SUBMIT);
  assert.deepEqual(await calls(tb), [['send', 'CODE002', 1250, '']], 'touch: the second tap sends once, exactly');
  await tb.close();

  assert.deepEqual(failures, [], 'page errors or blocked requests');
  console.log('phonemoney: ok (Market Buy drift, List price rules, poll and IME, exact List/Buy/Delist/Claim; Bank Send/Request/Pay/Accept/Decline/Cancel exact and guarded, desktop and touch)');
} finally {
  await browser.close();
}
