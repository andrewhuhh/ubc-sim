// Spike harness (AGA-445): frame cost inside the Nest in the main world (campus drawn), phone profile, for comparison
// with the realm fixture. Boots at the Nest (PIN_RELEASE=1 wrangler dev), opens the Nest, stands the player at three
// inside vantages and samples frames through quality.begin/end (as bootperf's bench does): rAF gaps, frame CPU, GPU
// timer, draws and triangles. --hide also hides the campus (world.group) for an interior-only frame in the main page.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire('/workspace/ubc-sim/package.json');
const { chromium, devices } = require('playwright');
const args = process.argv.slice(2), opt = (k, d) => (args.includes('--' + k) ? args[args.indexOf('--' + k) + 1] : d);
const N = +opt('n', 3), PROFILE = opt('profile', 'phone'), CPU = +opt('cpu', 1), OUT = opt('out', '/home/user/.capy/work/realm/inworld.jsonl');
const NEST_SPOT = { x: -364.0, z: -690.2, heading: 2.65 };
const VANTAGES = [['agora', 0, 14, 1, 200, 4], ['hall', 52, -14, 2, 160, 2], ['lower', -10, -6, 0, 20, 2]];
for (let run = 0; run < N; run++) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] });
  const ctx = await browser.newContext(PROFILE === 'phone' ? { ...devices['iPhone 15 Pro'] } : { viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('ubcsim.spot', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); } }, NEST_SPOT);
  const page = await ctx.newPage();
  await page.goto('http://127.0.0.1:8787/?perf=boot&quality=low&autostart&time=12&weather=clear', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!document.querySelector('#shell input:not([disabled])') && document.documentElement.dataset.boot === 'name', null, { timeout: 60000 }).then(async () => { await page.fill('#shell input', 'Bench'); await page.evaluate(() => document.getElementById('shell').requestSubmit()); });
  await page.waitForFunction(() => window.ubcPerf?.boot, null, { timeout: 600000, polling: 500 });
  await page.waitForFunction(() => { const i = window.ubcPerf.live.interiors; if (i.pending?.e.id === 426 && i.pending.build) i.pump(Infinity); if (i.pending?.wait) i.stage(1 << 30); return [...i.open.values()].some((st) => st.e.id === 426); }, null, { timeout: 180000, polling: 250 });
  if (CPU > 1) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: CPU });
  const rows = [];
  for (const hide of [false, true]) for (const v of VANTAGES) {
    const r = await page.evaluate(async ([v, hide]) => {
      const L = window.ubcPerf.live, i = L.interiors, st = [...i.open.values()].find((s) => s.e.id === 426), room = st.room;
      const [, s, t, lv, yaw] = v, c = room.c, n = room.n, x = room.o.x + s * c - t * n, z = room.o.z + s * n + t * c;
      L.world.group.visible = !hide;
      const P = L.P, q = L.quality, gl = L.renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      const place = () => { P.pos.set(x, room.y + room.ly(lv) + 0.05, z); P.vel.set(0, 0, 0); P.heading = -((yaw * Math.PI) / 180) - room.o.a + Math.PI / 2; };
      place();
      const begin = q.begin, end = q.end, br = q.beforeRender, cam = L.camera, a = (yaw * Math.PI) / 180, ey = room.y + room.ly(lv) + 1.6, lx = x + (Math.cos(a) * c - Math.sin(a) * n), lz = z + (Math.cos(a) * n + Math.sin(a) * c);
      q.beforeRender = function () { cam.position.set(x, ey, z); cam.lookAt(lx, ey - 0.07, lz); cam.updateMatrixWorld(); return br.call(this); };
      const gaps = [], cpu = [], gpu = [], pending = [];
      let prev = 0, t0 = 0, query = null, on = false, calls = 0, tris = 0;
      q.begin = function (now) { place(); if (on && prev) gaps.push(now - prev); prev = now; t0 = performance.now(); if (ext && on && !query) { query = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, query); } return begin.call(this, now); };
      q.end = function () { const r = end.call(this); if (on) { cpu.push(performance.now() - t0); calls = L.renderer.info.render.calls; tris = L.renderer.info.render.triangles; } if (query) { gl.endQuery(ext.TIME_ELAPSED_EXT); pending.push(query); query = null; } while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) { const qq = pending.shift(); if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) gpu.push(gl.getQueryParameter(qq, gl.QUERY_RESULT) / 1e6); } return r; };
      await new Promise((d) => setTimeout(d, 4000));
      on = true;
      await new Promise((d) => setTimeout(d, 8000));
      on = false;
      Object.assign(q, { begin, end, beforeRender: br });
      const pct = (a, k) => (a.length ? Math.round([...a].sort((x, y) => x - y)[Math.floor(k * (a.length - 1))] * 10) / 10 : null);
      return { inside: i.inside?.id ?? null, frames: gaps.length, frame: [pct(gaps, 0.5), pct(gaps, 0.95)], cpu: [pct(cpu, 0.5), pct(cpu, 0.95)], gpu: [pct(gpu, 0.5), pct(gpu, 0.95)], calls, tris, programs: L.renderer.info.programs.length };
    }, [v, hide]);
    rows.push({ at: v[0], campus: !hide, ...r });
  }
  const rec = { run, profile: PROFILE, cpu: CPU, rows };
  fs.appendFileSync(OUT, JSON.stringify(rec) + '\n');
  console.log(JSON.stringify(rec));
  await browser.close();
}
