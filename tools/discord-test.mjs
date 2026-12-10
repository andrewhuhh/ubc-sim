// The community Discord invite (COMMUNITY.discord in net/protocol.js) through the isolated capture page
// (tools/capture.html?ui=phonehome&arg=new.settings), by click on desktop and by tap on a touch phone: Settings has a
// Discord link and the ban letter (ui/banletter.js) a "Questions about this? Discord" line, both at the config URL in a
// new tab (noopener noreferrer) with the phone left as it was; with the config empty neither is rendered.
// node tools/discord-test.mjs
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
const BASE = 'http://127.0.0.1:' + server.address().port + '/tools/capture.html?ui=phonehome&arg=new.settings';
const { COMMUNITY } = await import('../src/net/protocol.js');
const URL_ = COMMUNITY.discord;

let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + what); };

try {
  const browser = await chromium.launch();
  for (const touch of [false, true]) {
    const tag = touch ? 'touch ' : 'desktop ';
    const ctx = await browser.newContext(touch ? { viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } });
    await ctx.route('https://discord.gg/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>Discord</title>' }));
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(BASE + (touch ? '&touch=1' : ''));
    await page.waitForFunction(() => window.capture, null, { timeout: 30000 });
    check((await page.evaluate(() => window.capture)).ok, tag + 'Settings mounts');
    const attrs = (sel) => page.$eval(sel, (a) => ({ href: a.href, target: a.target, rel: a.rel, text: a.textContent.trim() }));
    const opens = async (sel, what) => {
      const [popup] = await Promise.all([ctx.waitForEvent('page'), touch ? page.tap(sel) : page.click(sel)]);
      await popup.waitForLoadState().catch(() => {});
      check(popup.url() === URL_, tag + what + ' opens the invite in a new tab' + (popup.url() === URL_ ? '' : ': ' + popup.url()));
      check(page.url().startsWith(BASE), tag + what + ' leaves the game page where it was');
      await popup.close();
    };
    const good = (a, text) => a.href === URL_ && a.target === '_blank' && /\bnoopener\b/.test(a.rel) && /\bnoreferrer\b/.test(a.rel) && a.text === text;

    const set = await attrs('.ph-set-more a[data-act="discord"]');
    check(good(set, 'Discord'), tag + 'Settings has a Discord link at COMMUNITY.discord' + (good(set, 'Discord') ? '' : ': ' + JSON.stringify(set)));
    await opens('.ph-set-more a[data-act="discord"]', 'the Settings link');
    check(await page.evaluate(() => window.__phone.app === 'settings'), tag + 'the phone stays on Settings');

    await page.evaluate(async () => (await import('/src/ui/banletter.js')).showBanLetter({ until: null, reason: 'Spam' }));
    const ban = await attrs('.ban-letter .ban-letter-ask a');
    const line = await page.$eval('.ban-letter .ban-letter-ask', (p) => p.textContent);
    check(good(ban, 'Discord') && line === 'Questions about this? Discord', tag + 'the ban letter has the Discord line at COMMUNITY.discord');
    await opens('.ban-letter .ban-letter-ask a', 'the ban letter line');

    const empty = await page.evaluate(async () => {
      const [{ COMMUNITY }, { settingsApp }, { showBanLetter }] = await Promise.all([import('/src/net/protocol.js'), import('/src/ui/phone/settings.js'), import('/src/ui/banletter.js')]);
      for (const b of document.querySelectorAll('.ban-letter')) b.remove();
      const was = COMMUNITY.discord;
      COMMUNITY.discord = '';
      const el = document.createElement('div');
      el.innerHTML = '<button class="ph-feedback"></button>';
      settingsApp({ sync() {} }).render(el, { shown: () => false, openApp() {} });
      const letter = showBanLetter({ until: null, reason: 'Spam' });
      COMMUNITY.discord = was;
      return { settings: !!el.querySelector('.ph-set-more'), link: !!el.querySelector('[data-act="discord"], a[href*="discord"]'), ask: !!letter.querySelector('.ban-letter-ask, a') };
    });
    check(empty.settings && !empty.link, tag + 'with COMMUNITY.discord empty Settings has no Discord link');
    check(!empty.ask, tag + 'with COMMUNITY.discord empty the ban letter has no Discord line');
    check(!errors.length, tag + 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
    await ctx.close();
  }
  await browser.close();
} finally {
  server.close();
}
console.log(failed ? failed + ' failed' : 'discord-test: ok');
process.exit(failed ? 1 : 0);
