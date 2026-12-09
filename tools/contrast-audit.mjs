// WCAG text contrast over the isolated captures (docs/DEVELOPMENT.md, Testing). Mounts each ui= target through
// tools/capture.html on desktop (1280x800) and phone (390x844, touch=1), walks the visible text, and measures each
// element's text colour against what is actually painted under its glyphs: the page is shot twice, once as is and once
// with every glyph transparent (text shadows kept), and the background is the second shot's pixels under the first
// shot's glyph mask, so layered backgrounds, gradients, pseudo-element glows and text halos all count. Lists every
// element under 4.5:1, or 3:1 for large text (24 px, or 18.66 px at weight 700+). Skipped: text over an <img>, <canvas>,
// <video> or a url() background image, disabled controls (WCAG exempts inactive UI), and text another element covers.
// node tools/contrast-audit.mjs [ui-target ...] [--md file] [--all] [--fail text]   (--all lists every element, not just failures;
// --fail exits 1 when an element whose path contains `text` is under its minimum, as CI runs it on ui=sysmix's chat log)
// Needs: npx playwright install chromium
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** Every ui= capture target but racegrid (a top-down drawing, no text). */
export const TARGETS = ['inventory', 'inventory&arg=key', 'tips', 'tips&arg=phone', 'tips&arg=hud', 'phone', 'phone&arg=home', 'phone&arg=me', 'phone&arg=me.stats', 'phone&arg=edit',
  'phone&arg=other', 'phone&arg=friend', 'phone&arg=friends', 'apps', 'apps&arg=posters', 'editor', 'editor&arg=wheel', 'display', 'display&arg=advanced', 'controls', 'controls&arg=1.5',
  'feedback&arg=bug', 'report', 'report&arg=menu', 'fighthud', 'charge', 'chat', 'chat&arg=closed', 'chat&arg=noparty', 'chat&arg=nearby', 'chat&arg=dm', 'chat&arg=dmclosed', 'phone&arg=messages', 'terms&bg=sky', 'terms&bg=water', 'guide&arg=glass&seen=glass',
  'sysmix', 'sysmix&bg=water', 'sysmix&bg=night', 'sysmix&arg=more', 'sysmix&arg=more&bg=water', 'sysmix&arg=more&bg=night'];
const VIEWS = [['desktop', 1280, 800, ''], ['phone', 390, 844, '&touch=1']];
/** The same guard as tools/capture.mjs: a capture never loads the world. */
const FORBIDDEN = [/\/src\/main\.js$/, /\/src\/world\/world\.js$/, /\/data\/(campus|lots)\.json$/, /terrain\.bin$/, /\/data\/world\//, /\/src\/world\/(tileload|chunks)\.js$/];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.bin': 'application/octet-stream' };

/** In the page: the visible text elements, each with its colour, size, weight and line boxes. */
function collect() {
  const parse = (c) => { const m = c.match(/[\d.]+/g).map(Number); return [m[0], m[1], m[2], m[3] ?? 1]; };
  const name = (el) => {
    const parts = [];
    for (let e = el; e && e !== document.body && parts.length < 3; e = e.parentElement) parts.unshift(e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + [...e.classList].slice(0, 2).map((c) => '.' + c).join(''));
    return parts.join(' > ');
  };
  const out = new Map(), skipped = { image: 0, inactive: 0, covered: 0 };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement, text = n.data.replace(/\s+/g, ' ').trim();
    if (!text || !el || el.closest('script, style, #err, svg')) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const rects = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight);
    if (!rects.length) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility !== 'visible') continue;
    let alpha = 1;
    for (let e = el; e; e = e.parentElement) alpha *= +getComputedStyle(e).opacity;
    if (alpha < 0.05) continue;
    if (el.closest(':disabled, [aria-disabled="true"], [inert]')) { skipped.inactive++; continue; }
    const r = rects[0], x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
    const stack = document.elementsFromPoint(x, y), at = stack.findIndex((e) => e === el || el.contains(e) || e.contains(el));
    if (at < 0 || stack.slice(0, at).some((e) => !el.contains(e) && !e.contains(el) && getComputedStyle(e).backgroundColor !== 'rgba(0, 0, 0, 0)')) { skipped.covered++; continue; }
    let image = stack.slice(at).some((e) => /^(IMG|CANVAS|VIDEO)$/.test(e.tagName) && !e.contains(el));
    for (let e = el; e && !image; e = e.parentElement) image = /url\(/.test(getComputedStyle(e).backgroundImage);
    if (image) { skipped.image++; continue; }
    const [cr, cg, cb, ca] = parse(cs.color), px = parseFloat(cs.fontSize), weight = +cs.fontWeight;
    const key = name(el) + '|' + cs.color;
    const entry = out.get(key) || { el: name(el), text: '', color: [cr, cg, cb, ca * alpha], px, weight, large: px >= 24 || (px >= 18.66 && weight >= 700), rects: [] };
    if (entry.text.length < 60) entry.text = (entry.text + ' ' + text).trim().slice(0, 60);
    entry.rects.push(...rects.map((q) => [q.left, q.top, q.width, q.height]));
    out.set(key, entry);
  }
  return { items: [...out.values()], skipped };
}

