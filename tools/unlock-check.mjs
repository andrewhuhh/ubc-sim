// Unlock check (docs/STREAMING.md, After unlock): once play unlocks the world streams without
// fetching, decoding or compiling anything, no world update takes more than LIMIT_MS of the main thread in a frame, and
// a frame's GPU uploads stay under UPLOAD_MAX. Runs in Node (tools/browserish.mjs), no page and no full-map load: the
// real boot chain and buildWorld, the interiors, three.js's WebGLRenderer on a context that draws nothing
// (tools/stubgl.mjs), the first window settled and warmed as main.js does (precompile, warmLate), then a scripted walk
// at driving speed (two teleports, a stop at the Ladner Clock Tower) with each frame's world update, interiors update
// and render. After unlock it fails on fetch, Cache Storage, Worker, WebAssembly compiles, DecompressionStream,
// createImageBitmap, gl.compileShader or gl.linkProgram; on a frame whose world.update or interiors.update takes more
// than LIMIT_MS of wall time less the garbage collection inside it; or on a frame that uploads more than UPLOAD_MAX
// bytes of buffers and textures.
// Each slow frame is listed with what else happened inside it: garbage collection, the main thread losing the CPU to
// another thread or process (nonvoluntary context switches), the thread waiting (voluntary ones) and major page faults.
// When only frame times fail the tier runs once more under V8's sampling profiler and both passes are printed: the
// second pass lists each slow frame's time on and off the CPU (samples every SAMPLE_US) and the function it was in,
// and fails only on a frame with more than LIMIT_MS of work on the CPU (GC aside), since time off it is not the world's.
// node tools/unlock-check.mjs [--report] [--tier low]   every tier in TIERS; --report lists the worst frames
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TIERS = ['low', 'lean', 'medium', 'high'], LIMIT_MS = 4, UPLOAD_MAX = 1 << 20, TIMING = 2, SAMPLE_US = 250;
const args = process.argv.slice(2), REPORT = args.includes('--report');
const TIER = process.env.UNLOCK_TIER;
if (!TIER) {
  const only = args.includes('--tier') ? [args[args.indexOf('--tier') + 1]] : TIERS;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unlock-'));
  let failed = 0;
  const run = (tier, pass) => {
    const out = path.join(dir, tier + '-' + pass + '.json');
    let code = 0;
    try {
      execFileSync(process.execPath, [fileURLToPath(import.meta.url), ...args], { stdio: 'inherit', env: { ...process.env, UNLOCK_TIER: tier, UNLOCK_OUT: out, UNLOCK_PROFILE: pass === 2 ? '1' : '' } });
    } catch (e) {
      code = e.status || 1;
    }
    return { code, ...(fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : { slow: [] }) };
  };
  for (const tier of only) {
    const first = run(tier, 1);
    let code = first.code;
    if (code === TIMING) {
      console.log('unlock ' + tier + ': first pass failed on frame times only; running it again under the sampling profiler');
      const second = run(tier, 2);
      for (const f of first.slow) {
        const ms = Math.max(0, ...(second[f.what] || []).slice(Math.max(0, f.i - 2), f.i + 3));
        console.log('  first pass frame ' + f.i + ' ' + f.what + ' ' + f.ms.toFixed(1) + ' ms (' + f.cause + '); second pass at that point ' + ms.toFixed(1) + ' ms');
      }
      code = second.code;
      console.log('unlock ' + tier + ': first pass failed on frame times, second pass ' + (code ? 'failed' : 'passed'));
    }
    if (code) failed++;
  }
  fs.rmSync(dir, { recursive: true, force: true });
  process.exit(failed ? 1 : 0);
}

await import('./browserish.mjs');
const { stubGL } = await import('./stubgl.mjs');
const { PerformanceObserver } = await import('node:perf_hooks');
location.search = TIER === 'lean' ? '?quality=low&lean=1' : '?quality=' + TIER;

