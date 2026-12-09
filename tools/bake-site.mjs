// Bakes the site's icons and share card: icons/icon-<n>.png and icons/apple-touch-icon.png from favicon.svg (full-bleed,
// no rounded corners: the OS or Google's circle does the cropping), favicon.ico (16, 32 and 48 px PNG entries) and
// icons/share.jpg (1200 x 630, a title still from assets/backdrop with the wordmark). tools/site-check.mjs checks the
// results. Run after changing favicon.svg or the share card: node tools/bake-site.mjs. Needs: npx playwright install chromium
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };
const url = (rel) => 'data:' + MIME[path.extname(rel)] + ';base64,' + fs.readFileSync(path.join(ROOT, rel)).toString('base64');
const svg = fs.readFileSync(path.join(ROOT, 'favicon.svg'), 'utf8');
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });

async function icon(size, round) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent('<style>html,body{margin:0;background:transparent}svg{display:block;width:100vw;height:100vh}</style>' + (round ? svg : svg.replace(' rx="10"', '')));
  return page.screenshot({ omitBackground: true });
}

for (const n of [48, 96, 144, 192, 512]) fs.writeFileSync(path.join(ROOT, 'icons/icon-' + n + '.png'), await icon(n, false));
fs.writeFileSync(path.join(ROOT, 'icons/apple-touch-icon.png'), await icon(180, false));

const entries = [];
for (const n of [16, 32, 48]) entries.push({ n, png: await icon(n, true) });
const head = Buffer.alloc(6 + 16 * entries.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(entries.length, 4);
let at = head.length;
entries.forEach(({ n, png }, i) => {
  const o = 6 + 16 * i;
  head.writeUInt8(n, o);
  head.writeUInt8(n, o + 1);
  head.writeUInt16LE(1, o + 4);
  head.writeUInt16LE(32, o + 6);
  head.writeUInt32LE(png.length, o + 8);
  head.writeUInt32LE(at, o + 12);
  at += png.length;
});
fs.writeFileSync(path.join(ROOT, 'favicon.ico'), Buffer.concat([head, ...entries.map((e) => e.png)]));

const font = (w) => "@font-face{font-family:'Barlow Condensed';font-weight:" + w + ';src:url(' + url('vendor/fonts/barlow-condensed-' + w + '-latin.woff2') + ")format('woff2')}";
await page.setViewportSize({ width: 1200, height: 630 });
await page.setContent(
  '<style>' + font(600) + font(800) +
    "html,body{margin:0}body{width:1200px;height:630px;position:relative;overflow:hidden;background:#0b1530;font-family:'Barlow Condensed',sans-serif;color:#fff}" +
    'img.bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 40%}' +
    'i{position:absolute;inset:0;background:linear-gradient(0deg,rgba(2,8,20,.82),rgba(2,8,20,0) 62%)}' +
    'div{position:absolute;left:64px;bottom:56px;text-shadow:0 2px 12px rgba(2,8,20,.6)}' +
    'b{display:block;font-size:112px;font-weight:800;line-height:1;letter-spacing:-.02em}' +
    'span{display:block;margin-top:12px;font-size:40px;font-weight:600}' +
    'img.ic{position:absolute;right:64px;bottom:60px;width:96px;height:96px;border-radius:20px;box-shadow:0 4px 18px rgba(2,8,20,.5)}</style>' +
    '<img class="bg" src="' + url('assets/backdrop/clock-desktop-1920.webp') + '"><i></i>' +
    '<div><b>UBC Simulator</b><span>Free multiplayer campus game in your browser</span></div>' +
    '<img class="ic" src="' + url('icons/icon-192.png') + '">',
);
await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())]));
fs.writeFileSync(path.join(ROOT, 'icons/share.jpg'), await page.screenshot({ type: 'jpeg', quality: 86 }));
await browser.close();
console.log('bake-site: icons, favicon.ico and icons/share.jpg written');
