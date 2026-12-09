// Bakes the site's icons and share card in the house style: white "UBC" over the gold "SIM" badge on navy, set in Barlow
// Condensed 800 (plain lettering, no UBC crest or logo). Writes icons/icon-<n>.png and icons/apple-touch-icon.png
// (full-bleed: the OS or Google's circle does the cropping), favicon.ico (the badge alone at 16 px, a tight lockup at 32,
// the lockup at 48) and icons/share.jpg (1200 x 630, the lockup over a title still from assets/backdrop).
// The in-play tab icons (ui/tabicon.js) are the avatar head in tools/site/avatar-head.png, a dressing-room render of the
// waving starter avatar on the sky gradient: icons/tab-play.png and icons/tab-waiting.png (the head with a gold dot), 64 px.
// tools/site-check.mjs checks the results. Run: node tools/bake-site.mjs. Needs: npx playwright install chromium
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };
const url = (rel) => 'data:' + MIME[path.extname(rel)] + ';base64,' + fs.readFileSync(path.join(ROOT, rel)).toString('base64');
const font = (w) => "@font-face{font-family:'Barlow Condensed';font-weight:" + w + ';src:url(' + url('vendor/fonts/barlow-condensed-' + w + '-latin.woff2') + ")format('woff2')}";
const NAVY = '#002145', NAVY_2 = '#0b3363', GOLD = '#f2a900';
const CSS =
  font(600) + font(800) +
  "*{box-sizing:border-box}html,body{margin:0;background:transparent}body{font-family:'Barlow Condensed',sans-serif;font-weight:800;line-height:1}" +
  '.ic{position:relative;overflow:hidden;width:1em;height:1em;background:radial-gradient(circle at 50% 42%,' + NAVY_2 + ',' + NAVY + ' 78%)}' +
  '.ic.round{border-radius:.21em}' +
  '.ic u{position:absolute;left:0;right:0;top:.085em;text-align:center;text-decoration:none;color:#fff;font-size:.56em;letter-spacing:-.01em}' +
  '.ic s{position:absolute;left:.14em;right:.14em;bottom:.1em;height:.34em;border-radius:.07em;background:' + GOLD + ';color:' + NAVY + ';text-decoration:none}' +
  '.ic s b{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:.3em;letter-spacing:.06em;padding-left:.06em}' +
  '.ic.tight u{top:.02em;font-size:.62em}.ic.tight s{left:.04em;right:.04em;bottom:.04em;height:.4em}.ic.tight s b{font-size:.4em;letter-spacing:.02em;padding-left:.02em}' +
  '.ic.badge{background:' + GOLD + '}.ic.badge u{display:none}.ic.badge s{inset:0;height:auto;border-radius:0}.ic.badge s b{font-size:.6em;letter-spacing:0;padding:0}' +
  '.tab{position:relative;width:64px;height:64px;overflow:hidden;border-radius:14px}.tab img{display:block;width:100%;height:100%}' +
  '.tab.dot::after{content:"";position:absolute;right:0;top:0;width:26px;height:26px;border-radius:50%;background:' + GOLD + ';border:4px solid ' + NAVY + '}' +
  '.share{position:relative;width:1200px;height:630px;overflow:hidden;color:#fff}.share img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}' +
  '.share i{position:absolute;inset:0;background:linear-gradient(0deg,rgba(0,20,48,.88),rgba(0,20,48,0) 60%)}' +
  '.share div{position:absolute;left:64px;bottom:118px;display:flex;align-items:center;gap:26px}' +
  '.share div b{font-size:168px;letter-spacing:-.01em;text-shadow:0 3px 16px rgba(0,16,40,.55)}' +
  '.share div span{background:' + GOLD + ';color:' + NAVY + ';font-size:104px;letter-spacing:.06em;padding:8px 26px 10px 32px;border-radius:20px;transform:rotate(-4deg);box-shadow:0 6px 20px rgba(0,16,40,.45)}' +
  '.share p{position:absolute;left:68px;bottom:52px;margin:0;font-size:40px;font-weight:600;text-shadow:0 2px 10px rgba(0,16,40,.6)}';

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
const ready = () => page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())]));

async function icon(size, cls = '') {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent('<style>' + CSS + '</style><div class="ic ' + cls + '" style="font-size:' + size + 'px"><u>UBC</u><s><b>SIM</b></s></div>');
  await ready();
  return page.screenshot({ omitBackground: true });
}

for (const n of [48, 96, 144, 192, 512]) fs.writeFileSync(path.join(ROOT, 'icons/icon-' + n + '.png'), await icon(n));
fs.writeFileSync(path.join(ROOT, 'icons/apple-touch-icon.png'), await icon(180));

const entries = [{ n: 16, png: await icon(16, 'round badge') }, { n: 32, png: await icon(32, 'round tight') }, { n: 48, png: await icon(48, 'round') }];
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

for (const [name, cls] of [['play', ''], ['waiting', 'dot']]) {
  await page.setViewportSize({ width: 64, height: 64 });
  await page.setContent('<style>' + CSS + '</style><div class="tab ' + cls + '"><img src="' + url('tools/site/avatar-head.png') + '"></div>');
  await ready();
  fs.writeFileSync(path.join(ROOT, 'icons/tab-' + name + '.png'), await page.screenshot({ omitBackground: true }));
}

await page.setViewportSize({ width: 1200, height: 630 });
await page.setContent('<style>' + CSS + '</style><div class="share"><img src="' + url('assets/backdrop/chan-desktop-1920.webp') + '"><i></i><div><b>UBC</b><span>SIM</span></div><p>Free multiplayer campus game in your browser</p></div>');
await ready();
fs.writeFileSync(path.join(ROOT, 'icons/share.jpg'), await page.screenshot({ type: 'jpeg', quality: 86 }));
await browser.close();
console.log('bake-site: icons, favicon.ico and icons/share.jpg written');
