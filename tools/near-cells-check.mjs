// Near-cell pool check (buildings/buildings.js, buildings/nearpool.js): the near-building pools are allocated once at
// boot at NEAR_CAP (buildings/nearcap.js) vertices each, and streaming must never grow them, since a bigger buffer is a
// whole new upload mid-game. Builds every cell of the map on each quality tier and fails when a 6 x 6 block of cells
// (the most two neighbouring 5 x 5 windows hold while one is swapped for the other) needs more than NEAR_CAP in any
// pool. Also drives a NearPool through random reserve, write, show, release and zero steps and checks that it never
// draws a part before it is shown or freed space before it is zeroed, and that shown parts keep their data.
// node tools/near-cells-check.mjs           check
// node tools/near-cells-check.mjs --write   rewrite NEAR_CAP to the largest block plus 10%
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TIER = process.env.NEAR_CELLS_TIER;
await import('./browserish.mjs');

if (TIER) {
  location.search = '?quality=' + TIER;
  const S = (p) => import('../src/' + p);
  const { loadTerrain } = await S('world/terrain.js');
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
  const caps = { maxTextureSize: 4096, isWebGL2: true, getMaxAnisotropy: () => 4, getMaxPrecision: () => 'highp', maxSamples: 4 };
  const renderer = new Proxy({ capabilities: caps, extensions: { has: () => false, get: () => null }, info: { programs: [] }, getRenderTarget: () => null, getClearColor: (c) => c, getClearAlpha: () => 1, getPixelRatio: () => 1, getSize: (v) => v.set(1280, 720) }, { get: (t, k) => (k in t ? t[k] : () => {}) });
  const [[data, lots]] = await Promise.all([loadWorldData(district), loadTerrain(district.terrain), loadChunkIndex(district)]);
  data.lots = lots;
  plantRealTrees(data, nearLine);
  prepareArchery(data);
  prepareFarm(data);
  keepClear([...stormKeep(), ...raceKeep()]);
  const world = await buildWorld(data, renderer);
  const sizes = world.buildings.measure();
  const keys = world.buildings.pools.map((p) => p.key);
  const bpv = Object.fromEntries(world.buildings.pools.map((p) => [p.key, p.bpv]));
  const xs = [...sizes.keys()].map((k) => k.split(',').map(Number));
  const [x0, x1] = [Math.min(...xs.map((c) => c[0])), Math.max(...xs.map((c) => c[0]))];
  const [z0, z1] = [Math.min(...xs.map((c) => c[1])), Math.max(...xs.map((c) => c[1]))];
  const most = (n) => {
    const best = Object.fromEntries(keys.map((k) => [k, 0]));
    for (let x = x0 - n + 1; x <= x1; x++) {
      for (let z = z0 - n + 1; z <= z1; z++) {
        const sum = Object.fromEntries(keys.map((k) => [k, 0]));
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (const k of keys) sum[k] += sizes.get(x + i + ',' + (z + j))?.[k] || 0;
        for (const k of keys) best[k] = Math.max(best[k], sum[k]);
      }
    }
    return best;
  };
  process.stdout.write(JSON.stringify({ tier: TIER, window: most(5), block: most(6), bpv }) + '\n');
  process.exit(0);
}