const unlocked = { on: false, events: new Map() };
const where = () => (new Error().stack.split('\n').slice(3).find((l) => l.includes('/src/')) || '').trim().replace(/.*\/src\//, 'src/').replace(/\)$/, '');
const trap = (what) => {
  if (!unlocked.on) return;
  const k = what + ' at ' + where();
  unlocked.events.set(k, (unlocked.events.get(k) || 0) + 1);
};
const wrapFn = (obj, key, what = key) => {
  const f = obj[key];
  if (typeof f !== 'function') return;
  obj[key] = function (...a) {
    trap(what);
    return f.apply(this, a);
  };
};
const wrapClass = (key) => {
  const C = globalThis[key];
  globalThis[key] = C
    ? class extends C {
      constructor(...a) {
        trap(key);
        super(...a);
      }
    }
    : class {
      constructor() {
        trap(key);
        throw new Error(key + ' is not available');
      }
    };
};
wrapFn(globalThis, 'fetch');
for (const k of ['compile', 'instantiate', 'compileStreaming', 'instantiateStreaming']) wrapFn(WebAssembly, k, 'WebAssembly.' + k);
for (const k of ['Worker', 'SharedWorker', 'DecompressionStream']) wrapClass(k);
globalThis.createImageBitmap = async () => {
  trap('createImageBitmap');
  throw new Error('no createImageBitmap');
};
globalThis.caches = {
  open: async () => {
    trap('Cache Storage');
    return { match: async () => undefined, put: async () => {}, keys: async () => [], delete: async () => false };
  },
};

const THREE = await import('three');
const S = (p) => import('../src/' + p);
const { loadTerrain, heightAt } = await S('world/terrain.js');
const { plantRealTrees } = await S('world/vegetation.js');
const { prepareFarm } = await S('activities/farm/farm.js');
const { prepareArchery } = await S('activities/clubs/clubdata.js');
const { keepClear } = await S('world/clear.js');
const { stormKeep } = await S('activities/rec/stormrules.js');
const { nearLine, raceKeep } = await S('activities/races/racerules.js');
const { buildWorld } = await S('world/world.js');
const { district } = await S('core/district.js');
const { loadWorldData } = await S('world/tileload.js');
const { loadChunkIndex } = await S('world/chunks.js');
const { Physics } = await S('world/physics.js');
const { Interiors } = await S('interiors/interiors.js');
const { drawnColliders } = await S('world/drawn.js');
const { useStorefronts } = await S('interiors/types/shops.js');
const { precompile, warmLate } = await S('core/perf.js');
const { paintSettled } = await S('world/painttiles.js');
const { QUALITY } = await S('core/quality.js');

const { gl, canvas, bytes } = stubGL();
for (const k of ['compileShader', 'linkProgram']) wrapFn(gl, k, 'gl.' + k);
const renderer = new THREE.WebGLRenderer({ canvas, context: gl });
renderer.shadowMap.enabled = !!QUALITY.shadows;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 7000);
const sun = new THREE.DirectionalLight();
sun.castShadow = !!QUALITY.shadows;
scene.add(sun, sun.target, new THREE.HemisphereLight());

const t0 = performance.now();
const [[data, lots]] = await Promise.all([loadWorldData(district), loadTerrain(district.terrain), loadChunkIndex(district)]);
data.lots = lots;
plantRealTrees(data, nearLine);
prepareArchery(data);
prepareFarm(data);
keepClear([...stormKeep(), ...raceKeep()]);
const world = await buildWorld(data, renderer);
scene.add(world.group);
const physics = new Physics(data);
for (const run = drawnColliders(world.drawn, physics); !run.next().done;);
useStorefronts(world.storefronts);
const interiors = new Interiors(data, world, physics, scene);

// Time inside the streaming entry points that can be reached from here, listed with a slow frame.
const lap = {};
const timed = (obj, key, name) => {
  const f = obj[key];
  lap[name] = 0;
  obj[key] = function (...a) {
    const t = performance.now();
    try {
      return f.apply(this, a);
    } finally {
      lap[name] += performance.now() - t;
    }
  };
};
// --report: which code set needsUpdate on the attributes and textures a frame uploads (the first caller in src/).
const touched = new Set();
if (REPORT) {
  for (const C of [THREE.BufferAttribute.prototype, THREE.InterleavedBuffer.prototype, THREE.Texture.prototype]) {
    const d = Object.getOwnPropertyDescriptor(C, 'needsUpdate');
    Object.defineProperty(C, 'needsUpdate', {
      set(v) {
        if (unlocked.on) {
          this.who ??= where();
          touched.add(this.who);
        }
        d.set.call(this, v);
      },
      configurable: true,
    });
  }
  const setAttribute = THREE.BufferGeometry.prototype.setAttribute;
  THREE.BufferGeometry.prototype.setAttribute = function (name, a) {
    a.made ??= where();
    return setAttribute.call(this, name, a);
  };
  THREE.BufferAttribute.prototype.onUploadCallback = function () {
    if (unlocked.on) touched.add('new ' + (this.made || '?'));
  };
}
timed((await S('world/tiles.js')).TileLayer.prototype, 'update', 'ground tiles');
timed((await S('world/nearcover.js')).NearCover.prototype, 'update', 'near cover');
timed(world.buildings, 'update', 'near buildings');
for (const k of ['refresh', 'pump', 'openEntry']) timed(interiors, k, 'interiors.' + k);

