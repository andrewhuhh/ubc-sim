// Realm bench runner (AGA-445 spike tooling): serves the repository and opens tools/realm-bench.html in headless Chromium
// (SwiftShader), failing if the page asks for the world build, campus data, terrain or baked tiles.
// node tools/realm-bench.mjs [--profile phone|desktop] [--cpu 4] [--n 6] [--query "up=detail,lights,tex"] [--warm] [--shot agora --out file.png]
//   phone: Playwright's iPhone 15 Pro (393x659 at DPR 3, touch, iPhone UA), quality=low. desktop: 1280x720, quality=low.
//   --cpu slows the page's CPU that many times (CDP). --warm runs each sample twice in one browser context and reports the
//   second (HTTP cache warm), entry and re-entry only (no play frames). Prints one JSON line per run.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from 'playwright';

// What the page must never load (tools/capture.mjs FORBIDDEN): the world build and entry point, campus data, terrain, baked tiles.
const FORBIDDEN = [/\/src\/main\.js$/, /\/src\/world\/world\.js$/, /\/data\/(campus|lots)\.json$/, /terrain\.bin$/, /\/data\/world\//, /\/src\/world\/(tileload|chunks)\.js$/];
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), opt = (k, d) => (args.includes('--' + k) ? args[args.indexOf('--' + k) + 1] : d);
const PROFILE = opt('profile', 'phone'), CPU = +opt('cpu', PROFILE === 'phone' ? 4 : 1), N = +opt('n', 1), QUERY = opt('query', ''), WARM = args.includes('--warm'), SHOT = opt('shot', null);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.bin': 'application/octet-stream' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.join(ROOT, url);
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'max-age=3600' }).end(fs.readFileSync(file));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const base = 'http://127.0.0.1:' + server.address().port + '/tools/realm-bench.html?quality=low' + (QUERY ? '&' + QUERY : '') + (SHOT ? '&shot=' + SHOT : '');
let failed = 0;
try {
  for (let i = 0; i < N; i++) {
    const ctx = await browser.newContext(PROFILE === 'phone' ? { ...devices['iPhone 15 Pro'] } : { viewport: { width: 1280, height: 720 } });
    let out = null;
    for (const pass of WARM ? [1, 2] : [1]) {
      const page = await ctx.newPage(), loaded = [];
      page.on('request', (r) => loaded.push(new URL(r.url()).pathname));
      if (CPU > 1) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: CPU });
      const t0 = Date.now();
      await page.goto(base + (WARM ? '&noplay' : ''));
      const r = await page.waitForFunction(() => window.bench, null, { timeout: 600000, polling: 200 }).then((h) => h.jsonValue());
      const bad = loaded.filter((u) => FORBIDDEN.some((re) => re.test(u)));
      if (bad.length) throw new Error('loaded world data: ' + [...new Set(bad)].join(', '));
      if (r.error) throw new Error(r.error);
      if (SHOT) await page.screenshot({ path: opt('out', 'realm-' + SHOT + '.png') });
      out = { profile: PROFILE, cpu: CPU, query: QUERY, pass, wall: Date.now() - t0, requests: loaded.length, ...r };
      await page.close();
    }
    console.log(JSON.stringify(out));
    await ctx.close();
  }
} catch (e) {
  failed = 1;
  console.error('realm-bench: ' + (e.stack || e));
}
await browser.close();
server.close();
process.exit(failed);
