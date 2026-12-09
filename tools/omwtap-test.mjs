// The On my way button on a ball fight call (net/chat.js fightCall) keeps its small chip but takes a near miss on touch:
// through ui=fightgo&touch=1 (tools/capture.html) on phone viewports in Chromium and WebKit, a tap on the chip, just above,
// below (within the pill), left and right of it answers the call, the pill never clamps it off, a tap on the line's place link still tracks the zone, and a tap well
// clear of the chip does nothing. Exits non-zero on a failure.
// node tools/omwtap-test.mjs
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
const BASE = 'http://127.0.0.1:' + server.address().port + '/tools/capture.html?';

let failed = 0;
const check = (ok, what) => { if (!ok) failed++; if (!ok || process.env.VERBOSE) console.log((ok ? 'ok   ' : 'FAIL ') + what); };
const VIEWS = [
  ['412', { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, hasTouch: true, isMobile: true }],
  ['360', { viewport: { width: 360, height: 740 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true }],
];
const webkitSafe = (browser, o) => (browser.browserType().name() === 'webkit' ? { ...o, isMobile: undefined } : o);
/** Tolerance: the hit pad reaches --ui-s2 (8 px) above and below and --ui-s1 (4 px) to each side; a near miss lands half of that out. */
const MISS = [['above', 0, -4], ['below', 0, 4], ['left', -2, 0], ['right', 2, 0]];

try {
  for (const type of process.env.ONLY === "chromium" ? [chromium] : [chromium, webkit]) {
    const browser = await type.launch();
    for (const [name, opts] of VIEWS) {
      const ctx = await browser.newContext(webkitSafe(browser, opts)), page = await ctx.newPage();
      await page.goto(BASE + 'ui=fightgo&touch=1');
      await page.waitForFunction(() => window.capture, null, { timeout: 60000 });
      const res = await page.evaluate(() => window.capture);
      if (!res.ok) throw new Error('fightgo: ' + res.error);
      await page.evaluate(() => {
        window.taps = [];
        window.chat.onGo = (go, v) => window.taps.push(go + ':' + (typeof v === 'string' ? v : v?.name));
      });
      const where = `${type.name()} ${name}`;
      const box = (id) => page.evaluate((id) => {
        const b = [...document.querySelectorAll('#chat-log button.omw')].find((x) => x.dataset.v === id);
        const r = b.getBoundingClientRect(), li = b.closest('li').getBoundingClientRect(), at = [...b.closest('li').querySelector('b.go.at').getClientRects()].sort((p, q) => q.width - p.width)[0];
        return { id, x: r.left, y: r.top, w: r.width, h: r.height, room: li.bottom - r.bottom, at: { x: at.left + at.width / 2, y: at.top + at.height / 2 } };
      }, id);
      const ids = await page.evaluate(() => [...document.querySelectorAll('#chat-log button.omw')].map((b) => b.dataset.v));
      check(ids.length === 2, `${where}: two open calls show On my way (${ids.length})`);
      const reset = () => page.evaluate(() => {
        window.taps.length = 0;
        for (const x of document.querySelectorAll('button.omw')) x.disabled = false;
        for (const li of document.querySelectorAll('#chat-log li')) { clearTimeout(li.fade); li.classList.remove('old'); }
        if (!window.chat.isOpen) window.chat.open();
      });
      for (const id of ids) {
        const first = await box(id);
        check(first.h <= 18, `${where}: the ${id} chip stays small (${first.h.toFixed(1)} px)`);
        check(first.room >= 0, `${where}: the ${id} chip sits inside its pill, never clamped off (${first.room.toFixed(1)} px to spare)`);
        for (const [side, dx, dy] of [['centre', 0, 0], ...MISS]) {
          await reset();
          const b = await box(id), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
          const x = side === 'left' ? b.x + dx : side === 'right' ? b.x + b.w + dx : cx;
          const y = side === 'above' ? b.y + dy : side === 'below' ? b.y + b.h + Math.min(dy, b.room - 2) : cy;
          await page.touchscreen.tap(x, y);
          const got = await page.evaluate(() => window.taps.slice());
          check(got.length === 1 && got[0] === 'rsvp:' + id, `${where}: a tap ${side} of the ${id} chip answers it (${got.join(', ') || 'nothing'})`);
        }
        await reset();
        await page.waitForTimeout(400);
        const l = await box(id);
        await page.touchscreen.tap(l.at.x, l.at.y);
        const link = await page.evaluate(() => window.taps.slice());
        check(link.length === 1 && link[0].startsWith('at:'), `${where}: the ${id} place link still tracks (${link.join(', ') || 'nothing'})`);
        await reset();
        const f = await box(id);
        await page.touchscreen.tap(f.x - 20, f.y + f.h / 2);
        const far = await page.evaluate(() => window.taps.filter((t) => t.startsWith('rsvp')));
        check(!far.length, `${where}: a tap 20 px left of the ${id} chip doesn't answer (${far.join(', ') || 'nothing'})`);
      }
      await ctx.close();
    }
    await browser.close();
  }
} finally {
  server.close();
}
console.log(failed ? failed + ' check(s) failed' : 'omwtap: every tap landed as expected');
process.exit(failed ? 1 : 0);