// Points to drive through; null teleports to the next point; 'stop' stands still for STOP_S.
const ROUTE = [[0, 0], [700, -300], [300, -1200], null, [-900, -1500], [-668.8, -778.4], 'stop', [-200, 400], null, [1100, 1400], [600, 900]];
const SPEED = 24, STOP_S = 4;
const focus = new THREE.Vector3();
let yaw = 0, n = 0;
const place = (x, z) => {
  focus.set(x, heightAt(x, z), z);
  yaw += 0.05;
  camera.position.set(x, focus.y + 1.7, z);
  camera.lookAt(x + Math.sin(yaw), focus.y + 1.6, z + Math.cos(yaw));
  sun.position.set(x + 100, focus.y + 200, z + 50);
  sun.target.position.copy(focus);
};
const sent = () => {
  let s = 0;
  for (const v of bytes.values()) s += v;
  return s;
};
// What the main thread went through apart from running: [voluntary context switches (it waited), nonvoluntary ones
// (another thread or process took the CPU), major page faults]. Linux only; elsewhere a slow frame lists GC alone.
const status = (() => {
  try {
    return fs.openSync('/proc/thread-self/status', 'r');
  } catch {
    return null;
  }
})();
const statusBuf = Buffer.alloc(4096);
const sched = () => {
  if (status === null) return [0, 0, 0];
  const text = statusBuf.toString('latin1', 0, fs.readSync(status, statusBuf, 0, statusBuf.length, 0));
  return [+/^voluntary_ctxt_switches:\s+(\d+)/m.exec(text)[1], +/^nonvoluntary_ctxt_switches:\s+(\d+)/m.exec(text)[1], process.resourceUsage().majorPageFault];
};
const since = (a, b) => b.map((v, k) => v - a[k]);
const compiledBy = new Map();
const frame = () => {
  for (const k in lap) lap[k] = 0;
  touched.clear();
  const s0 = sched(), w0 = performance.now();
  world.update(1 / 60, w0 / 1000, 12, focus, 'clear', 'clear');
  const w1 = performance.now(), s1 = sched(), i0 = performance.now();
  interiors.update(1 / 60, focus, 0);
  const w2 = performance.now(), s2 = sched(), b0 = sent(), p0 = renderer.info.programs.length;
  renderer.render(scene, camera);
  if (unlocked.on && renderer.info.programs.length > p0) {
    const fresh = new Set(renderer.info.programs.slice(p0));
    scene.traverse((o) => {
      for (const m of [o.material, o.customDepthMaterial, o.customDistanceMaterial].flat().filter(Boolean)) {
        const pr = renderer.properties.get(m).programs;
        for (const p of pr?.values() || []) if (fresh.has(p)) compiledBy.set(p, (o.name || o.parent?.name || o.type) + ' (' + (m.name || m.type) + ') at frame ' + (n + 1));
      }
    });
  }
  return { n: ++n, at: [focus.x, focus.z], world: w1 - w0, worldAt: [w0, w1], worldSched: since(s0, s1), interiors: w2 - i0, interiorsAt: [i0, w2], interiorsSched: since(s1, s2), up: sent() - b0, laps: { ...lap }, who: REPORT ? [...touched] : null };
};

place(...ROUTE[0]);
let settled = false;
paintSettled().then(() => { settled = true; });
for (let i = 0; i < 3000 && !settled; i++) {
  frame();
  await new Promise((r) => setTimeout(r, 0));
}
for (let i = 0; i < 60; i++) frame();
await precompile(renderer, scene, camera, { shadows: !!QUALITY.shadows, target: null, materials: interiors.materials });
await warmLate(renderer, scene, camera, { shadows: !!QUALITY.shadows });
const bootMs = performance.now() - t0;
const warmed = new Set(renderer.info.programs);

