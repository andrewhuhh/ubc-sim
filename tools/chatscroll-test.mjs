// Touch scrolling of the chat log and the Messages thread, in Chromium and WebKit on phone-sized touch viewports,
// through the isolated capture pages (tools/capture.html: ui=chat&arg=long, ui=phone&arg=messages). Checks that the
// open chat log is tall enough to read and scroll, that nothing over it swallows the touch (the topmost element at its
// centre is in the log), that it scrolls on its own (overflow auto, touch-action pan-y), that it stays pinned to the
// newest line unless the player scrolled up, and that the line cap holds. Then, on desktop and a 412x915 phone (ui=chat&arg=dmclosed),
// in each tab (Global, Party, Nearby, a conversation): closed, the newest line shows; chat opens on it and follows new
// lines; scrolled up, new lines hold the log still until the player scrolls back down; a tab picked or a shorter
// viewport keeps the newest line in view. Chromium drags it with a real touch (CDP);
// Playwright has no touch drag in WebKit, so there it scrolls the same element with the wheel. Exits non-zero on a failure.
// node tools/chatscroll-test.mjs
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
const check = (ok, what) => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + what); };

/** Scrolls `sel` up by about `dy` px: a real touch drag in Chromium, the wheel in WebKit; waits for a smooth scroll to settle. */
async function drag(page, cdp, sel, dy) {
  const { x, y, top: from } = await state(page, sel);
  if (!cdp) {
    await page.mouse.move(x, y);
    for (let i = 0; i < 4; i++) {
      await page.mouse.wheel(0, -dy / 4);
      await page.waitForTimeout(60);
    }
  } else {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + (Math.sign(dy) * Math.min(Math.abs(dy), 300) * i) / 10 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  let last = -1;
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(100);
    const now = (await state(page, sel)).top;
    if (now === last && (now !== from || i >= 10)) break;
    last = now;
  }
}

/**
 * The scroll state of `sel`, or of the nearest scrolling ancestor when `sel` is laid out at full height (the Messages
 * thread on a short screen scrolls with its app body): offset, room left, visible height, and whether the topmost
 * element at the middle of its visible part belongs to it.
 */
