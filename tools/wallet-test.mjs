// The wallet's displays agree with the server after money moves outside them (AGA-521), through the isolated capture page
// (tools/capture.html?ui=wallet, tools/capture-wallet.js): the HUD wallet, the phone's Bank widget and the Bank app all
// show the server's balance after a Marketplace buy, after a sale of one of your listings that the server settled on
// its own (seen when the Marketplace refreshes, or while the Bank is open), and after a backpack upgrade, without a reload.
// node tools/wallet-test.mjs [--shots dir]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.bin': 'application/octet-stream' };
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(fs.readFileSync(file));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const BASE = 'http://127.0.0.1:' + server.address().port + '/tools/capture.html?ui=wallet&arg=';
const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
if (shots) fs.mkdirSync(shots, { recursive: true });

let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + what); };

try {
  const browser = await chromium.launch();
  for (const touch of [false, true]) {
    const tag = touch ? 'touch' : 'desktop';
    const ctx = await browser.newContext(touch ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const load = async (arg) => {
      await page.goto(BASE + arg + (touch ? '&touch=1' : ''));
      await page.waitForFunction(() => window.capture, null, { timeout: 30000 });
      const c = await page.evaluate(() => window.capture);
      check(c.ok, tag + ' ' + arg + ' mounts' + (c.ok ? '' : ': ' + c.error));
    };
    const shows = () => page.evaluate(() => window.__wallet.shows());
    // Every display shown agrees with the server, within the ledger's answer and the HUD's count.
    const agree = async (what, open) => {
      await page.waitForFunction((open) => {
        const s = window.__wallet.shows();
        return s.hud === s.server && s.widget === s.server && (!open || s.bank === s.server);
      }, open, { timeout: 5000 }).catch(() => {});
      const s = await shows();
      const bad = ['hud', 'widget', ...(open ? ['bank'] : [])].filter((k) => s[k] !== s.server);
      check(!bad.length, tag + ' ' + what + (bad.length ? ': server ' + s.server + ', ' + bad.map((k) => k + ' ' + s[k]).join(', ') : ' (' + s.server + ')'));
      if (shots) await page.screenshot({ path: path.join(shots, tag + '-' + what.replace(/\W+/g, '-') + '.png') });
    };
    const profile = async (what, self) => {
      await page.evaluate((self) => window.__wallet.openProfile(self), self);
      const k = self ? 'profile' : 'flip';
      await page.waitForFunction((k) => window.__wallet.shows()[k] !== null, k, { timeout: 5000 }).catch(() => {});
      await page.waitForFunction((k) => { const s = window.__wallet.shows(); return s[k] === s.server; }, k, { timeout: 5000 }).catch(() => {});
      const s = await shows();
      check(s[k] === s.server, tag + ' ' + what + ', ' + (self ? 'Profile Wallet row' : 'coin-flip line') + ' (server ' + s.server + ', shows ' + s[k] + ')');
      if (shots) await page.screenshot({ path: path.join(shots, tag + '-' + what.replace(/\W+/g, '-') + '-' + k + '.png') });
    };
    const bank = async (what) => {
      await page.evaluate(() => window.__wallet.phone.openApp('bank'));
      await agree(what + ', Bank opened', true);
    };

    await load('market');
    await page.waitForFunction(() => window.__wallet.market.open.length, null, { timeout: 5000 });
    const before = await shows();
    const r = await page.evaluate(() => window.__wallet.market.buy(window.__wallet.market.open.find((x) => x.id === 'a1')));
    check(r === null && before.server !== (await shows()).server, tag + ' the market buy went through');
    await agree('after a market buy');
    await bank('after a market buy');

    await load('market');
    await page.waitForFunction(() => window.__wallet.market.mine.length, null, { timeout: 5000 });
    await page.evaluate(() => window.__wallet.sale('m1'));
    await page.evaluate(() => window.__wallet.phone.openApp('market'));
    await agree('after a market sale, Marketplace refreshed');
    await bank('after a market sale');

    await load('home');
    for (const self of [true, false]) {
      await profile('Profile open', self);
      await page.evaluate(() => window.__wallet.sale('m1'));
      await page.evaluate(() => window.__wallet.sync());
      await profile('after a market sale while it is open', self);
    }

    for (const self of [true, false]) {
      const k = self ? 'profile' : 'flip', name = self ? 'Profile Wallet row' : 'coin-flip line';
      await page.evaluate((self) => window.__wallet.openProfile(self), self);
      await page.waitForFunction((k) => window.__wallet.shows()[k] !== null, k, { timeout: 5000 });
      await page.evaluate(() => window.__wallet.hold());
      const held = await shows();
      await page.evaluate(() => window.__wallet.sale('m2'));
      await page.evaluate(() => window.__wallet.sync());
      await page.waitForFunction((s) => window.__wallet.shows().server !== s, held.server, { timeout: 5000 });
      await new Promise((r) => setTimeout(r, 1300));
      const mid = await shows();
      check(mid[k] === mid.hud && mid[k] !== mid.server, tag + ' ' + name + ' holds with the HUD during a reveal (HUD ' + mid.hud + ', shows ' + mid[k] + ', server ' + mid.server + ')');
      if (shots) await page.screenshot({ path: path.join(shots, tag + '-held-' + k + '.png') });
      await page.evaluate(() => window.__wallet.release());
      await profile('after the reveal releases', self);
      await load('home');
    }

    await load('bank');
    await agree('Bank open', true);
    await page.evaluate(() => window.__wallet.sale('m2'));
    await page.evaluate(() => window.__wallet.sync());
    await agree('Bank open while a sale lands', true);

    await load('home');
    const was = (await shows()).server;
    const up = await page.evaluate(() => window.__wallet.buyBag().ok);
    await page.waitForFunction((was) => window.__wallet.shows().server !== was, was, { timeout: 5000 }).catch(() => {});
    check(up && (await shows()).server !== was, tag + ' the backpack upgrade went through');
    await agree('after a backpack upgrade');

    check(!errors.length, tag + ' no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
    await ctx.close();
  }
  await browser.close();
} finally {
  server.close();
}
console.log(failed ? failed + ' failed' : 'wallet-test: ok');
process.exit(failed ? 1 : 0);
