// Marketplace buying (ui/phone/market.js on the kit's ui/kit/arm.js): through the isolated capture page
// (tools/capture.html?ui=market&arg=mixed|mine, a stand-in market whose answers the test sets) by click and by tap, in
// Chromium and WebKit, at 1440 and 390 wide. Store furniture, a car and another player's listing each take exactly two
// presses: the first arms the button and shows the price beside it (never an internal key), a redraw between the two
// (a market poll) keeps it armed, and the second buys once. A double press on the armed button buys once; while a slow
// answer is pending the button reads Buying…, is disabled and ignores presses; a refused answer shows its reason in
// plain words and the button goes back to its price. Delist arms the same way. Esc disarms, and with the keyboard
// Enter arms and a second Enter buys, a redraw between them included. A double press on an unarmed button only arms it
// (ARM_GUARD). A buy keeps the filter strip where it was and the list's scroll; back from an item page returns to the
// same place in the list. An item page shows the balance and the shortfall; touch targets are 44 px on touch. Exits
// non-zero on a failure.
// node tools/marketbuy-test.mjs [--browser chromium|webkit]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(fs.readFileSync(file));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const BASE = 'http://127.0.0.1:' + server.address().port + '/tools/capture.html?ui=market&arg=';
const args = process.argv.slice(2);
const only = args.includes('--browser') ? args[args.indexOf('--browser') + 1] : null;

let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + what); };

