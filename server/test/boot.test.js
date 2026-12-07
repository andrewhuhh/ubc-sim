import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import { client } from './helpers.js';
import { BOOT } from '../../src/net/protocol.js';
import { expect as expected, left } from '../../src/core/bootestimate.js';

const ADMIN = { Authorization: 'Bearer test-admin-key-0123456789' };
const row = (id) => env.DB.prepare('SELECT * FROM boot_reports WHERE id = ?').bind(id).first();
let seq = 0;
const id = () => (++seq).toString(16).padStart(16, 'a');
const st = (scale = 1, upTo = 'finish') => Object.fromEntries(BOOT.stages.slice(0, BOOT.stages.indexOf(upTo) + 1).map((s, i) => [s, (i + 1) * 100 * scale]));

describe('boot telemetry', () => {
  it('stores a load\'s stages, cleaned, and lets the same load replace its quit row once it finishes', async () => {
    const c = client();
    const a = id();
    let r = await c.call('POST', '/api/boot', { body: { id: a, sha: 'abcdef1234567', dev: 'phone', tier: 'low', cores: 8, mem: 4, ect: '4g', dl: 9.5, ret: 0, named: 1, cache: 3, kb: 4200, gpu: 'Adreno 740 OpenGL', sw: 1, fill: 14.2, st: st(1, 'world'), hid: 0, est: 30000, quit: 'interiors' } });
    expect(r.status).toBe(201);
    expect(await row(a)).toMatchObject({ dev: 'phone', tier: 'low', quit: 'interiors', world: 700, interiors: null, named: 1, gpu: 'Adreno 740 OpenGL', sw: 1, fill: 14.2, sha: 'abcdef123456' });
    r = await c.call('POST', '/api/boot', { body: { id: a, dev: 'phone', tier: 'low', st: st(), quit: null, ip: '1.2.3.4', name: 'Bob' } });
    expect(r.status).toBe(201);
    const done = await row(a);
    expect(done).toMatchObject({ quit: null, finish: BOOT.stages.length * 100, sha: 'dev' });
    expect(Object.keys(done)).not.toContain('ip');
    await c.call('POST', '/api/boot', { body: { id: a, dev: 'phone', st: st(1, 'code'), quit: 'start' } });
    expect((await row(a)).quit).toBe(null);
  });

  it('refuses malformed reports', async () => {
    const c = client();
    for (const body of [{}, { id: 'nothex', st: st() }, { id: id(), st: st(1, 'warm') }, { id: id(), st: st(), quit: 'lobby' }]) {
      expect((await c.call('POST', '/api/boot', { body })).status).toBe(400);
    }
    const b = id();
    await c.call('POST', '/api/boot', { body: { id: b, dev: 'fridge', tier: 'epic', ect: '5g', cores: 1e6, gpu: '<b>', st: { ...st(), world: 9e9, code: 'x' } } });
    expect(await row(b)).toMatchObject({ dev: 'desktop', tier: null, ect: null, cores: 256, gpu: null, world: BOOT.maxMs, code: null });
  });

  it('gives p50/p90 per stage per device class with loaded and quit rates, leaving hidden loads out of the times', async () => {
    const c = client();
    for (let i = 1; i <= 10; i++) await c.call('POST', '/api/boot', { body: { id: id(), dev: 'desktop', tier: 'medium', st: st(i), est: 6000 } });
    await c.call('POST', '/api/boot', { body: { id: id(), dev: 'desktop', tier: 'medium', st: st(100), hid: 60000 } });
    for (let i = 1; i <= 4; i++) await c.call('POST', '/api/boot', { body: { id: id(), dev: 'phone', tier: 'high', st: st(i, 'data'), quit: 'terrain' } });
    expect((await c.call('GET', '/api/admin/boot')).status).not.toBe(200);
    const r = await c.call('GET', '/api/admin/boot?by=tier', { headers: ADMIN });
    expect(r.status).toBe(200);
    const desk = r.data.groups.find((g) => g.k === 'desktop/medium'), phone = r.data.groups.find((g) => g.k === 'phone/high');
    expect(desk).toMatchObject({ loaded: 11, quit: 0, hidden: 1, loadedRate: 100 });
    expect(desk.stages.world).toEqual({ p50: 4.2, p90: 7 });
    expect(desk.stages.shell).toEqual({ p50: 0.6, p90: 1 });
    expect(phone).toMatchObject({ n: 4, loaded: 0, loadedRate: 0, quitStages: { terrain: 4 } });
    expect(r.data.all.n).toBeGreaterThanOrEqual(15);
    expect((await c.call('GET', '/api/admin/boot?by=nope', { headers: ADMIN })).status).toBe(400);
  });
});

describe('loader estimate', () => {
  const base = { dev: 'desktop', tier: 'medium', cores: 8, mem: 8, ect: '4g' };
  it('scales the prior by device and uses the device\'s own last load when it has one', () => {
    const d = expected(base);
    expect(expected({ ...base, tier: 'low' }).world).toBeGreaterThan(d.world);
    expect(expected({ ...base, cached: true }).data).toBeLessThan(d.data);
    expect(expected({ ...base, ect: '3g' }).code).toBeGreaterThan(d.code);
    expect(expected({ ...base, software: true }).warm).toBeGreaterThan(d.warm * 5);
    expect(expected({ ...base, dev: 'phone' }).world).toBeGreaterThan(d.world);
    expect(expected({ ...base, last: { world: 1234 } }).world).toBe(1234);
  });
  it('corrects what is left by how the load is running', () => {
    const exp = expected(base), stages = BOOT.stages;
    const onTime = left(exp, stages, { shell: 100, name: 0, code: exp.code, start: exp.start }, 'data', 0).ms;
    const slow = left(exp, stages, { shell: 100, name: 0, code: exp.code * 3, start: exp.start * 3 }, 'data', 0).ms;
    expect(slow).toBeGreaterThan(onTime * 1.8);
    const half = left(exp, stages, {}, 'data', 1000, 0.5);
    expect(half.cur).toBeCloseTo(1000, -1);
    expect(left(exp, stages, {}, 'warm', exp.warm * 2).cur).toBeGreaterThan(0);
  });
});