const PROFILE = !!process.env.UNLOCK_PROFILE;
const session = PROFILE ? new (await import('node:inspector/promises')).Session() : null;
if (session) {
  session.connect();
  await session.post('Profiler.enable');
  await session.post('Profiler.setSamplingInterval', { interval: SAMPLE_US });
  await session.post('Profiler.start');
}
const gc = [];
new PerformanceObserver((list) => gc.push(...list.getEntries().map((e) => [e.startTime, e.startTime + e.duration]))).observe({ entryTypes: ['gc'] });
unlocked.on = true;
const frames = [];
for (let r = 1, from = ROUTE[0]; r < ROUTE.length; r++) {
  const to = ROUTE[r];
  if (to === 'stop') {
    for (let i = 0; i < STOP_S * 60; i++) frames.push(frame());
  } else if (to === null) {
    from = ROUTE[++r];
    place(...from);
    frames.push({ ...frame(), jump: true });
  } else {
    const steps = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / (SPEED / 60));
    for (let i = 1; i <= steps; i++) {
      place(from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps);
      frames.push(frame());
    }
    from = to;
  }
}
for (let i = 0; i < 120; i++) frames.push(frame());
unlocked.on = false;
const profile = session && (await session.post('Profiler.stop')).profile;
await new Promise((r) => setTimeout(r, 50));

