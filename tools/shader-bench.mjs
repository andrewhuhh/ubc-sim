// Isolated shader link benchmark (no map): compiles, links and first-draws a recorded set of WebGL programs in a fresh
// headless Chromium on the chosen ANGLE backend, so a change's link and first-draw cost can be compared before and after
// on the same machine. The sets come from boot-test --programs (every program a boot links, in link order).
// node tools/shader-bench.mjs <set.json[.gz]> [...] [--angle d3d11|swiftshader|metal|gl] [--runs 3] [--mode serial|parallel] [--out result.json] [--top 15]
//   serial: each program is linked and drawn on its own, so its link and first-draw times are its own.
//   parallel: every program is linked at once and polled through KHR_parallel_shader_compile, then drawn, like the warm-up.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : def; };
const ANGLE = opt('angle', 'swiftshader'), RUNS = +opt('runs', 3), MODE = opt('mode', 'serial'), TOP = +opt('top', 15), OUT = opt('out');
const sets = args.filter((a, i) => !a.startsWith('--') && !(args[i - 1] || '').startsWith('--'));
if (!sets.length) {
  console.error('usage: node tools/shader-bench.mjs <set.json[.gz]> [...] [--angle d3d11] [--runs 3] [--mode serial|parallel] [--out file] [--top 15]');
  process.exit(2);
}
const load = (f) => {
  const buf = fs.readFileSync(f);
  return JSON.parse((f.endsWith('.gz') ? zlib.gunzipSync(buf) : buf).toString()).map((p) => ({ vs: p.vs, fs: p.fs }));
};
const programs = sets.map(load);

/** Runs in the page: links and draws every program, returns per-program times in ms. */
async function bench({ list, mode }) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  document.body.append(canvas);
  const gl = canvas.getContext('webgl2', { antialias: false });
  const par = gl.getExtension('KHR_parallel_shader_compile'), half = gl.getExtension('EXT_color_buffer_float');
  const fb = gl.createFramebuffer(), color = gl.createTexture(), depth = gl.createRenderbuffer();
  gl.bindTexture(gl.TEXTURE_2D, color);
  gl.texStorage2D(gl.TEXTURE_2D, 1, half ? gl.RGBA16F : gl.RGBA8, 64, 64);
  gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, 64, 64);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
  gl.viewport(0, 0, 64, 64);
  const px = new Uint8Array(4), pxf = new Float32Array(4);
  const sync = () => (half ? gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, pxf) : gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px));
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(64), gl.STATIC_DRAW);
  sync();
  const make = (p) => {
    const prog = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, p.vs], [gl.FRAGMENT_SHADER, p.fs]]) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, text);
      gl.compileShader(sh);
      gl.attachShader(prog, sh);
    }
    gl.linkProgram(prog);
    return prog;
  };
  const draw = (prog) => {
    gl.useProgram(prog);
    const n = gl.getProgramParameter(prog, gl.ACTIVE_ATTRIBUTES);
    for (let i = 0; i < 16; i++) gl.disableVertexAttribArray(i);
    for (let i = 0; i < n; i++) {
      const a = gl.getActiveAttrib(prog, i), loc = gl.getAttribLocation(prog, a.name);
      if (loc < 0 || a.type === gl.INT || a.type === gl.UNSIGNED_INT || /INT_VEC/.test(String(a.type))) continue;
      const size = { [gl.FLOAT]: 1, [gl.FLOAT_VEC2]: 2, [gl.FLOAT_VEC3]: 3, [gl.FLOAT_VEC4]: 4 }[a.type];
      if (!size) continue;
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const out = [];
  const now = () => performance.now();
  if (mode === 'serial') {
    for (const p of list) {
      const t0 = now(), prog = make(p), ok = gl.getProgramParameter(prog, gl.LINK_STATUS), t1 = now();
      if (ok) {
        draw(prog);
        sync();
      }
      out.push({ link: t1 - t0, draw: ok ? now() - t1 : 0, ok });
    }
    return { out, par: !!par };
  }
  const t0 = now(), progs = list.map(make);
  const left = new Set(progs);
  await new Promise((done) => {
    const poll = () => {
      for (const p of left) if (!par || gl.getProgramParameter(p, par.COMPLETION_STATUS_KHR)) left.delete(p);
      left.size ? setTimeout(poll, 2) : done();
    };
    poll();
  });
  const t1 = now(), oks = progs.map((p) => gl.getProgramParameter(p, gl.LINK_STATUS));
  for (let i = 0; i < progs.length; i++) {
    const s = now();
    if (oks[i]) {
      draw(progs[i]);
      sync();
    }
    out.push({ link: 0, draw: now() - s, ok: oks[i] });
  }
  return { out, par: !!par, linkAll: t1 - t0, drawAll: now() - t1 };
}

const flags = ['--use-gl=angle', '--use-angle=' + ANGLE, ...(ANGLE === 'swiftshader' ? ['--enable-unsafe-swiftshader'] : []), '--ignore-gpu-blocklist', '--disable-gpu-shader-disk-cache', '--disable-gpu-program-cache'];
const results = sets.map(() => []);
let renderer = '';
for (let run = 0; run < RUNS; run++) {
  for (let s = 0; s < sets.length; s++) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shader-bench-'));
    const context = await chromium.launchPersistentContext(dir, { args: flags });
    const page = await context.newPage();
    await page.setContent('<!doctype html><body></body>');
    renderer ||= await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2'), e = gl.getExtension('WEBGL_debug_renderer_info');
      return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    });
    const r = await page.evaluate(bench, { list: programs[s], mode: MODE });
    results[s].push(r);
    await context.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const med = (v) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];
