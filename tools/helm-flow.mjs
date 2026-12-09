// The charter helm on the real client (AGA-493): boots the game headless against a local server (npm run dev; the page
// at --url), and on charter 1 runs board, take the helm, leave it, walk the deck, then back to the foot of the flybridge
// ladder, try the jump up and retake. The case picks what comes between: way (under way, throttle open), anchored (left
// coasting until she anchors away from her berth) or rod (the rod taken out on deck first). ?probe (localhost only) lets
// it read the player, the helm and the prompt line. Prints each step's state and fails unless the retake holds the helm.
// node tools/helm-flow.mjs [way|anchored|rod] [--url http://127.0.0.1:8787] [--out dir]
import { chromium } from 'playwright';
import * as D from '../src/world/charterdata.js';
import * as H from '../src/player/helm.js';

const args = process.argv.slice(2), opt = (n, d) => { const k = args.indexOf('--' + n); return k >= 0 ? args[k + 1] : d; };
const CASE = args[0] && !args[0].startsWith('--') ? args[0] : 'way';
const BASE = opt('url', 'http://127.0.0.1:8787').replace(/\/$/, '') + '/?autostart&probe&quality=low&time=12';
const OUT = opt('out', null);
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
const ctx = await browser.newContext({ viewport: { width: 800, height: 450 } });
const i = 1, p0 = D.charterPose(i, Date.now() / 1000);
await ctx.addInitScript((s) => localStorage.setItem('ubcsim.spot', JSON.stringify(s)), { x: p0.x, z: p0.z + 30, heading: 0 });
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => { if (/error|helm|hull/i.test(m.text())) logs.push(m.type() + ': ' + m.text().slice(0, 200)); });
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
const t0 = Date.now();
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 });
await page.waitForFunction(() => !!document.querySelector('#shell input:not([disabled])') && document.documentElement.dataset.boot === 'name', null, { timeout: 120000 });
await page.fill('#shell input', 'Skipper');
await page.evaluate(() => document.getElementById('shell').requestSubmit());
await page.waitForFunction(() => !document.body.classList.contains('intro') && window.__probe && window.__probe.net.tid > 0, null, { timeout: 400000 });
await page.waitForTimeout(3000);
const say = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', ...a);
const st = () => page.evaluate((i) => { const p = window.__probe, on = p.aboard.on; return { pos: [p.P.pos.x, p.P.pos.y, p.P.pos.z].map((v) => +v.toFixed(2)), on: on && { i: on.i, lx: +on.lx.toFixed(2), ly: +on.ly.toFixed(2), lz: +on.lz.toFixed(2) }, helm: p.helm.on, ask: !!p.helm.ask, rec: p.charters.recs[i] && p.charters.recs[i].slice(0, 2).concat(p.charters.recs[i][9]), prompt: p.prompt(), target: p.target()?.prompt?.replace(/<[^>]+>/g, ''), rod: p.fishing.equipped, fun: p.trav.on, tid: p.net.tid }; }, i);
/** Puts the player on deck-local (lx, ly, lz) of charter i, as standing there (the boarding step). */
const place = (lx, ly, lz) => page.evaluate(([i, lx, ly, lz]) => { const p = window.__probe, [x, y, z] = p.charters.world(i, lx, ly, lz); p.P.pos.set(x, y + 0.05, z); p.P.vel.set(0, 0, 0); }, [i, lx, ly, lz]);
const ev = (type, code) => page.evaluate(([type, code]) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code === 'Space' ? ' ' : code.slice(3).toLowerCase(), bubbles: true })), [type, code]);
const key = async (k, ms) => { await ev('keydown', k); await page.waitForTimeout(ms); await ev('keyup', k); };
say('tid', (await st()).tid, 'state', await page.evaluate(() => document.querySelector('#prompt') ? 'ok' : 'none'));
// 1. Board: stand on the deck aft, then at the ladder foot.
await place(0.5, D.deckAt(-4), -4);
await page.waitForTimeout(800);
say('1 board', JSON.stringify(await st()));
// 2. Take the helm: from the ladder foot.
await place(0, D.deckAt(H.LADDER.lz), H.LADDER.lz);
await page.waitForTimeout(800);
say('2 at ladder', JSON.stringify(await st()));
await key('KeyE', 80);
await page.waitForTimeout(1500);
say('2 after E', JSON.stringify(await st()));
if (CASE !== 'rod') { await key('KeyW', 4000); say('2 under way', JSON.stringify(await st())); }
// 3. Leave it.
await key('KeyE', 80);
await page.waitForTimeout(500);
say('3 left', JSON.stringify(await st()));
if (CASE === 'anchored') { await page.waitForTimeout(7500); say('3 anchored', JSON.stringify(await st())); }
// 4. Walk the deck: off the roof (strafe), then aft.
await key('KeyA', 1500);
await page.waitForTimeout(800);
say('4 walked', JSON.stringify(await st()));
if (CASE === 'rod') {
  await place(0.5, D.deckAt(-4), -4);
  await page.waitForTimeout(500);
  await key('KeyR', 80);
  await page.waitForTimeout(800);
  say('4 rod', JSON.stringify(await st()));
}
// 5. Back to the ladder foot and retake.
await place(0, D.deckAt(H.LADDER.lz), H.LADDER.lz);
await page.waitForTimeout(800);
say('5 at ladder', JSON.stringify(await st()));
await key('Space', 80);
await page.waitForTimeout(800);
say('5 jumped', JSON.stringify(await st()));
await place(0, D.deckAt(H.LADDER.lz), H.LADDER.lz);
await page.waitForTimeout(600);
await key('KeyE', 80);
await page.waitForTimeout(1500);
say('5 after E', JSON.stringify(await st()));
if (OUT) await page.screenshot({ path: OUT + '/helm-' + CASE + '.png' });
const end = await st();
if (logs.length) console.log(logs.slice(0, 30).join('\n'));
await browser.close();
if (end.helm !== i) {
  console.error('helm-flow ' + CASE + ': the retake did not take the helm (prompt "' + end.prompt + '")');
  process.exit(1);
}
console.log('helm-flow ' + CASE + ': retaken');