async function run(type, launcher, touch) {
  const browser = await launcher.launch();
  const ctx = await browser.newContext({ viewport: touch ? { width: 390, height: 844 } : { width: 1440, height: 900 }, hasTouch: touch, isMobile: touch && type === 'chromium' });
  const page = await ctx.newPage();
  const tag = type + (touch ? ' tap: ' : ' click: ');
  page.on('pageerror', (e) => check(false, tag + 'page error ' + e.message));
  const open = async (arg) => {
    await page.goto(BASE + arg);
    await page.waitForFunction(() => window.capture);
    check(!!(await page.evaluate(() => window.capture.ok)), tag + arg + ' mounts');
  };
  const press = (q) => (touch ? page.locator(q).first().tap() : page.locator(q).first().click());
  const label = (q) => page.locator(q).first().evaluate((b) => b.textContent);
  const armed = (q, price) => page.locator(q).first().evaluate((b, price) => {
    const context = document.getElementById(b.getAttribute('aria-describedby'));
    return b.innerText === 'Click to confirm' && b.scrollWidth <= b.clientWidth && context?.offsetWidth > 0 && context.innerText.endsWith(price);
  }, price);
  const state = () => page.evaluate(async () => {
    const { economy } = await import('/src/net/ledger.js');
    const e = economy();
    return { cents: e.wallet.cents, decor: (e.home?.decor || []).length, cars: (e.garage?.cars || []).length, calls: (window.marketCalls || []).length, toasts: [...(window.toasts || [])] };
  });
  const raw = () => page.evaluate(() => /\b(buy|delist):|\b[lcsu]:[a-z0-9]+\b/.test(document.querySelector('#phone').innerText));
  const ping = () => page.evaluate(() => window.marketPing());
  const settle = () => page.waitForTimeout(400);
  const body = () => page.evaluate(() => document.querySelector('#phone .ph-app-body').scrollTop);

  // Store furniture: two presses, armed across a redraw, bought once.
  await open('mixed');
  const ARC = '[data-buy="s:arcade"]';
  const arcPrice = await label(ARC);
  let s0 = await state();
  await press(ARC);
  await settle();
  let s1 = await state();
  check(s1.decor === s0.decor && s1.cents === s0.cents, tag + 'one press on a store piece buys nothing');
  check(arcPrice.startsWith('$') && await armed(ARC, arcPrice), tag + 'it arms and reads "' + (await label(ARC)) + '" beside the price');
  check(!(await raw()), tag + 'no internal key shows as a label');
  await ping();
  await settle();
  check(await armed(ARC, arcPrice), tag + 'a redraw between the presses keeps it armed');
  await press(ARC);
  await settle();
  s1 = await state();
  check(s1.decor === s0.decor + 1 && s1.cents < s0.cents, tag + 'the second press buys it');
  check(s1.toasts.at(-1) === 'Delivered to your decor box', tag + 'and says where it went (' + s1.toasts.at(-1) + ')');
  check((await label(ARC)) === arcPrice, tag + 'the button is back to its price');

  // A double press on an unarmed and then an armed store button: never two buys.
  s0 = await state();
  await press(ARC);
  await settle();
  if (touch) { await page.locator(ARC).first().tap(); await page.locator(ARC).first().tap(); } else await page.locator(ARC).first().dblclick();
  await settle();
  s1 = await state();
  check(s1.decor === s0.decor + 1, tag + 'a double press on an armed button buys once (' + (s1.decor - s0.decor) + ')');

  // A double press on an unarmed button only arms it.
  s0 = await state();
  await page.waitForTimeout(3200);
  if (touch) { await page.locator(ARC).first().tap(); await page.locator(ARC).first().tap(); } else await page.locator(ARC).first().dblclick();
  await settle();
  s1 = await state();
  check(s1.decor === s0.decor && await armed(ARC, arcPrice), tag + 'a double press on an unarmed button arms and buys nothing');
  await page.keyboard.press('Escape');
  await settle();

  // Esc disarms.
  await press(ARC);
  await settle();
  await page.keyboard.press('Escape');
  await settle();
  check((await label(ARC)) === arcPrice && !(await page.locator('.ui-arm-context').count()), tag + 'Esc disarms');

  // Another player's listing: a slow answer shows Buying… and ignores presses.
  const STUR = '[data-open="l:a2"] button';
  await page.evaluate(() => { window.marketCalls = []; window.marketAnswer = () => new Promise((r) => setTimeout(() => r(null), 1200)); });
  await press(STUR);
  await settle();
  check((await state()).calls === 0 && await armed(STUR, '$145.00'), tag + 'a listing arms on one press ("' + (await label(STUR)) + '")');
  await ping();
  await settle();
  await press(STUR);
  await page.waitForTimeout(100);
  check((await label(STUR)) === 'Buying…' && (await page.locator(STUR).first().isDisabled()), tag + 'a slow answer reads Buying… and is disabled');
  await page.locator(STUR).first().evaluate((b) => { b.click(); b.click(); });
  await page.waitForTimeout(1400);
  s1 = await state();
  check(s1.calls === 1, tag + 'presses while pending send nothing (' + s1.calls + ' calls)');
  check(s1.toasts.at(-1) === 'In your backpack', tag + 'the answer lands as a toast (' + s1.toasts.at(-1) + ')');

  // Refused answers: the reason in plain words, and the button back to its price.
  for (const [error, want] of [['funds', 'Not enough on your meal plan'], ['failed', 'Couldn\'t reach the market. Try again'], ['full', 'Your backpack is full. Make room first'], ['gone', 'Someone else got it first']]) {
    await page.evaluate((e) => { window.marketCalls = []; window.marketAnswer = () => new Promise((r) => setTimeout(() => r({ error: e }), 300)); }, error);
    await press(STUR);
    await settle();
    await press(STUR);
    await page.waitForTimeout(500);
    const t = (await state()).toasts.at(-1);
    check(t === want, tag + 'refused ' + error + ': "' + t + '"');
    check((await label(STUR)) === '$145.00', tag + 'refused ' + error + ': the button reads its price again');
  }

  // Keyboard: Enter arms, a second Enter buys, a redraw between them included.
  if (!touch) {
    s0 = await state();
    await page.locator(ARC).first().focus();
    await page.keyboard.down('Enter');
    await settle();
    check(await armed(ARC, arcPrice) && (await state()).decor === s0.decor, tag + 'Enter arms');
    await ping();
    await settle();
    check(await page.evaluate(() => document.activeElement?.dataset?.buy === 's:arcade'), tag + 'a redraw keeps the focus on the armed button');
    await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    check(await armed(ARC, arcPrice) && (await state()).decor === s0.decor, tag + 'native Enter auto-repeat after the guard cannot buy');
    await page.keyboard.press('Enter');
    await settle();
    check((await state()).decor === s0.decor + 1, tag + 'a second Enter buys');
  }

  // A buy keeps the filter strip and the list where they were; back from a page returns to the same place.
  await open('mixed');
  await page.evaluate(() => document.querySelector('.ph-mk-filter').scrollLeft = 9999);
  await settle();
  await press('[data-filter="bed"]');
  await settle();
  const strip = () => page.evaluate(() => { const r = document.querySelector('.ph-mk-filter'), a = r.getBoundingClientRect(), b = r.querySelector('.on').getBoundingClientRect(); return { left: Math.round(r.scrollLeft), seen: b.left >= a.left - 1 && b.right <= a.right + 1, on: r.querySelector('.on').dataset.filter }; });
  const f0 = await strip();
  check(f0.on === 'bed' && f0.seen && f0.left > 0, tag + 'Bedding picked stays in view (' + JSON.stringify(f0) + ')');
  s0 = await state();
  await press('.ph-decor-row .ui-btn.sm');
  await settle();
  await ping();
  await press('.ph-decor-row .ui-btn.sm');
  await settle();
  const f1 = await strip();
  check((await state()).decor === s0.decor + 1 && f1.on === 'bed' && f1.seen && f1.left === f0.left, tag + 'a buy under Bedding keeps the strip where it was (' + JSON.stringify(f1) + ')');
  await press('[data-filter="all"]');
  await settle();
  const visible = () => page.evaluate(() => { const box = document.querySelector('#phone .ph-app-body'), a = box.getBoundingClientRect(); return [...document.querySelectorAll('.ph-decor-row .ui-btn.sm:not([disabled])')].find((x) => { const r = x.getBoundingClientRect(); return r.top > a.top + 80 && r.bottom < a.bottom - 80; })?.dataset.buy; });
  await page.evaluate(() => (document.querySelector('#phone .ph-app-body').scrollTop = 900));
  await settle();
  const t0 = await body(), key = await visible();
  await press('[data-buy="' + key + '"]');
  await settle();
  await press('[data-buy="' + key + '"]');
  await settle();
  check(Math.abs((await body()) - t0) < 2, tag + 'a buy keeps the list where it was (' + t0 + ' → ' + (await body()) + ')');
  await page.locator('[data-buy="' + key + '"]').first().evaluate((b) => b.closest('li').querySelector('.ph-decor-name').click());
  await settle();
  check((await body()) === 0, tag + 'an item page opens at its top');
  check(/^You have \$[\d,]+\.\d\d$/.test(await page.locator('.ph-mk-bal').first().textContent()), tag + 'the page shows the balance ("' + (await page.locator('.ph-mk-bal').first().textContent()) + '")');
  await page.locator('#phone .ph-up').click();
  await settle();
  check(Math.abs((await body()) - t0) < 2, tag + 'back returns to the same place in the list (' + (await body()) + ')');

  // Touch targets.
  if (touch) {
    const h = await page.evaluate(() => ['.ph-decor-row .ui-btn.sm', '.ph-mk-modes button', '.ph-mk-filter button'].map((q) => document.querySelector(q).offsetHeight));
    check(h.every((v) => v >= 44), tag + 'row price, Buy/Sell/Mine and filters are 44 CSS px tall (' + h.join(', ') + ')');
  }

  // A car on its page: one you can't afford says so; one you can arms, survives a redraw and is bought once.
  const car = async (id) => { await open('mixed'); await page.locator('[data-open="c:' + id + '"] .ph-decor-name').first().click(); await settle(); };
  const CAR = '#phone .ph-decor-acts .ph-go';
  await car('coupe');
  await press(CAR);
  await settle();
  await press(CAR);
  await settle();
  check((await state()).toasts.at(-1) === 'Not enough on your meal plan' && (await state()).cars === 0, tag + 'a car you can\'t afford says so');
  check(/^You have \$[\d,]+\.\d\d · \$[\d,]+\.\d\d short$/.test(await page.locator('.ph-mk-bal').first().textContent()), tag + 'and its page shows the shortfall ("' + (await page.locator('.ph-mk-bal').first().textContent()) + '")');
  await car('motorcycle');
  s0 = await state();
  await press(CAR);
  await settle();
  check(await armed(CAR, '$3,000.00') && (await state()).cars === s0.cars, tag + 'a car arms on one press ("' + (await label(CAR)) + '")');
  await page.locator('[data-paint="1"]').evaluate((b) => b.click());
  await settle();
  check(!(await page.locator('button.armed').count()) && (await state()).cars === s0.cars, tag + 'changing paint without a pointer disarms the car');
  await press(CAR);
  await settle();
  await ping();
  await settle();
  await press(CAR);
  await settle();
  check((await state()).cars === s0.cars + 1, tag + 'the second press buys the car');
  check(/^Keys waiting at /.test((await state()).toasts.at(-1)), tag + 'and says where the keys are');

  // Delist on Mine arms the same way and delists once.
  await open('mine');
  await page.evaluate(() => (window.marketCalls = []));
  const DEL = '[data-delist="m1"]';
  await press(DEL);
  await settle();
  check((await label(DEL)) === 'Click to confirm' && (await page.locator('.ui-arm-context').innerText()).startsWith('Delist ') && (await state()).calls === 0, tag + 'Delist arms on one press');
  await press(DEL);
  await settle();
  check((await state()).calls === 1, tag + 'the second press delists');
  check(!(await raw()), tag + 'Mine shows no internal key');

  await ctx.close();
  await browser.close();
}

try {
  for (const [type, launcher] of [['chromium', chromium], ['webkit', webkit]]) {
    if (only && only !== type) continue;
    for (const touch of [false, true]) await run(type, launcher, touch);
  }
} finally {
  server.close();
}
console.log(failed ? failed + ' failed' : 'market buy: two presses, one buy, every answer shown');
process.exit(failed ? 1 : 0);
