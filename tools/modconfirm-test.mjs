// Staff actions on a player need a second step (ui/kit/arm.js, phone/modacts.js): through the isolated capture page
// (tools/capture.html?ui=profile&arg=staffview[.menu|.mod], an admin with every call answered by a stand-in) in the
// profile, the chat-name menu and the Mod app, by click and by tap, in Chromium and WebKit. A single press on Kick or
// a short mute never calls the server and arms the button ("Kick Sam Lee?"); a second press after ARM_GUARD and within
// ARM_MS does, once, and a double press only arms.
// The armed state runs out after ARM_MS, Esc and a press elsewhere disarm it, a mouse leaving it disarms it, only one
// button is armed at a time, and with the keyboard Enter arms and a second Enter fires. Ban and long lengths open the
// confirm with the duration and a reason that reaches the server; Cancel goes back without a call. The profile and Mod
// app show the account id and friend code in the staff section. Exits non-zero on a failure.
// node tools/modconfirm-test.mjs [--browser chromium|webkit]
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
const BASE = 'http://127.0.0.1:' + server.address().port + '/tools/capture.html?ui=profile&arg=staffview';
const args = process.argv.slice(2);
const only = args.includes('--browser') ? args[args.indexOf('--browser') + 1] : null;

let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + what); };
const SCOPE = { profile: '#phone', menu: '.chat-menu', mod: '#phone' };

