// Inline chips (the kit's .ui-badge.inline: the Lv chip, the Dev, Mod and Helper badges) never change a chat line's
// padding: through ui=chatmix (tools/capture.html) on desktop and phone viewports in Chromium and WebKit, every name
// line with chips has the same text inset above its first line and below its last as a plain name line, the same
// height per line, and each chip sits inside its line box with equal space above and below. Each name line carries one
// chip at most, leading the line: a staff author's badge in place of their Lv chip, your own lines too when you are staff
// (ui=chatmix&arg=staff). With the Contributor badge (ui=chatmix&arg=contrib) a line may carry one more chip, Contributor,
// right after the lead chip (staff first), as its icon alone (aria-label Contributor), under the same line-box rules; a staff contributor's name label (ui=labellevel&arg=contrib)
// shows Dev, then the Contributor mark, then the name. Then ui=profile: the level is an Lv chip
// centred on the avatar circle's lower edge and never in the tag row, which holds only identity and role chips at one
// height and is absent when there are none; pronouns follow year and faculty before Dev, and Other pronouns never show.
// Exits non-zero on a failure.
// node tools/chipline-test.mjs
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
const near = (a, b, tol = 0.5) => Math.abs(a - b) <= tol;
const VIEWS = [
  ['1440', { viewport: { width: 1440, height: 900 } }, ''],
  ['412', { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, hasTouch: true, isMobile: true }, '&touch=1'],
  ['360', { viewport: { width: 360, height: 740 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true }, '&touch=1'],
];

async function open(browser, opts, target) {
  const ctx = await browser.newContext(webkitSafe(browser, opts)), page = await ctx.newPage();
  await page.goto(BASE + target);
  await page.waitForFunction(() => window.capture, null, { timeout: 60000 });
  const res = await page.evaluate(() => window.capture);
  if (!res.ok) throw new Error(target + ': ' + res.error);
  await page.evaluate(() => document.fonts.ready);
  return { ctx, page };
}
const webkitSafe = (browser, o) => (browser.browserType().name() === 'webkit' ? { ...o, isMobile: undefined } : o);

/** Each shown chat line: its height, line count, the text's inset above the first line and below the last, and its chips' insets. */
const lines = () => [...document.querySelectorAll('#chat-log li')].filter((li) => li.getClientRects().length).map((li) => {
  const r = li.getBoundingClientRect(), cs = getComputedStyle(li);
  const top = r.top + parseFloat(cs.borderTopWidth), bot = r.bottom - parseFloat(cs.borderBottomWidth), lh = parseFloat(cs.lineHeight);
  const glyphs = [];
  const walk = document.createTreeWalker(li, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode());) {
    if (!n.textContent.trim() || n.parentElement.closest('.ui-badge')) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    for (const q of range.getClientRects()) if (q.width > 0) glyphs.push(q);
  }
  const t0 = Math.min(...glyphs.map((q) => q.top)), b0 = Math.max(...glyphs.map((q) => q.bottom));
  const n = Math.round((r.height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - parseFloat(cs.borderTopWidth) - parseFloat(cs.borderBottomWidth)) / lh);
  const chips = [...li.querySelectorAll('.ui-badge:not(.scope)')].map((c) => {
    const q = c.getBoundingClientRect(), line = Math.floor((q.top - top - parseFloat(cs.paddingTop)) / lh);
    const lineTop = top + parseFloat(cs.paddingTop) + line * lh;
    return { text: c.textContent || c.getAttribute('aria-label') || '', inline: c.classList.contains('inline'), above: q.top - lineTop, below: lineTop + lh - q.bottom };
  });
  return { text: li.textContent, kind: li.className, lead: !![...li.children].find((e) => !e.classList.contains('scope'))?.classList.contains('ui-badge'), name: !!li.querySelector('b.who, b:first-of-type'), h: r.height, n, lh, padT: t0 - top, padB: bot - b0, chips };
});