/** In the page: per element, the background under its glyphs and the 10th-percentile contrast there. */
async function measure([items, withText, noText]) {
  const pixels = async (b64) => {
    const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d');
    g.drawImage(bmp, 0, 0);
    return { w: bmp.width, h: bmp.height, d: g.getImageData(0, 0, bmp.width, bmp.height).data, s: bmp.width / innerWidth };
  };
  const A = await pixels(withText), B = await pixels(noText);
  const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((p, q) => q - p); return (hi + 0.05) / (lo + 0.05); };
  const hex = ([r, g, b]) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  return items.map((it) => {
    const samples = [];
    for (const [x, y, w, h] of it.rects) {
      const x0 = Math.max(0, Math.floor(x * A.s)), y0 = Math.max(0, Math.floor(y * A.s)), x1 = Math.min(A.w, Math.ceil((x + w) * A.s)), y1 = Math.min(A.h, Math.ceil((y + h) * A.s));
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
        const k = (j * A.w + i) * 4, diff = Math.abs(A.d[k] - B.d[k]) + Math.abs(A.d[k + 1] - B.d[k + 1]) + Math.abs(A.d[k + 2] - B.d[k + 2]);
        if (diff > 24) samples.push([B.d[k], B.d[k + 1], B.d[k + 2]]);
      }
    }
    if (!samples.length) return null;
    const [r, g, b, a] = it.color;
    const scored = samples.map((bg) => { const fg = [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)]; return [ratio(fg, bg), bg, fg]; }).sort((p, q) => p[0] - q[0]);
    const [worst, bg, fg] = scored[Math.floor(scored.length * 0.1)];
    return { el: it.el, text: it.text, px: it.px, weight: it.weight, large: it.large, fg: hex(fg) + (a < 1 ? ' (' + hex(it.color) + ' @' + a.toFixed(2) + ')' : ''), bg: hex(bg), ratio: Math.round(worst * 100) / 100, min: it.large ? 3 : 4.5 };
  }).filter(Boolean);
}

export async function audit(targets = TARGETS, log = () => {}) {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.join(ROOT, url);
    if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(fs.readFileSync(file));
  }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--force-color-profile=srgb'] });
  const rows = [], errors = [];
  try {
    for (const target of targets) for (const [view, w, h, extra] of VIEWS) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, reducedMotion: 'reduce' }), page = await ctx.newPage(), loaded = [];
      page.on('request', (r) => loaded.push(new URL(r.url()).pathname));
      try {
        await page.goto('http://127.0.0.1:' + server.address().port + '/tools/capture.html?ui=' + target + extra);
        await page.waitForFunction(() => window.capture, null, { timeout: 60000 });
        await page.waitForLoadState('networkidle');
        const result = await page.evaluate(() => window.capture);
        if (!result.ok) throw new Error(result.error.split('\n')[0]);
        if (loaded.some((u) => FORBIDDEN.some((re) => re.test(u)))) throw new Error('loaded world data');
        await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation-play-state: paused !important; caret-color: transparent !important; }' });
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
        const { items, skipped } = await page.evaluate(collect);
        const withText = (await page.screenshot()).toString('base64');
        await page.addStyleTag({ content: '*, *::before, *::after, *::placeholder { color: transparent !important; -webkit-text-fill-color: transparent !important; text-decoration-color: transparent !important; }' });
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
        const noText = (await page.screenshot()).toString('base64');
        const found = await page.evaluate(measure, [items, withText, noText]);
        for (const f of found) rows.push({ surface: target, view, ...f });
        log(target + ' ' + view + ': ' + found.length + ' elements, ' + found.filter((f) => f.ratio < f.min).length + ' under, skipped ' + JSON.stringify(skipped));
      } catch (e) {
        errors.push(target + ' ' + view + ': ' + e.message);
      } finally {
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
  return { rows, errors };
}

/** One row per surface, element and text colour: the worst ratio across the views it showed in. */
export function table(rows, all) {
  const by = new Map();
  for (const r of rows) {
    const key = r.surface + '|' + r.el + '|' + r.fg;
    const prev = by.get(key);
    if (!prev) by.set(key, { ...r, views: [r.view] });
    else {
      if (!prev.views.includes(r.view)) prev.views.push(r.view);
      if (r.ratio < prev.ratio) Object.assign(prev, { ratio: r.ratio, bg: r.bg });
    }
  }
  const list = [...by.values()].filter((r) => all || r.ratio < r.min).sort((a, b) => a.ratio - b.ratio);
  const lines = ['| Surface | Element | Text | Colours (fg / bg) | Size | Ratio | Needs |', '| --- | --- | --- | --- | --- | --- | --- |'];
  for (const r of list) lines.push('| ' + r.surface + ' (' + r.views.join(', ') + ') | ' + '`' + r.el + '` | ' + r.text.replace(/\|/g, '/') + ' | ' + r.fg + ' / ' + r.bg + ' | ' + r.px + 'px ' + r.weight + ' | ' + r.ratio + ' | ' + r.min + ' |');
  return { list, md: lines.join('\n') };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), opt = (n) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : null; };
  const picked = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--md' && args[i - 1] !== '--fail');
  const t0 = Date.now(), { rows, errors } = await audit(picked.length ? picked : TARGETS, (l) => console.log('contrast: ' + l));
  const { list, md } = table(rows, args.includes('--all'));
  if (opt('md')) fs.writeFileSync(opt('md'), md + '\n');
  console.log(md);
  for (const e of errors) console.error('contrast: failed ' + e);
  console.log('contrast: ' + list.length + (args.includes('--all') ? ' rows' : ' under the minimum') + ' across ' + rows.length + ' measurements in ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s');
  const fail = opt('fail'), under = fail ? table(rows, false).list.filter((r) => r.el.includes(fail)) : [];
  if (under.length) console.error('contrast: ' + under.length + ' under the minimum in ' + fail);
  process.exit(errors.length ? 2 : under.length ? 1 : 0);
}
