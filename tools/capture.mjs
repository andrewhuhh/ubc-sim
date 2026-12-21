// Isolated captures (docs/DEVELOPMENT.md, Testing): renders one UI component or model through tools/capture.html in
// headless Chromium under software GL and writes a PNG, in seconds. Fails when the page requests the world build,
// campus data, terrain or baked world tiles, so a capture can never turn into a full-map load. talk= may read main.js
// as text (tools/capture-talk.js runs its input wiring with stand-in systems); importing it would still pull world data.
// node tools/capture.mjs <target> [...] [--out dir] [--viewport 1280x800] [--dpr 1] [--size 512] [--ua <user agent>] [--cpu 4] [--examples]
//   A stats `trace` (rows of numbers) is written beside the PNG as a .csv.
//   --cpu slows the page's CPU that many times (CDP throttling), for timing captures on a slow phone's budget.
//   --touch emulates a touch phone (hasTouch, isMobile: coarse pointer, touch-sized hit targets).
//   target: ui=<name>[&arg=...] or model=<kind>:<id>, e.g. ui=inventory, model=piece:tidewater.hoodie.solid.kelp,
//   model=item:catch:coho, model=prop:ubcsign. --examples captures the documented examples. Needs: npx playwright install chromium
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const EXAMPLES = ['ui=inventory', 'model=piece:tidewater.hoodie.solid.kelp', 'model=item:catch:coho', 'model=prop:ubcsign'];
/** What a capture must never load: the world build and the entry point, campus data, terrain, baked world tiles. */
export const FORBIDDEN = [/\/src\/main\.js$/, /\/src\/world\/world\.js$/, /\/data\/(campus|lots)\.json$/, /terrain\.bin$/, /\/data\/world\//, /\/src\/world\/(tileload|chunks)\.js$/];
/** The generic shell (shell=, orchard= or shrm= before) imports world/trees.js, which imports the chunk loader for its baked trees; it never calls it, and the tiles stay forbidden. */
const SHELL_OK = /\/src\/world\/chunks\.js$/;
/** dive=, diveplay= and under= (tools/capture-dive.js, capture-diveplay.js, capture-underwater.js) read the terrain heightfield for the real sea floor; campus data, the split file and the tiles stay forbidden. diveplay= also reads main.js as text (its player step block) and imports world/trees.js through Traverse, never calling the chunk loader. */
const DIVE_OK = /\/data\/terrain\.bin$/;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.bin': 'application/octet-stream' };

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(opt('out', path.join(ROOT, 'captures'))), SIZE = +opt('size', 512);
const [VW, VH] = opt('viewport', '1280x800').split('x').map(Number), DPR = +opt('dpr', 1), UA = opt('ua', undefined), CPU = +opt('cpu', 1);
const TOUCH = args.includes('--touch');
const targets = [...args.filter((a, i) => !a.startsWith('--') && !['--out', '--size', '--viewport', '--dpr', '--ua', '--cpu'].includes(args[i - 1])), ...(args.includes('--examples') ? EXAMPLES : [])];
if (!targets.length) {
  console.error('usage: node tools/capture.mjs <ui=name | model=kind:id | fp=shot[@look] | interior=place[@view] | unit=id[@view] | home=door | sky=shot[@view]> [...] [--out dir] [--viewport WxH] [--dpr n] [--size px] [--ua agent] [--cpu slowdown] [--touch] [--examples]');
  process.exit(2);
}

const server = http.createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.join(ROOT, url);
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(fs.readFileSync(file));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
fs.mkdirSync(OUT, { recursive: true });
let failed = 0;
try {
  for (const target of targets) {
    const t0 = Date.now(), slug = target.replace(/^(ui|model|fp|interior|unit|home|sky|dive|diveplay|under)=/, '$1-').replace(/[^\w.-]+/g, '-'), name = (slug.length > 180 ? slug.slice(0, 160) + '-' + [...slug].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7).toString(36) : slug) + '.png';
    const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: DPR, ...(TOUCH ? { hasTouch: true, isMobile: true } : {}), ...(UA ? { userAgent: UA } : {}) }), page = await ctx.newPage();
    const loaded = [], errors = [];
    page.on('request', (r) => loaded.push(new URL(r.url()).pathname));
    page.on('pageerror', (e) => errors.push(e.message));
    if (CPU > 1) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: CPU });
    try {
      await page.goto('http://127.0.0.1:' + server.address().port + '/tools/capture.html?size=' + SIZE + '&' + target);
      await page.waitForFunction(() => window.capture, null, { timeout: 60000 });
      await page.waitForLoadState('networkidle');
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      const result = await page.evaluate(() => window.capture);
      const shell = /^(shell|orchard)=|^(shrm|angus)=\w+@before(?:&|$)/.test(target);
      const talk = /^talk=/.test(target);
      const diveplay = /^diveplay=/.test(target);
      const bad = loaded.filter((u) => FORBIDDEN.some((re) => re.test(u)) && !((shell || diveplay) && SHELL_OK.test(u)) && !((talk || diveplay) && u === '/src/main.js') && !(/^(dive|diveplay|under)=/.test(target) && DIVE_OK.test(u)));
      if (bad.length) throw new Error('loaded world data: ' + [...new Set(bad)].join(', '));
      if (!result.ok) throw new Error(result.error);
      const shot = /^(model|fp|interior|unit|sky|fungi|npcrim|boat|charter|ship|craft|shell|orchard|shrm|angus|avatarlight|portrait|face|closetpose|hairhat|hairsheet|hairmem|garment|garmentperf|dive|diveplay|under)=|^fish=(line|birds)/.test(target) && !/[&?](staff|folk)=/.test(target) ? page.locator('canvas.shot') : page;
      await shot.screenshot({ path: path.join(OUT, name) });
      if (result.stats?.trace) {
        fs.writeFileSync(path.join(OUT, name.replace(/\.png$/, '.csv')), 't_ms,pitch,roll\n' + result.stats.trace.map((r) => r.join(',')).join('\n') + '\n');
        delete result.stats.trace;
      }
      console.log('capture: ' + path.relative(process.cwd(), path.join(OUT, name)) + ' (' + loaded.length + ' requests, ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)' + (result.stats ? ' ' + JSON.stringify(result.stats) : '') + (errors.length ? ' page errors: ' + errors.join('; ') : ''));
    } catch (e) {
      failed++;
      console.error('capture: ' + target + ' failed: ' + e.message);
    } finally {
      await ctx.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}
process.exit(failed ? 1 : 0);