// The pool on its own.
{
  const { NearPool } = await import('../src/buildings/nearpool.js');
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const spec = { position: 3, color: 3 };
  const mesh = { geometry: null };
  const store = new Map(), bound = {};
  const gl = {
    ARRAY_BUFFER: 1, COPY_READ_BUFFER: 2, DYNAMIC_DRAW: 3, FLOAT: 4,
    createBuffer: () => ({}),
    deleteBuffer: (b) => store.delete(b),
    bindBuffer: (t, b) => { bound[t] = b; },
    bufferData: (t, bytes) => store.set(bound[t], new Float32Array(bytes / 4)),
    bufferSubData: (t, at, src, from, n) => store.get(bound[t]).set(src.subarray(from, from + n), at / 4),
    copyBufferSubData: (r, w, from, at, bytes) => store.get(bound[w]).set(store.get(bound[r]).subarray(from / 4, (from + bytes) / 4), at / 4),
  };
  const pool = new NearPool('test', mesh, spec, 3000, gl);
  const parts = new Map();
  let id = 0;
  const drawn = (start, count) => mesh.geometry.groups.some((g) => start < g.start + g.count && g.start < start + count);
  for (let step = 0; step < 4000; step++) {
    const op = rnd();
    if (op < 0.3) {
      const n = 3 * Math.ceil(rnd() * 120), k = 'p' + id++;
      const part = { position: new Float32Array(n * 3).map(() => 1 + rnd()), color: new Float32Array(n * 3).map(() => rnd()) };
      if (pool.alloc(k, part)) parts.set(k, part);
      else assert.ok(pool.room() < n, 'a part that fits is reserved');
    } else if (op < 0.55) {
      for (const k of parts.keys()) if (pool.pending(k)) pool.write(k, 3 * Math.ceil(rnd() * 40));
    } else if (op < 0.7) {
      for (const k of parts.keys()) if (!pool.pending(k) && rnd() < 0.5) pool.show(k);
    } else if (op < 0.85) {
      const k = [...parts.keys()][Math.floor(rnd() * parts.size)];
      if (k) {
        pool.release(k);
        parts.delete(k);
      }
    } else pool.zero(3 * Math.ceil(rnd() * 60));
    pool.refresh();
    const pos = store.get(mesh.geometry.attributes.position.buffer), col = store.get(mesh.geometry.attributes.color.buffer);
    let used = 0;
    for (const [k, part] of parts) {
      const s = pool.slots.get(k);
      used += s.count;
      let o = 0;
      for (const [start, count] of s.ext) {
        assert.equal(count % 3, 0, 'extents hold whole triangles');
        if (!s.live) assert.ok(!drawn(start, count), 'a part is not drawn before it is shown');
        if (s.live) {
          assert.deepEqual(pos.subarray(start * 3, (start + count) * 3), part.position.subarray(o * 3, (o + count) * 3), 'a shown part keeps its positions');
          assert.deepEqual(col.subarray(start * 3, (start + count) * 3), part.color.subarray(o * 3, (o + count) * 3), 'a shown part keeps its colours');
        }
        o += count;
      }
    }
    assert.equal(used + pool.room(), pool.cap, 'every vertex is either reserved or free');
    for (const [start, count, dirty] of pool.free) {
      if (dirty) assert.ok(!drawn(start, count), 'freed space is not drawn before it is zeroed');
      else if (drawn(start, count)) assert.ok(pos.subarray(start * 3, (start + count) * 3).every((v) => v === 0), 'drawn free space is zeroed');
    }
  }
  assert.equal(pool.cap, 3000, 'the pool never grows');
  console.log('ok  near pool: parts stay hidden until shown, freed space until zeroed, shown parts keep their data');
}

const run = (tier) =>
  new Promise((resolve, reject) => {
    execFile(process.execPath, [fileURLToPath(import.meta.url)], { cwd: ROOT, env: { ...process.env, NEAR_CELLS_TIER: tier }, maxBuffer: 1 << 26 }, (err, out) => {
      const line = out.split('\n').find((l) => l.startsWith('{'));
      if (err || !line) reject(new Error(tier + ': ' + (err?.message || 'no result')));
      else resolve(JSON.parse(line));
    });
  });
const { TIERS } = await import('../src/core/quality.js');
const results = await Promise.all(TIERS.map(run));
const { NEAR_CAP } = await import('../src/buildings/nearcap.js');
const keys = Object.keys(results[0].block), bpv = results[0].bpv;
const block = Object.fromEntries(keys.map((k) => [k, Math.max(...results.map((r) => r.block[k]))]));
const MB = (verts) => (keys.reduce((t, k) => t + verts[k] * bpv[k], 0) / 1048576).toFixed(1) + ' MB';
for (const r of results) console.log(r.tier + ': largest window (per pool) ' + MB(r.window) + ', largest 6 x 6 block ' + MB(r.block));
if (process.argv.includes('--write')) {
  const cap = Object.fromEntries(keys.map((k) => [k, Math.ceil((block[k] * 1.1) / 768) * 768]));
  const body = Object.entries(cap).map(([k, v]) => '  ' + (/^\w+$/.test(k) ? k : "'" + k + "'") + ': ' + v + ',').join('\n');
  fs.writeFileSync(path.join(ROOT, 'src/buildings/nearcap.js'), '// Vertices preallocated per near-building pool (buildings.js), written by node tools/near-cells-check.mjs --write: the\n// largest 6 x 6 block of cells on any quality tier plus 10%.\nexport const NEAR_CAP = {\n' + body + '\n};\n');
  console.log('wrote NEAR_CAP: ' + MB(cap) + ' of GPU buffers');
  process.exit(0);
}
const over = keys.filter((k) => block[k] > (NEAR_CAP[k] ?? 0));
console.log('NEAR_CAP: ' + MB(Object.fromEntries(keys.map((k) => [k, NEAR_CAP[k] ?? 0]))) + ' of GPU buffers');
assert.deepEqual(over, [], 'pools too small for a 6 x 6 block (' + over.map((k) => k + ' ' + block[k] + ' > ' + (NEAR_CAP[k] ?? 0)).join(', ') + '): node tools/near-cells-check.mjs --write');
console.log('ok  near pools hold any 6 x 6 block of cells on every tier');