for (const type of [chromium, webkit]) {
  const browser = await type.launch();
  for (const [view, opts, q] of VIEWS) {
    const where = type.name() + ' ' + view + ': ';
    const { ctx, page } = await open(browser, opts, 'ui=chatmix' + q);
    const all = await page.evaluate(lines);
    const plain = all.find((l) => /\bpeer\b/.test(l.kind) && !l.chips.length && l.n === 1);
    check(!!plain, where + 'a plain name line to compare with');
    const chipped = all.filter((l) => l.chips.length);
    check(chipped.some((l) => l.chips.some((c) => /^(Dev|Mod|Helper)$/.test(c.text))) && chipped.some((l) => l.n > 1), where + 'staff lines and a wrapped chip line in the fixture');
    if (plain) for (const l of chipped) {
      const label = where + JSON.stringify(l.text.slice(0, 40));
      check(near(l.h - l.n * l.lh, plain.h - plain.lh), label + ': height ' + l.h.toFixed(2) + ' for ' + l.n + ' line(s), plain ' + plain.h.toFixed(2));
      check(near(l.padT, plain.padT) && near(l.padB, plain.padB), label + ': text inset ' + l.padT.toFixed(2) + '/' + l.padB.toFixed(2) + ', plain ' + plain.padT.toFixed(2) + '/' + plain.padB.toFixed(2));
      check(l.chips.length === 1 && l.lead, label + ': one leading chip (' + l.chips.map((c) => c.text).join(', ') + ')');
      for (const c of l.chips) check(c.inline && c.above >= -0.01 && c.below >= -0.01 && near(c.above, c.below), label + ': chip ' + c.text + ' inside its line box ' + c.above.toFixed(2) + '/' + c.below.toFixed(2));
    }
    await ctx.close();
    const { ctx: sctx, page: sp } = await open(browser, opts, 'ui=chatmix&arg=staff' + q);
    const own = (await sp.evaluate(lines)).filter((l) => /\bself\b/.test(l.kind));
    check(own.length >= 2 && own.every((l) => l.lead && l.chips.length === 1 && l.chips[0].text === 'Dev'), where + 'your own lines as staff lead with Dev alone: ' + own.map((l) => l.chips.map((c) => c.text).join('+')).join(', '));
    await sctx.close();
    const { ctx: cctx, page: cp } = await open(browser, opts, 'ui=chatmix&arg=contrib' + q);
    const mixed = await cp.evaluate(lines), plainC = mixed.find((l) => /\bpeer\b/.test(l.kind) && !l.chips.length && l.n === 1);
    const chipsOf = (l) => l.chips.map((c) => c.text).join('+');
    check(mixed.filter((l) => /\bAndrew\b/.test(l.text) && l.chips.length).every((l) => chipsOf(l) === 'Dev+Contributor') && mixed.some((l) => chipsOf(l) === 'Dev+Contributor'), where + 'a staff contributor\'s lines show Dev then Contributor');
    check(mixed.filter((l) => /\bself\b/.test(l.kind)).every((l) => chipsOf(l) === 'Dev+Contributor'), where + 'your own lines as a staff contributor show Dev then Contributor');
    check(mixed.some((l) => /^Lv \d+\+Contributor$/.test(chipsOf(l))), where + 'a player contributor\'s line shows its level then Contributor');
    if (plainC) for (const l of mixed.filter((m) => m.chips.length)) {
      const label = where + 'contrib ' + JSON.stringify(l.text.slice(0, 40));
      check(l.lead && l.chips.length <= 2 && l.chips.slice(1).every((c) => c.text === 'Contributor'), label + ': lead chip, then Contributor at most (' + chipsOf(l) + ')');
      check(near(l.h - l.n * l.lh, plainC.h - plainC.lh) && near(l.padT, plainC.padT) && near(l.padB, plainC.padB), label + ': same height and text inset as a plain line');
      for (const c of l.chips) check(c.inline && c.above >= -0.01 && c.below >= -0.01 && near(c.above, c.below), label + ': chip ' + c.text + ' inside its line box ' + c.above.toFixed(2) + '/' + c.below.toFixed(2));
    }
    await cctx.close();
    if (view === '1440') {
      const { ctx: lctx, page: lp } = await open(browser, opts, 'ui=labellevel&arg=contrib' + q);
      const tags = await lp.evaluate(() => [...document.querySelectorAll('.label.player')].filter((t) => t.style.display !== 'none').map((t) => ({ name: t.querySelector('.nm').textContent, shown: [...t.children].filter((c) => !c.hidden).map((c) => c.className) })));
      const rowan = tags.find((t) => t.name === 'Rowan'), tess = tags.find((t) => t.name === 'Tess');
      check(rowan?.shown.join() === 'lv staff,ct,nm', where + 'a staff contributor\'s name label shows Dev, then the Contributor mark, then the name: ' + JSON.stringify(rowan));
      check(tess?.shown.join() === 'lv staff,nm', where + 'a staff name label without the badge has no Contributor mark: ' + JSON.stringify(tess));
      await lctx.close();
    }
    for (const arg of ['staff', 'staffbare', 'player', 'playerbare', 'staffnolv', 'staffpronouns', 'playerother', 'staffcontrib', 'playercontrib']) {
      const { ctx: pctx, page: pp } = await open(browser, opts, 'ui=profile&arg=' + arg + q);
      const card = await pp.evaluate(() => {
        const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, top: r.top, bottom: r.bottom, h: r.height }; };
        const face = document.querySelector('.pf-av > .face'), lv = document.querySelector('.pf-av > .pf-lv'), row = document.querySelector('.pf > .identity-tags');
        return { face: face && box(face), lv: lv && { text: lv.textContent, inline: lv.matches('.ui-badge.navy.inline'), ...box(lv) },
          row: row ? [...row.children].map((c) => ({ text: c.textContent, chip: c.matches('.ui-badge'), ...box(c) })) : null,
          levels: [...document.querySelectorAll('.pf .ui-badge, .pf .identity-tags > *')].filter((c) => /^L(v|evel)\b/.test(c.textContent)).length };
      });
      const label = where + 'profile ' + arg + ': ';
      const leveled = arg !== 'staffnolv', staff = arg.startsWith('staff'), tagged = !arg.endsWith('bare');
      if (leveled) check(card.face && card.lv?.text === 'Lv 8' && card.lv.inline && card.levels === 1 && near(card.lv.x, card.face.x, 1) && near(card.lv.y, card.face.bottom, 1),
        label + 'Lv 8 chip centred on the avatar\'s lower edge (' + JSON.stringify(card.lv) + ' on ' + JSON.stringify(card.face) + ')');
      else check(!card.lv && !card.levels, label + 'no level chip');
      const texts = card.row?.map((c) => c.text) || [];
      if (arg === 'staffpronouns') check(texts.slice(-2).join() === 'she/her,Dev', label + 'pronouns after year and faculty, before Dev: ' + JSON.stringify(texts));
      if (arg.endsWith('contrib')) check(texts.slice(-2).join() === (staff ? 'Dev,Contributor' : 'Contributor') || (!staff && texts.at(-1) === 'Contributor' && !texts.includes('Dev')), label + 'Contributor after the staff badge: ' + JSON.stringify(texts));
      if (arg === 'playerother') check(!texts.some((t) => /other|\//i.test(t)), label + 'Other pronouns not shown: ' + JSON.stringify(texts));
      check(!texts.some((t) => /^L(v|evel)\b/.test(t)) && texts.includes('Dev') === staff && (staff || tagged ? !!card.row : !card.row), label + 'tag row ' + JSON.stringify(texts) + ' holds identity and role only');
      if (card.row) {
        const chips = card.row.filter((c) => c.chip), tops = new Set(chips.map((c) => Math.round(c.top))), hs = new Set(chips.map((c) => Math.round(c.h * 4)));
        check(chips.length && tops.size === 1 && hs.size === 1, label + chips.map((c) => c.text).join(', ') + ' in one row at one height');
        if (card.lv) check(card.lv.bottom < Math.min(...card.row.map((c) => c.top)), label + 'level chip above the tag row');
      }
      await pctx.close();
    }
  }
  await browser.close();
}
server.close();
console.log(failed ? failed + ' chip line check(s) failed' : 'chip lines ok');
process.exit(failed ? 1 : 0);
