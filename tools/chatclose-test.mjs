// The touch ways to close chat, on a phone-sized touch viewport through the isolated capture page (tools/capture.html?ui=chat):
// the × in the chat panel, a tap on the game view outside chat, and the soft keyboard going away while the input keeps focus
// (Android's back gesture never blurs it). Also that the channel tabs and a tap on the log keep chat open.
// node tools/chatclose-test.mjs [--shots dir]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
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
const BASE = 'http://127.0.0.1:' + server.address().port + '/tools/capture.html?ui=chat&touch=1';
const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
if (shots) fs.mkdirSync(shots, { recursive: true });

let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + what); };
const isOpen = (page) => page.evaluate(() => window.chat.isOpen);

try {
  const browser = await chromium.launch();
  for (const [w, h] of [[412, 915], [360, 740]]) {
    const tag = w + 'x' + h;
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2.625, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => check(false, tag + ': page error ' + e.message));
    const fresh = async () => {
      await page.goto(BASE);
      await page.waitForFunction(() => window.capture);
      await page.evaluate(() => {
        const vv = window.visualViewport;
        window.__vh = vv.height;
        Object.defineProperty(vv, 'height', { configurable: true, get: () => window.__vh });
      });
    };

    await fresh();
    check(await isOpen(page) && await page.locator('.chat-x').isVisible(), tag + ': open chat shows the close control');
    if (shots) await page.screenshot({ path: path.join(shots, 'open-' + w + 'x' + h + '.png') });
    await page.locator('.chat-tab[data-scope="global"]').tap();
    check(await isOpen(page) && await page.evaluate(() => window.chat.scope === 'global'), tag + ': a tab tap switches channel and keeps chat open');
    await page.locator('#chat-log li:visible').last().tap();
    check(await isOpen(page), tag + ': a tap on the log keeps chat open');
    await page.locator('.chat-x').tap();
    check(!await isOpen(page), tag + ': the × closes chat');
    if (shots) await page.screenshot({ path: path.join(shots, 'closed-' + w + 'x' + h + '.png') });

    await fresh();
    await page.touchscreen.tap(w / 2, h * 0.6);
    check(!await isOpen(page), tag + ': a tap on the game view outside chat closes it');

    await fresh();
    await page.evaluate(() => { window.__vh -= 320; window.visualViewport.dispatchEvent(new Event('resize')); });
    check(await isOpen(page), tag + ': a raised keyboard keeps chat open');
    await page.evaluate(() => { window.__vh += 320; window.visualViewport.dispatchEvent(new Event('resize')); });
    check(!await isOpen(page), tag + ': the keyboard going away closes chat');
    await ctx.close();
  }
  await browser.close();
} finally {
  server.close();
}
if (failed) {
  console.error(failed + ' failed');
  process.exit(1);
}
console.log('chatclose-test: ok');