const state = (page, sel) => page.evaluate((s) => {
  const log = document.querySelector(s);
  let el = log;
  while (el && !(el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
  el ||= log;
  const a = log.getBoundingClientRect(), b = el.getBoundingClientRect(), y0 = Math.max(a.top, b.top), y1 = Math.min(a.bottom, b.bottom);
  const top = document.elementFromPoint(a.x + a.width / 2, (y0 + y1) / 2), cs = getComputedStyle(el);
  return { top: el.scrollTop, room: el.scrollHeight - el.clientHeight, h: Math.round(y1 - y0), lines: log.children.length, over: !!top && log.contains(top), overflow: cs.overflowY, action: cs.touchAction, open: !!document.querySelector('#chat.open'), x: a.x + a.width / 2, y: (y0 + y1) / 2, by: el.className };
}, sel);

try {
  for (const [type, launcher] of [['chromium', chromium], ['webkit', webkit]]) {
    const browser = await launcher.launch();
    for (const [w, h] of [[390, 844], [844, 390]]) {
      const tag = type + ' ' + w + 'x' + h;
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: type === 'chromium' });
      const page = await ctx.newPage();
      page.on('pageerror', (e) => check(false, tag + ': page error ' + e.message));
      const cdp = type === 'chromium' ? await ctx.newCDPSession(page) : null;

      await page.goto(BASE + 'ui=chat&arg=long&touch=1');
      await page.waitForFunction(() => window.capture);
      let s = await state(page, '#chat-log');
      check(s.open && s.h >= 96, tag + ': the open chat log is tall enough to read (' + s.h + ' px)');
      check(s.over, tag + ': nothing over the chat log swallows a touch');
      check(s.overflow === 'auto' && s.action === 'pan-y', tag + ': the chat log scrolls itself (' + s.overflow + ', ' + s.action + ')');
      check(s.room > 0 && s.room - s.top < 8, tag + ': it opens pinned to the newest line');
      await drag(page, cdp, '#chat-log', 160);
      const up = await state(page, '#chat-log');
      check(up.top < s.top - 60 && up.open, tag + ': a drag scrolls back through older lines and chat stays open (' + s.top + ' → ' + up.top + ')');
      await page.evaluate(() => window.chat.receive('new while scrolled up', 'p9', { name: 'Kai', code: 'KAI2345' }));
      check((await state(page, '#chat-log')).top === up.top, tag + ': a new line leaves a scrolled-up log where it is');
      for (let i = 0; i < 8 && ((s = await state(page, '#chat-log')), s.room - s.top >= 8); i++) await drag(page, cdp, '#chat-log', -300);
      s = await state(page, '#chat-log');
      check(s.room - s.top < 8, tag + ': dragging back down reaches the newest line');
      await page.evaluate(() => { for (let i = 0; i < 200; i++) window.chat.add('P' + (i % 7), 'flood ' + i, 'peer', 'p' + (i % 7), 'PCODE' + (i % 7), 'local'); });
      s = await state(page, '#chat-log');
      check(s.lines <= 120 && s.room - s.top < 8, tag + ': a flood keeps at most 120 lines and stays on the newest (' + s.lines + ')');

      await page.goto(BASE + 'ui=phone&arg=messages&touch=1');
      await page.waitForFunction(() => window.capture);
      await page.waitForFunction(() => document.querySelectorAll('.ms-log li').length >= 40);
      s = await state(page, '.ms-log');
      check(s.h >= 80 && s.room > 0 && s.over, tag + ': the Messages thread is a scrollable log nothing covers (' + s.h + ' px visible)');
      check(await page.evaluate(() => [...document.querySelectorAll('.ms-log li')].every((li) => li.scrollHeight <= li.clientHeight + 1)), tag + ': no message bubble is squashed');
      check(await page.evaluate(() => {
        const li = document.querySelector('.ms-log li:last-child').getBoundingClientRect(), body = document.querySelector('.ph-app-body').getBoundingClientRect();
        return li.bottom <= body.bottom + 1 && li.top >= body.top - 1;
      }), tag + ': the thread opens on the newest message');
      await drag(page, cdp, '.ms-log', 160);
      const t = await state(page, '.ms-log');
      check(t.top < s.top - 40, tag + ': a drag scrolls the thread back (' + t.by + ' ' + s.top + ' → ' + t.top + ')');
      await ctx.close();
    }

    for (const [w, h, touch] of [[1280, 800, false], [412, 915, true]]) {
      const tag = type + ' ' + w + 'x' + h + ' follow';
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, ...(touch ? { hasTouch: true, isMobile: type === 'chromium' } : {}) });
      const page = await ctx.newPage();
      page.on('pageerror', (e) => check(false, tag + ': page error ' + e.message));
      const cdp = touch && type === 'chromium' ? await ctx.newCDPSession(page) : null;
      await page.goto(BASE + 'ui=chat&arg=dmclosed' + (touch ? '&touch=1' : ''));
      await page.waitForFunction(() => window.capture);
      const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const run = async (fn, arg) => { await page.evaluate(fn, arg); await settle(); };
      const feed = (scope, n, tag2) => run(([scope, n, tag2]) => {
        const say = 'a longer line that wraps on a phone, so each one takes a little room in the log';
        for (let i = 0; i < n; i++) {
          const text = tag2 + ' ' + i + ' ' + say, mine = tag2 === 'closed' && i % 2 === 1;
          if (scope === 'global') window.chat.global(['ROWAN23', 'Rowan'], text);
          else if (scope === 'party') window.chat.partyLine('Tess', text, 'TESS234');
          else if (scope === 'local') window.chat.add('Mika', text, 'peer', 'p2', 'MIKA234', 'local');
          else window.chat.dmLine('WESLEY2', mine ? null : 'wesley', text, mine);
        }
      }, [scope, n, tag2]);
      const newest = () => page.evaluate(() => {
        const log = document.getElementById('chat-log'), shown = [...log.children].filter((li) => li.getClientRects().length), li = shown[shown.length - 1];
        const a = log.getBoundingClientRect(), b = li.getBoundingClientRect();
        return { shown: b.height > 0 && b.top >= a.top - 1 && b.bottom <= a.bottom + 1, top: log.scrollTop, text: li.textContent.slice(0, 40) };
      });
      const bottom = async () => {
        for (let i = 0; i < 8 && !(await newest()).shown; i++) await drag(page, cdp, '#chat-log', -300);
      };
      for (const scope of ['global', 'party', 'local', 'dm:WESLEY2']) {
        const t = tag + ' ' + scope;
        await run((s) => { window.chat.close(); window.chat.setScope(s); }, scope);
        await feed(scope, 24, 'closed');
        let n = await newest();
        check(n.shown, t + ': closed, the newest line shows (' + n.text + ')');
        await run(() => window.chat.open());
        n = await newest();
        check(n.shown, t + ': chat opens on the newest line');
        await feed(scope, 1, 'open');
        n = await newest();
        check(n.shown, t + ': open at the bottom, a new line keeps the newest in view');
        await drag(page, cdp, '#chat-log', 160);
        const up = await newest(), was = await page.evaluate(() => {
          document.querySelectorAll('#chat-log li[data-anchor]').forEach((x) => delete x.dataset.anchor);
          const li = [...document.querySelectorAll('#chat-log li')].filter((x) => x.getClientRects().length).pop();
          li.dataset.anchor = 1;
          return li.getBoundingClientRect().top;
        });
        await feed(scope, 2, 'held');
        n = await newest();
        const now = await page.evaluate(() => document.querySelector('#chat-log li[data-anchor]').getBoundingClientRect().top);
        check(!up.shown && !n.shown && Math.abs(now - was) <= 1, t + ': scrolled up, new lines leave the log where it is (' + was + ' → ' + now + ')');
        await bottom();
        await feed(scope, 1, 'resumed');
        n = await newest();
        check(n.shown, t + ': back at the bottom, new lines are followed again (' + n.text + ')');
        await run(() => window.chat.close());
        await feed(scope, 3, 'after');
        n = await newest();
        check(n.shown, t + ': closed again, the newest line shows (' + n.text + ')');
      }
      await run(() => window.chat.open());
      await drag(page, cdp, '#chat-log', 160);
      await page.click('#chat-tabs .chat-tab[data-scope="party"]');
      await settle();
      check((await newest()).shown, tag + ': a tab picked while scrolled up opens on its newest line');
      await page.setViewportSize({ width: w, height: Math.round(h * 0.6) });
      await page.waitForTimeout(200);
      await settle();
      check((await newest()).shown, tag + ': open on the newest line, a shorter viewport (window or keyboard) keeps it in view');
      await feed('party', 1, 'short');
      check((await newest()).shown, tag + ': and keeps following after it');
      await ctx.close();
    }
    await browser.close();
  }
} finally {
  server.close();
}
if (failed) {
  console.error(failed + ' failed');
  process.exit(1);
}
console.log('chatscroll-test: ok');
