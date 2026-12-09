// Spike harness (AGA-445): boot memory and in-play memory at the Nest, main vs ?nestout, PERF.md phone-tier method.
// node membench.mjs --variant main|nestout --tier low|lean --where spawn|nest --n 6 [--url http://127.0.0.1:8787]
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire('/workspace/ubc-sim/package.json');
const { chromium, devices } = require('playwright');
const args = process.argv.slice(2), opt = (k, d) => (args.includes('--' + k) ? args[args.indexOf('--' + k) + 1] : d);
const VARIANT = opt('variant', 'main'), TIER = opt('tier', 'low'), WHERE = opt('where', 'spawn'), N = +opt('n', 6), URL0 = opt('url', 'http://127.0.0.1:8787'), OUT = opt('out', '/home/user/.capy/work/realm/mem.jsonl');
const NEST_SPOT = { x: -364.0, z: -690.2, heading: 1.08 + Math.PI / 2 };
const rssOf = (pid) => { try { return +/VmRSS:\s+(\d+)/.exec(fs.readFileSync('/proc/' + pid + '/status', 'utf8'))[1] / 1024; } catch { return 0; } };
const tree = (root) => { const out = []; const walk = (p) => { let kids = []; try { kids = execSync('pgrep -P ' + p).toString().trim().split('\n').filter(Boolean).map(Number); } catch {} for (const k of kids) { out.push(k); walk(k); } }; walk(root); return out; };
const cmd = (pid) => { try { return fs.readFileSync('/proc/' + pid + '/cmdline', 'utf8'); } catch { return ''; } };
for (let run = 0; run < N; run++) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
  const bpid = browser.process?.()?.pid;
  const ctx = await browser.newContext({ ...devices['iPhone 15 Pro'] });
  if (WHERE === 'nest') await ctx.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('ubcsim.spot', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); } }, NEST_SPOT);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const cdp = await ctx.newCDPSession(page);
  let peak = 0, rssAtBoot = 0;
  const renderers = () => { try { return execSync('pgrep -f -- --type=renderer').toString().trim().split('\n').filter(Boolean).map(Number); } catch { return []; } };
  const timer = setInterval(() => { const r = renderers().reduce((a, p) => Math.max(a, rssOf(p)), 0); peak = Math.max(peak, r); }, 250);
  const q = '?perf=boot&quality=low' + (TIER === 'lean' ? '&lean=1' : '') + (VARIANT === 'nestout' ? '&nestout' : '') + (WHERE === 'nest' ? '&autostart' : '');
  const t0 = Date.now();
  await page.goto(URL0 + '/' + q, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => !!document.querySelector('#shell input:not([disabled])') && document.documentElement.dataset.boot === 'name', null, { timeout: 60000 }).then(async () => { await page.fill('#shell input', 'Bench ' + run); await page.evaluate(() => document.getElementById('shell').requestSubmit()); }).catch(() => {});
  const boot = await page.waitForFunction(() => window.ubcPerf?.boot, null, { timeout: 600000, polling: 500 }).then((h) => h.jsonValue());
  rssAtBoot = renderers().reduce((a, p) => Math.max(a, rssOf(p)), 0);
  const rec = { variant: VARIANT, tier: TIER, where: WHERE, run, bootWall: Date.now() - t0, heapMB: boot.heapMB?.used, gpuMB: boot.gpuMB && { b: boot.gpuMB.buffers, t: boot.gpuMB.textures, rt: boot.gpuMB.renderTargets }, programs: boot.scene?.programs, scene: boot.scene && { tris: boot.scene.tris, geometries: boot.scene.geometries, textures: boot.scene.textures, meshes: boot.scene.meshes }, steps: boot.steps, totals: boot.totals ?? null, rssAtBoot: Math.round(rssAtBoot) };
  if (WHERE === 'nest') {
    // Play is up (autostart). Wait for the Nest to open (main) or the same time (nestout), then settle and sample.
    const t1 = Date.now();
    // On SwiftShader the page runs a few frames a second, so the Nest's 0.75 ms-a-frame build would take minutes: finish
    // the build at once (pump(Infinity)); staging and showing then run through the game's own frames.
    if (VARIANT === 'main') await page.waitForFunction(() => { const i = window.ubcPerf.live.interiors; if (i.pending?.e.id === 426 && i.pending.build) { i.pump(Infinity); return true; } return [...i.open.values()].some((st) => st.e.id === 426); }, null, { timeout: 60000, polling: 250 }).catch(() => {});
    const opened = VARIANT === 'nestout' ? null : await page.waitForFunction(() => { const i = window.ubcPerf?.live?.interiors; if (!i) return false; if (i.pending?.wait) i.stage(1 << 30); return [...i.open.values()].some((st) => st.e.id === 426) && !i.pending ? 'open' : false; }, null, { timeout: 180000, polling: 250 }).then(() => Date.now() - t1).catch(() => null);
    if (VARIANT === 'main' && opened == null) errors.push('nest never opened');
    await page.waitForTimeout(VARIANT === "main" ? 5000 : 7300);
    const live = await page.evaluate(() => { const L = window.ubcPerf.live, i = L.interiors, r = L.renderer; const g = window.ubcPerf.gpuBytes(); return { heapMB: Math.round(performance.memory.usedJSHeapSize / 1048576), gpu: { b: g.buffers, t: g.textures, rt: g.renderTargets }, programs: r.info.programs.length, geometries: r.info.memory.geometries, textures: r.info.memory.textures, open: [...i.open.values()].map((st) => st.e.id + ':' + st.e.name), kept: [...i.kept.keys()], pos: [L.P.pos.x, L.P.pos.z].map(Math.round) }; });
    const hu = await cdp.send('Runtime.getHeapUsage').catch(() => null);
    await cdp.send('HeapProfiler.collectGarbage').catch(() => {});
    const gc = await page.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1048576));
    Object.assign(rec, { openedMs: opened, live, liveGcHeapMB: gc, rssLive: Math.round(renderers().reduce((a, p) => Math.max(a, rssOf(p)), 0)) });
  }
  clearInterval(timer);
  rec.rssPeak = Math.round(peak);
  rec.errors = errors.slice(0, 5);
  fs.appendFileSync(OUT, JSON.stringify(rec) + '\n');
  console.log(JSON.stringify({ v: VARIANT, tier: TIER, where: WHERE, run, heap: rec.heapMB, gpu: rec.gpuMB, prog: rec.programs, live: rec.live && { heap: rec.live.heapMB, gpu: rec.live.gpu, prog: rec.live.programs, open: rec.live.open }, gcHeap: rec.liveGcHeapMB, rssPeak: rec.rssPeak, err: rec.errors.length }));
  await browser.close();
}
