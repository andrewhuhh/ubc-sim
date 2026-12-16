import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import { client } from './helpers.js';
import { summarise, pct } from '../play.js';
import { EDGES, bucket, histPct, resPct, crowdBucket } from '../../src/core/playhist.js';

const ADMIN = { Authorization: 'Bearer test-admin-key-0123456789' };
const last = () => env.DB.prepare('SELECT * FROM play_samples ORDER BY id DESC LIMIT 1').first();
const sample = (o = {}) => ({ frames: 3600, wall: 60000, ft50: 16.7, ft95: 22, ftmax: 80, over33: 36, over50: 12, over100: 0, work: 30000, gpu50: 6.5, tris50: 900000, tris95: 1500000, calls50: 400, calls95: 700, programs: 210, textures: 180, geometries: 2400, state: 'walk', loc: 'outdoors', crowd: '6-20', scale: 82, scaleMin: 50, ...o });
const post = (c, samples, head = {}) => c.call('POST', '/api/play', { body: { sha: 'abcdef1234567', tier: 'high', lean: 0, dev: 'desktop', gpu: 'NVIDIA GeForce RTX 3060 D3D11', samples, ...head } });

describe('play samples', () => {
  it('stores a sample with the session context and nothing that names the player', async () => {
    const c = client();
    const r = await c.call('POST', '/api/play', { body: { sha: 'abcdef1234567', tier: 'high', lean: 1, dev: 'touch', gpu: 'Adreno 740 OpenGL', samples: [sample({ loc: 'interior:1234', state: 'ui' })], ip: '1.2.3.4', ua: 'Mozilla' }, headers: { 'User-Agent': 'Mozilla/5.0 test' } });
    expect(r.status).toBe(201);
    const row = await last();
    expect(row).toMatchObject({ sha: 'abcdef123456', tier: 'high', lean: 1, dev: 'touch', gpu: 'Adreno 740 OpenGL', frames: 3600, wall: 60000, ft50: 16.7, gpu50: 6.5, tris95: 1500000, loc: 'interior:1234', state: 'ui', crowd: '6-20', scale: 82, scale_min: 50 });
    const cols = (await env.DB.prepare('PRAGMA table_info(play_samples)').all()).results.map((c) => c.name);
    for (const k of ['ip', 'ip_hash', 'ua', 'account_id', 'account']) expect(cols).not.toContain(k);
    expect(JSON.stringify(row)).not.toMatch(/1\.2\.3\.4|Mozilla|fd00/);
  });

  it('sanitises the context, locations, states and numbers', async () => {
    const c = client();
    const r = await post(c, [sample({ loc: 'interior:../../etc', state: 'fly', crowd: 'lots', frames: 1e9, wall: 1e9, ft50: -5, ftmax: 1e9, over33: 1e9, work: 1e12, gpu50: 'x', tris50: -1, calls95: 1e9, programs: 1e9 })], { sha: 'nothex', tier: 'insane', dev: 'fridge', lean: 'yes', gpu: '<script>"' });
    expect(r.status).toBe(201);
    expect(await last()).toMatchObject({ sha: 'dev', tier: '?', dev: 'desktop', lean: 0, gpu: '', loc: 'outdoors', state: 'still', crowd: '0', frames: 100000, wall: 180000, ft50: 0, ftmax: 60000, over33: 100000, work: 180000, gpu50: null, tris50: 0, calls95: 100000, programs: 10000 });
    await post(c, [sample({ scale: 'x', scaleMin: 5000 })]);
    expect(await last()).toMatchObject({ scale: null, scale_min: 100 });
    await post(c, [sample({ loc: 'interior:' + 'a'.repeat(41) })]);
    expect((await last()).loc).toBe('outdoors');
    await post(c, [sample({ loc: 'interior:ubc-life_2' })]);
    expect((await last()).loc).toBe('interior:ubc-life_2');
  });

  it('accepts older clients that send no render scale', async () => {
    const c = client();
    const { scale, scaleMin, ...old } = sample();
    expect((await post(c, [old])).status).toBe(201);
    expect(await last()).toMatchObject({ frames: 3600, scale: null, scale_min: null });
  });

  it('refuses empty, oversized and unusable batches', async () => {
    const c = client();
    expect((await post(c, [])).status).toBe(400);
    expect((await post(c, Array.from({ length: 21 }, () => sample()))).status).toBe(400);
    expect((await post(c, [sample({ wall: 9000 }), sample({ frames: 0 })])).status).toBe(400);
    const r = await post(c, [sample({ wall: 9000 }), sample()]);
    expect(r.data.stored).toBe(1);
  });

  it('needs an admin for the aggregate and checks its grouping', async () => {
    const c = client();
    expect((await c.call('GET', '/api/admin/play')).status).toBe(404);
    expect((await c.call('GET', '/api/admin/play', { headers: { Authorization: 'Bearer wrong-key-wrong-key-00' } })).status).toBe(404);
    expect((await c.call('GET', '/api/admin/play?by=nope', { headers: ADMIN })).status).toBe(400);
  });

  it('aggregates per group', async () => {
    const c = client();
    const gpu = 'Test GPU agg';
    await post(c, [sample({ ft50: 10, ft95: 20, over33: 60, over50: 30, work: 20000, tris50: 100, tris95: 200, calls50: 10, calls95: 20, gpu50: 4 }), sample({ ft50: 20, ft95: 40, over33: 0, over50: 0, work: 40000, tris50: 300, tris95: 400, calls50: 30, calls95: 40, gpu50: null }), sample({ ft50: 30, ft95: 60, over33: 120, over50: 60, work: 60000, wall: 120000, frames: 7200, tris50: 500, tris95: 600, calls50: 50, calls95: 60, gpu50: 8 })], { gpu });
    const r = await c.call('GET', '/api/admin/play?by=gpu&days=1', { headers: ADMIN });
    expect(r.status).toBe(200);
    const g = r.data.groups.find((x) => x.k === gpu);
    expect(g).toMatchObject({ n: 3, minutes: 4, frames: 14400, ft: { p50: 20, p95: 40, worst: 60 }, over33: 1.3, over50: 0.6, cpu: 50, tris: { p50: 300, p95: 400 }, calls: { p50: 30, p95: 40 }, gpu50: 8, scale: { p50: 82, min: 50 } });
    expect(r.data.all.n).toBeGreaterThanOrEqual(3);
    const t = await c.call('GET', '/api/admin/play?by=tier&days=1', { headers: ADMIN });
    expect(t.data.groups.map((x) => x.k)).toContain('high');
  });

  it('summarises and takes percentiles by nearest rank', () => {
    expect(pct([], 0.5)).toBe(null);
    expect(pct([3, 1, 2], 0.5)).toBe(2);
    expect(pct([1, 2, 3, 4], 0.95)).toBe(4);
    expect(summarise([])).toMatchObject({ n: 0, minutes: 0, cpu: null, gpu50: null, scale: { p50: null, min: null } });
  });
});

