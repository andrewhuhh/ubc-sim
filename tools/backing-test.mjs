// Nested card backings in the phone, through the isolated capture page (tools/capture.html): My profile's Progress card
// (ui=phonehome&arg=resident.me) and a note in the Recent activity tray (ui=notes&arg=tray) paint one surface, the
// group's, at rest, hovered, pressed and focused, on desktop and on a touch phone. Inside the group nothing but the meter
// paints, and the pixels across the card's padding or the highlighted row match edge to edge, so no inset rectangle or
// side strips show. node tools/backing-test.mjs [--shots dir]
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
const BASE = 'http://127.0.0.1:' + server.address().port + '/tools/capture.html?';
const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
if (shots) fs.mkdirSync(shots, { recursive: true });

let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + what); };
/** Elements inside a group that may paint their own backing: the meter and its fill, icon tiles and buttons. */
const OWN = '.ui-meter, .ui-meter *, .ui-item-icon, .ui-item-icon *, .ui-btn, .ui-btn *';

/**
 * The surfaces: the group, the element whose states are driven, and the line of pixels that must read as one backing
 * (y inside the padding, above any content; x from inside the group's border, clear of its corner radius, across the side padding to the other side).
 */
const SURFACES = [
  { name: 'Progress card', target: 'ui=phonehome&arg=resident.me', group: '.pf-progress', el: '.pf-progress', line: '.pf-progress > .ts-head', states: ['rest', 'hover', 'pressed', 'focus', 'disabled'] },
  { name: 'Recent activity note', target: 'ui=notes&arg=tray', group: '.ph-notes', el: '.ph-notes [data-note]', line: '.ph-notes [data-note]', states: ['rest', 'hover', 'pressed'], lit: true },
];

try {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const touch of [false, true]) {
    const tag = touch ? 'touch' : 'desktop';
    for (const s of SURFACES) {
      const ctx = await browser.newContext(touch ? { viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page);
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(BASE + s.target + '&touch=' + (touch ? 1 : 0));
      await page.waitForFunction(() => window.capture, null, { timeout: 30000 });
      const c = await page.evaluate(() => window.capture);
      check(c.ok, tag + ' ' + s.name + ' mounts' + (c.ok ? '' : ': ' + c.error));
      await page.evaluate((sel) => document.querySelector(sel).scrollIntoView({ block: 'center' }), s.group);
      await page.waitForTimeout(400);
      const geo = () => page.evaluate(({ group, el, line }) => {
        const g = document.querySelector(group), r = g.getBoundingClientRect(), gc = getComputedStyle(g), l = document.querySelector(line).getBoundingClientRect(), e = document.querySelector(el).getBoundingClientRect();
        return { x0: Math.ceil(r.left + parseFloat(gc.borderLeftWidth)) + 6, x1: Math.floor(r.right - parseFloat(gc.borderRightWidth)) - 7, y: Math.round(l.top) + 3, ex: Math.round(e.left + e.width / 2), ey: Math.round(e.top + e.height / 2) };
      }, s);
      const g = await geo();
      const pixels = async () => {
        const png = (await page.screenshot({ clip: { x: g.x0, y: g.y, width: g.x1 - g.x0 + 1, height: 1 } })).toString('base64');
        return page.evaluate(async (b64) => {
          const img = new Image();
          img.src = 'data:image/png;base64,' + b64;
          await img.decode();
          const cv = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }), cx = cv.getContext('2d');
          cx.drawImage(img, 0, 0);
          return Array.from(cx.getImageData(0, 0, img.width, 1).data);
        }, png);
      };
      const painted = () => page.evaluate(({ group, own }) => [...document.querySelector(group).querySelectorAll('*')].filter((e) => !e.matches(own))
        .filter((e) => { const k = getComputedStyle(e), a = k.backgroundColor.match(/[\d.]+/g); return k.backgroundImage !== 'none' || (a && (a.length < 4 || +a[3] > 0) && !e.matches('[data-note]')); })
        .map((e) => e.tagName.toLowerCase() + '.' + [...e.classList].join('.') + ' ' + getComputedStyle(e).backgroundColor), { group: s.group, own: OWN });
      let restColour = null;
      for (const state of s.states) {
        if (state === 'hover' && touch) continue;
        if (state === 'hover') { await page.mouse.move(g.ex, g.ey); await page.waitForTimeout(250); }
        if (state === 'pressed') {
          if (touch) await cdp.send('Input.emulateTouchFromMouseEvent', { type: 'mousePressed', x: g.ex, y: g.ey, button: 'left', clickCount: 1 });
          else { await page.mouse.move(g.ex, g.ey); await page.mouse.down(); }
          await page.waitForTimeout(250);
        }
        if (state === 'focus') { await page.keyboard.press('Shift'); await page.focus(s.el); await page.waitForTimeout(250); }
        if (state === 'disabled') await page.evaluate((sel) => { const e = document.querySelector(sel); e.blur(); e.disabled = true; }, s.el);
        const bad = await painted();
        check(!bad.length, tag + ' ' + s.name + ' ' + state + ': nothing inside the group paints a backing' + (bad.length ? ': ' + bad.join(', ') : ''));
        const px = await pixels(), n = px.length / 4, at = (i) => px.slice(i * 4, i * 4 + 3), ref = at(Math.floor(n / 2));
        const steps = Array.from({ length: n - 4 }, (_, i) => [i, Math.max(...at(i + 4).map((v, k) => Math.abs(v - at(i)[k])))]).filter(([, d]) => d > 2);
        check(!steps.length, tag + ' ' + s.name + ' ' + state + ': one backing edge to edge across ' + n + ' px' + (steps.length ? ', an edge at ' + steps.slice(0, 3).map(([i, d]) => i + ' px (' + d + ')').join(', ') : ''));
        if (state === 'rest') restColour = ref;
        else if (s.lit && state !== 'rest') check(ref.some((v, i) => Math.abs(v - restColour[i]) > 2), tag + ' ' + s.name + ' ' + state + ': the row lights up');
        if (shots) await page.screenshot({ path: path.join(shots, tag + '-' + s.name.replace(/\W+/g, '-') + '-' + state + '.png') });
        if (state === 'pressed') {
          if (touch) await cdp.send('Input.emulateTouchFromMouseEvent', { type: 'mouseReleased', x: 1, y: 1, button: 'left', clickCount: 1 });
          else { await page.mouse.move(1, 1); await page.mouse.up(); }
          await page.waitForTimeout(250);
          if (touch && s.lit) {
            const after = await pixels();
            const mid = after.slice(Math.floor(after.length / 8) * 4, Math.floor(after.length / 8) * 4 + 3);
            check(mid.every((v, i) => Math.abs(v - restColour[i]) <= 2), tag + ' ' + s.name + ': no highlight left after the finger lifts');
          }
        }
        if (state === 'hover') { await page.mouse.move(1, 1); await page.waitForTimeout(250); }
        if (state === 'focus') await page.evaluate(() => document.activeElement?.blur());
      }
      check(!errors.length, tag + ' ' + s.name + ' no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
      await ctx.close();
    }
  }
  await browser.close();
} finally {
  server.close();
}
console.log(failed ? failed + ' failed' : 'backing-test: ok');
process.exit(failed ? 1 : 0);
