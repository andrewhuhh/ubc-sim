// Checks what search engines and link previews read (docs/DEVELOPMENT.md, Site metadata): the head tags in index.html,
// the icons and share card tools/bake-site.mjs writes, robots.txt, sitemap.xml and site.webmanifest, and that app chrome
// in index.html (HUD, phone, loader, credits) sits under data-nosnippet so it stays out of search snippets.
// Run: node tools/site-check.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'https://ubcsim.ca', NAME = 'UBC Simulator';
const bad = [];
const read = (rel) => (fs.existsSync(path.join(ROOT, rel)) ? fs.readFileSync(path.join(ROOT, rel)) : (bad.push(rel + ' is missing'), null));
const html = String(read('index.html'));
const head = html.slice(0, html.indexOf('</head>'));
const attr = (re) => (re.exec(head) || [])[1];
const meta = (key) => attr(new RegExp('<meta (?:name|property)="' + key + '" content="([^"]*)"'));

const title = attr(/<title>([^<]*)<\/title>/) || '';
if (!title.startsWith(NAME) || title.length > 60) bad.push('<title> must start with "' + NAME + '" and fit 60 characters (' + title.length + ')');
const desc = meta('description') || '';
if (desc.length < 120 || desc.length > 165) bad.push('meta description must be 120 to 165 characters (' + desc.length + ')');
if (!/unofficial fan project/i.test(desc)) bad.push('meta description must say it is an unofficial fan project');
if (attr(/<link rel="canonical" href="([^"]*)"/) !== ORIGIN + '/') bad.push('canonical link must be ' + ORIGIN + '/');
for (const [key, want] of [['og:site_name', NAME], ['og:type', 'website'], ['og:url', ORIGIN + '/'], ['og:title', title], ['og:description', desc], ['og:image', ORIGIN + '/icons/share.jpg'], ['og:image:width', '1200'], ['og:image:height', '630'], ['twitter:card', 'summary_large_image'], ['twitter:title', title], ['twitter:description', desc], ['twitter:image', ORIGIN + '/icons/share.jpg']])
  if (meta(key) !== want) bad.push('meta ' + key + ' must be "' + want + '"');
try {
  const ld = JSON.parse(attr(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/));
  if (ld['@type'] !== 'WebSite' || ld.name !== NAME || ld.url !== ORIGIN + '/') bad.push('JSON-LD must be a WebSite named "' + NAME + '" at ' + ORIGIN + '/');
} catch {
  bad.push('index.html needs a WebSite JSON-LD block');
}
if (/<link rel="icon" href="data:/.test(head)) bad.push('index.html still has the empty data: icon');
for (const href of ['/favicon.ico', '/icons/icon-192.png', '/icons/apple-touch-icon.png', '/site.webmanifest']) if (!head.includes('href="' + href + '"')) bad.push('index.html must link ' + href);

const png = (rel, size) => {
  const b = read(rel);
  if (b && (b.readUInt32BE(16) !== size || b.readUInt32BE(20) !== size)) bad.push(rel + ' must be ' + size + ' x ' + size);
};
for (const n of [48, 96, 144, 192, 512]) png('icons/icon-' + n + '.png', n);
png('icons/apple-touch-icon.png', 180);
const tab = String(read('src/ui/tabicon.js') || '');
const tabUrls = [...tab.matchAll(/'(\/?icons\/[^']+)'/g)].map((m) => m[1]);
if (tabUrls.length !== 2) bad.push('src/ui/tabicon.js must name its two icons under /icons/');
for (const u of tabUrls) if (!u.startsWith('/')) bad.push('src/ui/tabicon.js: ' + u + ' must be root-absolute (the page has a <base> when pinned)'); else png(u.slice(1), 64);
if (/icons\/tab-/.test(html)) bad.push('index.html must not load the in-play tab icons: they are fetched after Play');
const ico = read('favicon.ico');
if (ico) {
  const sizes = Array.from({ length: ico.readUInt16LE(4) }, (_, i) => ico.readUInt8(6 + 16 * i));
  for (const n of [16, 32, 48]) if (!sizes.includes(n)) bad.push('favicon.ico needs a ' + n + ' px entry (Google wants a multiple of 48)');
}
const share = read('icons/share.jpg');
if (share) {
  let at = 2, dims = null;
  while (at < share.length && !dims) {
    const marker = share[at + 1], len = share.readUInt16BE(at + 2);
    if (marker >= 0xc0 && marker <= 0xc2) dims = [share.readUInt16BE(at + 7), share.readUInt16BE(at + 5)];
    at += 2 + len;
  }
  if (!dims || dims[0] !== 1200 || dims[1] !== 630) bad.push('icons/share.jpg must be 1200 x 630');
  if (share.length > 300 * 1024) bad.push('icons/share.jpg is over 300 KB');
}
try {
  const m = JSON.parse(read('site.webmanifest'));
  if (m.name !== NAME || !m.short_name || !m.theme_color) bad.push('site.webmanifest needs name "' + NAME + '", short_name and theme_color');
  if (m.theme_color !== meta('theme-color')) bad.push('site.webmanifest theme_color must match the theme-color meta');
  for (const i of m.icons || []) if (!fs.existsSync(path.join(ROOT, i.src))) bad.push('site.webmanifest lists ' + i.src + ', which is missing');
  if (!(m.icons || []).some((i) => i.sizes === '192x192') || !(m.icons || []).some((i) => i.sizes === '512x512')) bad.push('site.webmanifest needs 192 and 512 px icons');
} catch {
  bad.push('site.webmanifest is not JSON');
}
const robots = String(read('robots.txt') || '');
if (!/^Disallow: \/api\/$/m.test(robots) || /^Disallow: \/$/m.test(robots)) bad.push('robots.txt must allow the site and disallow /api/');
if (!robots.includes('Sitemap: ' + ORIGIN + '/sitemap.xml')) bad.push('robots.txt must name the sitemap');
if (!String(read('sitemap.xml') || '').includes('<loc>' + ORIGIN + '/</loc>')) bad.push('sitemap.xml must list ' + ORIGIN + '/');
const ignore = String(read('.assetsignore') || '').split('\n');
for (const f of ['robots.txt', 'sitemap.xml', 'site.webmanifest', 'favicon.ico', 'icons']) if (ignore.includes(f)) bad.push('.assetsignore must not list ' + f);

for (const id of ['shell', 'labels', 'hud', 'tip-stack', 'credits', 'phone']) if (!new RegExp('<\\w+ id="' + id + '" data-nosnippet[ >]').test(html)) bad.push('#' + id + ' must carry data-nosnippet');
if (!/<div class="bd-load" data-nosnippet /.test(html)) bad.push('.bd-load must carry data-nosnippet');
const body = html.slice(html.indexOf('<body'));
const chrome = ['hud', 'phone'].map((id) => body.indexOf('<div id="' + id + '"'));
if ((body.match(/<h1>/g) || []).length !== 1 || body.indexOf('<h1>' + NAME + '</h1>') < 0 || body.indexOf('<h1>') > Math.min(...chrome)) bad.push('index.html needs one <h1>' + NAME + '</h1>, before the app chrome');
if (!/<noscript>[\s\S]*?unofficial fan project[\s\S]*?<\/noscript>/i.test(body)) bad.push('index.html needs the <noscript> description');

if (bad.length) {
  console.error('site-check: FAIL\n  ' + bad.join('\n  '));
  process.exit(1);
}
console.log('site-check: ok (title ' + title.length + ', description ' + desc.length + ' characters)');