describe('play sampler histogram', () => {
  it('buckets frame gaps finely below 50 ms and coarsely above', () => {
    expect(EDGES.length).toBe(32);
    expect(bucket(0)).toBe(0);
    expect(bucket(-3)).toBe(0);
    expect(EDGES[bucket(16.7)]).toBe(17);
    expect(EDGES[bucket(33)]).toBe(36);
    expect(EDGES[bucket(32.9)]).toBe(33);
    expect(EDGES[bucket(150)]).toBe(200);
    expect(bucket(5000)).toBe(31);
  });
  it('reads percentiles from the histogram, interpolated and capped at the max', () => {
    const h = new Uint32Array(EDGES.length);
    for (let i = 0; i < 90; i++) h[bucket(16.5)]++;
    for (let i = 0; i < 10; i++) h[bucket(45)]++;
    expect(histPct(h, 100, 0.5, 45)).toBeCloseTo(16.56, 1);
    expect(histPct(h, 100, 0.95, 45)).toBe(45);
    expect(histPct(h, 0, 0.5, 0)).toBe(0);
    const big = new Uint32Array(EDGES.length);
    big[bucket(4000)] = 5;
    expect(histPct(big, 5, 0.5, 4000)).toBeLessThanOrEqual(4000);
    expect(histPct(big, 5, 0.5, 4000)).toBeGreaterThanOrEqual(2000);
  });
  it('takes reservoir percentiles and crowd buckets', () => {
    const res = new Float32Array([5, 1, 4, 2, 3, 99]), scratch = new Float32Array(6);
    expect(resPct(res, 5, 0.5, scratch)).toBe(3);
    expect(resPct(res, 5, 0.95, scratch)).toBe(5);
    expect(resPct(res, 0, 0.5, scratch)).toBe(null);
    expect(['0', '1-5', '6-20', '21+']).toEqual([0, 5, 20, 21].map(crowdBucket));
    expect(crowdBucket(1)).toBe('1-5');
  });
});