const pct = (v, p) => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * p))];
const ms = (v) => Math.round(v);
const name = (p) => (/#define SHADER_NAME (\S+)/.exec(p.vs) || [])[1] || '';
const defs = (p) => [...new Set([...(p.vs + '\n' + p.fs).matchAll(/^#define (USE_\w+|SHADOWMAP_TYPE_\w+|STANDARD|PHYSICAL|FLAT_SHADED|DOUBLE_SIDED|FLIP_SIDED|OPAQUE|ALPHATEST)\b/gm)].map((m) => m[1]))].join(' ');
console.log('renderer: ' + renderer + ', mode ' + MODE + ', ' + RUNS + ' runs (median per program across runs)');
const summary = sets.map((f, s) => {
  const rs = results[s], n = programs[s].length;
  const link = programs[s].map((_, i) => med(rs.map((r) => r.out[i].link))), draw = programs[s].map((_, i) => med(rs.map((r) => r.out[i].draw)));
  const sum = (v) => v.reduce((a, b) => a + b, 0);
  const row = {
    set: f, programs: n, failed: rs[0].out.filter((o) => !o.ok).length, par: rs[0].par,
    link: ms(sum(link)), draw: ms(sum(draw)), linkP50: +pct(link, 0.5).toFixed(1), linkP90: +pct(link, 0.9).toFixed(1), drawP50: +pct(draw, 0.5).toFixed(1), drawP90: +pct(draw, 0.9).toFixed(1),
    runs: rs.map((r) => (MODE === 'serial' ? ms(sum(r.out.map((o) => o.link))) + '+' + ms(sum(r.out.map((o) => o.draw))) : ms(r.linkAll) + '+' + ms(r.drawAll))),
    ...(MODE === 'parallel' ? { linkAll: ms(med(rs.map((r) => r.linkAll))), drawAll: ms(med(rs.map((r) => r.drawAll))) } : {}),
  };
  const top = programs[s].map((p, i) => ({ i, link: link[i], draw: draw[i], kb: Math.round((p.vs.length + p.fs.length) / 1024), name: name(p), defs: defs(p) })).sort((a, b) => b.link + b.draw - a.link - a.draw).slice(0, TOP);
  console.log('\n' + f + ': ' + n + ' programs (' + row.failed + ' failed), link ' + row.link + ' ms (p50/p90 ' + row.linkP50 + '/' + row.linkP90 + '), first draw ' + row.draw + ' ms (p50/p90 ' + row.drawP50 + '/' + row.drawP90 + ')' + (row.linkAll != null ? ', parallel link wall ' + row.linkAll + ' ms, draw wall ' + row.drawAll + ' ms' : '') + '; runs link+draw ' + row.runs.join(', '));
  for (const t of top) console.log('  #' + t.i + ' link ' + t.link.toFixed(0) + ' draw ' + t.draw.toFixed(0) + ' ms, ' + t.kb + ' KB ' + t.name + ' ' + t.defs);
  return { ...row, perProgram: link.map((l, i) => [+l.toFixed(1), +draw[i].toFixed(1)]) };
});
if (OUT) fs.writeFileSync(OUT, JSON.stringify({ renderer, mode: MODE, runs: RUNS, angle: ANGLE, summary }, null, 1));
