// Dialog dismissal and its desktop hints, on the real modules through tools/capture.html with inert callbacks: Feedback
// shows an Esc cap and a Ctrl/Cmd+Enter cap on Send only while it can send, the phone's report dialog shows no cap; Esc closes them once,
// even pressed again mid-transition; a held Ctrl+Enter or one inside IME composition sends nothing; a double Send
// submits once; a held Enter or NumpadEnter on Reconnect never reaches the next focused button, while a fresh press
// (after keyup, focus loss or a missed keyup) does; the sign-in Back step takes Esc once and shows its cap before play; Reconnect takes Enter once (a held
// key or composition does nothing more). Touch shows no caps and keeps Esc working. Nothing leaves the page.
// node tools/dialogs-test.mjs [--shots dir]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(fs.readFileSync(file));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const BASE = 'http://127.0.0.1:' + server.address().port + '/tools/capture.html?';
const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
if (shots) fs.mkdirSync(shots, { recursive: true });

let failed = 0;
const check = async (what, fn) => {
  try { await fn(); console.log('ok   ' + what); } catch (e) { failed++; console.log('FAIL ' + what + ': ' + e.message); }
};
const browser = await chromium.launch();
const open = async (query, touch) => {
  const ctx = await browser.newContext(touch ? { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/api/**', (r) => { errors.push('network ' + r.request().url()); r.abort(); });
  await page.goto(BASE + query + (touch ? '&touch=1' : ''));
  await page.waitForFunction(() => window.capture?.ok !== undefined || document.querySelector('.ui-dialog, #backdrop .bd-note'), null, { timeout: 8000 });
  await page.waitForTimeout(500);
  return { page, errors, ctx };
};
const shot = async (page, name) => { if (shots) await page.screenshot({ path: path.join(shots, name + '.png') }); };
const key = (page, k, o = {}) => page.evaluate(([k, o]) => {
  const e = new KeyboardEvent('keydown', { key: k, code: k === 'Escape' ? 'Escape' : k, bubbles: true, cancelable: true, ...o });
  (document.activeElement || document.body).dispatchEvent(e);
  return e.defaultPrevented;
}, [k, o]);

for (const touch of [false, true]) {
  const tag = touch ? 'touch ' : 'desktop ';

  await check(tag + 'Feedback caps, Send hint only while it can send, Esc once', async () => {
    const { page, errors, ctx } = await open('ui=feedback', touch);
    await page.evaluate(() => { window.sends = 0; const real = window.fetch; window.fetch = async (u, o) => { if (String(u).includes('/api/feedback')) { window.sends++; await new Promise((r) => setTimeout(r, 300)); return new Response('{"ok":true}', { status: 200, headers: { 'Content-Type': 'application/json' } }); } return real(u, o); }; });
    const caps = await page.locator('.fb .ui-key').count();
    assert.equal(caps > 0, !touch, 'caps ' + caps);
    if (!touch) {
      assert.equal(await page.locator('.fb-send').isVisible(), false, 'Send hint shows while Send is disabled');
      await page.locator('.fb textarea').fill('hello');
      assert.equal(await page.locator('.fb-send').isVisible(), true, 'Send hint missing once enabled');
      await shot(page, 'feedback-desktop');
      await page.locator('.fb textarea').focus();
      await key(page, 'Enter', { ctrlKey: true, repeat: true });
      await key(page, 'Enter', { ctrlKey: true, isComposing: true });
      assert.equal(await page.evaluate(() => window.sends), 0, 'repeat or IME sent');
      await key(page, 'Enter', { ctrlKey: true });
      await key(page, 'Enter', { ctrlKey: true });
      await page.waitForTimeout(600);
      assert.equal(await page.evaluate(() => window.sends), 1, 'double submit');
    } else await shot(page, 'feedback-touch');
    await key(page, 'Escape');
    await key(page, 'Escape');
    await page.waitForTimeout(500);
    assert.equal(await page.locator('.fb').isVisible(), false, 'still open');
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await check(tag + 'report dialog without caps and one close', async () => {
    const { page, errors, ctx } = await open('ui=report', touch);
    assert.equal(await page.locator('.rp-dialog kbd, .rp-dialog [data-keycap]').count(), 0);
    await shot(page, 'report-' + (touch ? 'touch' : 'desktop'));
    await key(page, 'Escape');
    await key(page, 'Escape');
    await page.waitForTimeout(500);
    assert.equal(await page.locator('.rp-dialog').count(), 0, 'still open');
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await check(tag + 'sign-in Back cap and Esc', async () => {
    const { page, errors, ctx } = await open('ui=loadgate&arg=name.signin', touch);
    const back = page.locator('.bd-note .ui-btn', { hasText: 'Back' });
    assert.equal((await back.locator('.ui-key').count()) > 0, !touch);
    await shot(page, 'signin-' + (touch ? 'touch' : 'desktop'));
    await key(page, 'Escape', { isComposing: true });
    assert.equal(await page.locator('.bd-note').count(), 1, 'IME Esc closed it');
    await key(page, 'Escape');
    await key(page, 'Escape');
    assert.equal(await page.locator('.bd-note').count(), 0, 'Esc did not go Back');
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await check(tag + 'Reconnect cap, Enter once, repeat and IME ignored', async () => {
    const { page, errors, ctx } = await open('ui=kick', touch);
    await page.evaluate(() => window.kickTest.drop(4004));
    const btn = page.locator('.ui-dialog', { hasText: 'Disconnected' }).getByRole('button', { name: 'Reconnect' });
    await btn.waitFor({ state: 'visible' });
    assert.equal((await btn.locator('.ui-key').count()) > 0, !touch);
    await page.waitForTimeout(400);
    await shot(page, 'reconnect-' + (touch ? 'touch' : 'desktop'));
    await key(page, 'Enter', { isComposing: true });
    await key(page, 'Enter', { repeat: true });
    assert.equal(await page.evaluate(() => window.kickTest.opened.length), 1, 'repeat or IME reconnected');
    await key(page, 'Enter');
    await key(page, 'Enter');
    await page.waitForFunction(() => window.kickTest.opened.length === 2);
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => window.kickTest.opened.length), 2, 'double reconnect');
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  if (!touch) for (const code of ['Enter', 'NumpadEnter']) await check('desktop held ' + code + ' on Reconnect never clicks the next focused button; a fresh press does', async () => {
    const { page, errors, ctx } = await open('ui=kick', false);
    await page.evaluate(() => {
      const b = Object.assign(document.createElement('button'), { id: 'next', textContent: 'Next' });
      document.body.prepend(b);
      window.nextClicks = 0;
      b.addEventListener('click', () => window.nextClicks++);
    });
    const kick = async () => {
      await page.evaluate(() => window.kickTest.drop(4004));
      await page.locator('.ui-dialog', { hasText: 'Disconnected' }).waitFor({ state: 'visible' });
      await page.waitForTimeout(300);
    };
    const gone = async (n) => {
      await page.waitForFunction((n) => window.kickTest.opened.length === n, n);
      await page.locator('.ui-dialog', { hasText: 'Disconnected' }).waitFor({ state: 'detached' });
      await page.evaluate(() => document.getElementById('next').focus());
    };
    const clicks = () => page.evaluate(() => window.nextClicks);

    await kick();
    await page.keyboard.down(code);
    await gone(2);
    for (let i = 0; i < 5; i++) await page.keyboard.down(code), await page.waitForTimeout(400);
    assert.equal(await clicks(), 0, 'a held key clicked the next button');
    assert.equal(await page.evaluate(() => window.kickTest.opened.length), 2, 'held key reconnected twice');
    await page.keyboard.up(code);
    await page.keyboard.press(code);
    assert.equal(await clicks(), 1, 'a fresh press after keyup did not reach the next button');

    await kick();
    await page.keyboard.down(code);
    await gone(3);
    await page.evaluate(() => dispatchEvent(new Event('blur')));
    await page.keyboard.up(code);
    await page.keyboard.press(code);
    assert.equal(await clicks(), 2, 'a fresh press after focus loss was eaten');

    await kick();
    await page.keyboard.down(code);
    await gone(4);
    const passed = await page.evaluate((code) => {
      const e = new KeyboardEvent('keydown', { key: 'Enter', code, bubbles: true, cancelable: true });
      document.getElementById('next').dispatchEvent(e);
      return !e.defaultPrevented;
    }, code);
    assert.equal(passed, true, 'a fresh keydown after a missed keyup was eaten');
    await page.keyboard.up(code);
    await page.keyboard.press(code);
    assert.equal(await clicks(), 3, 'the guard outlived its press');
    assert.deepEqual(errors, []);
    await ctx.close();
  });
}

await browser.close();
server.close();
if (failed) { console.log(failed + ' failed'); process.exit(1); }