async function run(type, launcher, touch) {
  const browser = await launcher.launch();
  for (const where of ['profile', 'menu', 'mod']) {
    const ctx = await browser.newContext({ viewport: touch ? { width: 412, height: 915 } : { width: 1280, height: 800 }, hasTouch: touch, isMobile: touch && type === 'chromium' });
    const page = await ctx.newPage();
    const tag = type + (touch ? ' tap' : ' click') + ' ' + where + ': ';
    page.on('pageerror', (e) => check(false, tag + 'page error ' + e.message));
    await page.goto(BASE + (where === 'profile' ? '' : '.' + where));
    await page.waitForFunction(() => window.capture);
    check(!!(await page.evaluate(() => window.capture.ok)), tag + 'mounts');
    const { ARM_MS, ARM_GUARD } = await page.evaluate(async () => { const m = await import('/src/ui/kit/arm.js'); return { ARM_MS: m.ARM_MS, ARM_GUARD: m.ARM_GUARD }; });
    const reopen = async () => { if (where === 'menu') await page.evaluate(() => [...document.querySelectorAll('#chat-log b.who')].at(-1).click()); await page.waitForTimeout(50); };
    const scope = page.locator(SCOPE[where]);
    const press = async (loc) => { await (touch ? loc.tap() : loc.click()); await page.waitForTimeout(ARM_GUARD); };
    const kick = (n = 0) => scope.locator('button[data-act="kick"]').nth(n);
    const calls = (end) => page.evaluate((e) => window.staffCalls.filter((c) => c[0].endsWith(e)), end);
    const armed = () => page.evaluate(() => [...document.querySelectorAll('button.armed')].map((b) =>
      b.innerText === 'Click to confirm' && b.scrollWidth <= b.clientWidth && document.getElementById(b.getAttribute('aria-describedby'))?.innerText));
    const reset = () => page.evaluate(() => (window.staffCalls.length = 0));

    if (where !== 'menu') check(/ID 3f9c2a7e-51b4-4d0e-9a6f-0c8e7b1d2f45/.test(await scope.locator('.ms-ids').first().textContent()) && /Code SAML4K2/.test(await scope.locator('.ms-ids').first().textContent()), tag + 'the staff section shows the account id and friend code');
    await reset();
    if (touch) { await kick().tap(); await kick().tap(); } else await kick().dblclick();
    await page.waitForTimeout(100);
    check((await calls('/admin/kick')).length === 0 && (await armed()).length === 1, tag + 'a double press on Kick only arms it');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(50);
    await press(kick());
    await page.waitForTimeout(100);
    check((await calls('/admin/kick')).length === 0, tag + 'a single press on Kick never kicks');
    check(JSON.stringify(await armed()) === '["Kick Sam Lee?"]', tag + 'it arms and asks "Kick Sam Lee?" (' + (await armed()) + ')');
    await page.waitForTimeout(400);
    check(await kick().evaluate((b) => getComputedStyle(b).backgroundColor === getComputedStyle(document.documentElement).getPropertyValue('--ui-red-fill').trim().replace(/^#(..)(..)(..)$/, (_, r, g, b2) => 'rgb(' + [r, g, b2].map((h) => parseInt(h, 16)).join(', ') + ')')), tag + 'armed in the alert colour');
    await press(kick());
    await page.waitForTimeout(100);
    const kicked = await calls('/admin/kick');
    check(kicked.length === 1 && kicked[0][1].code === 'SAML4K2', tag + 'a second press kicks, once');
    if (where === 'menu') check(await page.evaluate(() => document.querySelector('.chat-menu').hidden), tag + 'the menu closes after the kick');
    if (where === 'menu') {
      await reopen();
      check(await page.evaluate(() => !document.activeElement?.matches('[data-arm]')), tag + 'opening the menu never focuses a button that arms');
    }

    await reset();
    await press(kick());
    await page.waitForTimeout(ARM_MS + 300);
    check((await armed()).length === 0, tag + 'the armed state runs out after ' + ARM_MS + ' ms');
    await press(kick());
    await page.waitForTimeout(100);
    check((await calls('/admin/kick')).length === 0 && (await armed()).length === 1, tag + 'a press after it ran out only arms again');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(50);
    check((await armed()).length === 0 && (await calls('/admin/kick')).length === 0, tag + 'Esc disarms');
    if (where === 'menu') check(await page.evaluate(() => !document.querySelector('.chat-menu').hidden), tag + 'Esc only disarms, the menu stays open');

    await press(kick());
    await press(scope.locator('button[data-act="smute"]').first());
    await page.waitForTimeout(50);
    check((await armed()).length === 0, tag + 'opening another action disarms');
    const short = scope.locator('button[data-act="smute"][data-ms="900000"]').first();
    await press(short);
    check(JSON.stringify(await armed()) === '["Mute Sam Lee 15m?"]', tag + 'a short mute arms with its length');
    await press(short);
    await page.waitForTimeout(100);
    const muted = await calls('/admin/bans');
    check(muted.length === 1 && muted[0][1].action === 'mute' && muted[0][1].ms === 900000, tag + 'a second press mutes 15m');
    await reopen();

    if (where === 'mod') {
      await page.waitForTimeout(200);
      await press(kick(0));
      await press(kick(1));
      await page.waitForTimeout(50);
      check(JSON.stringify(await armed()) === '["Kick Priya?"]', tag + 'only one button is armed at a time (' + (await armed()) + ')');
      await page.keyboard.press('Escape');
    }

    if (!touch) {
      await reset();
      await kick().click();
      await page.mouse.move(2, 2);
      await page.waitForTimeout(50);
      check((await armed()).length === 0, tag + 'moving the mouse away disarms');
      await kick().focus();
      await page.keyboard.press('Enter');
      await page.waitForTimeout(ARM_GUARD);
      check((await armed()).length === 1 && (await calls('/admin/kick')).length === 0, tag + 'Enter arms');
      check(await page.evaluate(() => document.activeElement?.classList.contains('armed')), tag + 'focus stays on the armed button');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(100);
      check((await calls('/admin/kick')).length === 1, tag + 'a second Enter kicks');
      await reopen();
    }

    await reset();
    await press(scope.locator('button[data-act="ban"]').first());
    await page.waitForTimeout(50);
    const sheet = scope.locator('.ui-confirm');
    check((await calls('/admin/bans')).length === 0 && (await sheet.count()) === 1, tag + 'Ban opens the confirm without a call');
    check(/Ban Sam Lee/.test(await sheet.textContent()) && /Permanent/.test(await sheet.textContent()), tag + 'the confirm names the action and its length');
    await press(sheet.locator('button[data-act="modback"]'));
    await page.waitForTimeout(50);
    check((await calls('/admin/bans')).length === 0 && (await scope.locator('.ui-confirm').count()) === 0, tag + 'Cancel goes back without a call');
    await press(scope.locator('button[data-act="ban"]').first());
    await scope.locator('.ui-confirm input[name="reason"]').fill('gold spam');
    await press(scope.locator('.ui-confirm button[data-act="modgo"]'));
    await page.waitForTimeout(100);
    const banned = await calls('/admin/bans');
    check(banned.length === 1 && banned[0][1].action === 'ban' && banned[0][1].reason === 'gold spam' && !('ms' in banned[0][1]), tag + 'Confirm bans with the reason');

    await reopen();
    await reset();
    await press(scope.locator('button[data-act="timeout"]').first());
    await press(scope.locator('button[data-act="timeout"][data-ms="604800000"]').first());
    await page.waitForTimeout(50);
    check((await calls('/admin/bans')).length === 0 && /7 days/.test(await scope.locator('.ui-confirm').textContent()), tag + 'a 7d timeout opens the confirm with its length');
    await press(scope.locator('.ui-confirm button[data-act="modgo"]'));
    await page.waitForTimeout(100);
    const timed = await calls('/admin/bans');
    check(timed.length === 1 && timed[0][1].action === 'timeout' && timed[0][1].ms === 604800000 && !('reason' in timed[0][1]), tag + 'Confirm times out for 7d, no reason sent when empty');
    await ctx.close();
  }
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
console.log(failed ? failed + ' failed' : 'mod confirm: no staff action fires on one press');
process.exit(failed ? 1 : 0);