const gcIn = ([s, e]) => gc.reduce((t, [a, b]) => t + Math.max(0, Math.min(e, b) - Math.max(s, a)), 0);
const spot = (f) => '(' + f.at.map((v) => v.toFixed(0)).join(', ') + ')';
const compiled = renderer.info.programs.filter((p) => !warmed.has(p)).map((p) => 'a program for ' + (compiledBy.get(p) || p.name || 'an object no longer in the scene'));
const fails = [...compiled.map((p) => 'after unlock: compiled ' + p), ...[...unlocked.events].map(([e, k]) => 'after unlock: ' + e + (k > 1 ? ' (' + k + ' times)' : ''))];
const hard = fails.length, slow = [], offCpu = [];
// Why a slow world or interiors update was slow: what else happened inside it, and where the timed entry points spent it.
const cause = (f, what, gcMs) => {
  const [waited, lost, faults] = f[what + 'Sched'];
  const parts = [lost && 'lost the CPU ' + lost + 'x to another thread or process', waited && 'waited ' + waited + 'x', faults && faults + ' major page faults', gcMs >= 0.1 && 'GC ' + gcMs.toFixed(1) + ' ms (not counted)'].filter(Boolean);
  const laps = Object.entries(f.laps).filter(([k, v]) => v >= 0.5 && k.startsWith('interiors') === (what === 'interiors')).map(([k, v]) => k + ' ' + v.toFixed(1) + ' ms');
  return (parts.length ? parts.join(', ') : 'no GC, CPU loss, wait or page fault inside it') + (laps.length ? '; in ' + laps.join(', ') : '');
};
// Under the profiler: the samples taken inside [start, end] (performance.now ms), so the time on the CPU, the GC in it
// and the function in src/ most of it ran in. Time with no samples the thread spent off the CPU.
const sampled = (() => {
  if (!profile) return null;
  const nodes = new Map(profile.nodes.map((n) => [n.id, n])), up = new Map();
  for (const n of profile.nodes) for (const c of n.children || []) up.set(c, n.id);
  const off = Number(process.hrtime.bigint()) / 1e6 - performance.now(), at = [];
  let t = profile.startTime;
  profile.samples.forEach((id, k) => at.push([(t += profile.timeDeltas[k]) / 1000 - off, id]));
  const inSrc = (id) => {
    for (let q = id; q !== undefined; q = up.get(q)) {
      const c = nodes.get(q).callFrame;
      if (c.url.includes('/src/')) return (c.functionName || 'a function') + ' (' + c.url.replace(/.*\/src\//, 'src/') + ':' + (c.lineNumber + 1) + ')';
    }
    return nodes.get(id).callFrame.functionName || 'V8';
  };
  return ([start, end]) => {
    let n = 0, gcN = 0;
    const where = new Map();
    for (const [ts, id] of at) {
      if (ts < start || ts > end) continue;
      const name = nodes.get(id).callFrame.functionName;
      if (name === '(idle)') continue;
      n++;
      if (name === '(garbage collector)') gcN++;
      else where.set(inSrc(id), (where.get(inSrc(id)) || 0) + 1);
    }
    const top = [...where].sort((a, b) => b[1] - a[1])[0];
    const cpu = Math.min(end - start, (n * SAMPLE_US) / 1000), gcCpu = (gcN * SAMPLE_US) / 1000;
    return { work: cpu - gcCpu, text: 'on the CPU about ' + cpu.toFixed(1) + ' ms' + (gcN ? ' (GC ' + gcCpu.toFixed(1) + ' ms)' : '') + ', off it about ' + Math.max(0, end - start - cpu).toFixed(1) + ' ms' + (top ? '; mostly in ' + top[0] : '') };
  };
})();
frames.forEach((f, i) => {
  for (const what of ['world', 'interiors']) {
    const gcMs = gcIn(f[what + 'At']);
    f[what] = Math.max(0, f[what] - gcMs);
    if (f[what] <= LIMIT_MS) continue;
    const s = sampled?.(f[what + 'At']), why = cause(f, what, gcMs) + (s ? '; ' + s.text : '');
    slow.push({ i, what, ms: f[what], cause: why });
    const line = 'frame ' + f.n + ' at ' + spot(f) + (f.jump ? ', landing from a teleport' : '') + ': ' + what + '.update took ' + f[what].toFixed(1) + ' ms (' + why + ')';
    if (s && s.work <= LIMIT_MS) offCpu.push(line);
    else fails.push(line);
  }
});
if (process.env.UNLOCK_OUT) fs.writeFileSync(process.env.UNLOCK_OUT, JSON.stringify({ slow, world: frames.map((f) => +f.world.toFixed(2)), interiors: frames.map((f) => +f.interiors.toFixed(2)) }));
fails.splice(hard, 0, ...frames.filter((f) => f.up > UPLOAD_MAX).map((f) => 'frame ' + f.n + ' at ' + spot(f) + ': uploaded ' + (f.up / 1024).toFixed(0) + ' KB'));
const timingOnly = fails.length && fails.every((f) => / took /.test(f));
const worst = (k) => Math.max(...frames.map((f) => f[k]));
const summary = TIER + ': ' + frames.length + ' frames after a ' + (bootMs / 1000).toFixed(1) + ' s boot; worst world.update ' + worst('world').toFixed(1) + ' ms, interiors.update ' + worst('interiors').toFixed(1) + ' ms, upload ' + (worst('up') / 1024).toFixed(0) + ' KB';
if (REPORT) {
  const seen = new Map();
  for (const f of frames) for (const w of f.who) seen.set(w, (seen.get(w) || 0) + 1);
  for (const f of frames) f.who = f.who.filter((w) => seen.get(w) < frames.length / 5);
  if (process.env.UNLOCK_DUMP) fs.writeFileSync(process.env.UNLOCK_DUMP, JSON.stringify(frames));
  for (const k of ['world', 'interiors', 'up']) {
    console.log('worst ' + k + ':');
    for (const f of [...frames].sort((a, b) => b[k] - a[k]).slice(0, 8)) console.log('  frame ' + f.n + ' ' + spot(f) + ': world ' + f.world.toFixed(2) + ' ms, interiors ' + f.interiors.toFixed(2) + ' ms, ' + (f.up / 1024).toFixed(0) + ' KB  ' + Object.entries(f.laps).filter(([, v]) => v > 0.2).map(([k, v]) => k + ' ' + v.toFixed(1)).join(', ') + (k === 'up' ? '  updated by ' + f.who.join(', ') : ''));
  }
  const pct = (k) => {
    const a = frames.map((f) => f[k]).sort((x, y) => x - y);
    return [0.5, 0.9, 0.99].map((q) => a[Math.floor(q * (a.length - 1))].toFixed(2)).join(' / ');
  };
  console.log('p50 / p90 / p99: world ' + pct('world') + ' ms, interiors ' + pct('interiors') + ' ms, upload ' + pct('up') + ' B');
}
if (fails.length) {
  console.log('unlock ' + summary);
  for (const f of fails.slice(0, 30)) console.log('  ' + f);
  if (fails.length > 30) console.log('  ... and ' + (fails.length - 30) + ' more');
  for (const f of offCpu) console.log('  off the CPU, not failed: ' + f);
  process.exit(timingOnly ? TIMING : 1);
}
console.log('unlock ok: ' + summary);
for (const f of offCpu) console.log('  off the CPU, not failed: ' + f);
process.exit(0);
