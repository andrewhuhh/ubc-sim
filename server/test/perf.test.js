import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { client } from './helpers.js';

const ADMIN = { Authorization: 'Bearer ' + env.ADMIN_KEY };
const frame = (o = {}) => ({ ms: 340, block: 290, script: 'main.abc123.js', fn: 'Room.building', inv: 'FrameRequestCallback', state: ['walk', 'interior'], t: 42, ...o });

describe('long-frame telemetry', () => {
  it('stores long frames and sums them by cause for an admin', async () => {
    const { call } = client();
    const r = await call('POST', '/api/perf', { body: { sha: 'abcdef1234', tier: 'high', dev: 'desktop', frames: [frame(), frame({ ms: 1200 }), frame({ ms: 120 }), frame({ fn: 'Clip.cutting', state: ['bogus', 'still'] })] } });
    expect(r.status).toBe(201);
    expect(r.data.stored).toBe(3);
    const a = await call('GET', '/api/admin/perf?days=1&sha=abcdef1234', { headers: ADMIN });
    expect(a.status).toBe(200);
    expect(a.data.frames).toBe(3);
    const top = a.data.rows[0];
    expect(top.k).toBe('main.abc123.js Room.building (FrameRequestCallback)');
    expect(top).toMatchObject({ n: 2, total: 1540, worst: 1200, over1s: 1 });
    const s = await call('GET', '/api/admin/perf?days=1&sha=abcdef1234&by=state', { headers: ADMIN });
    expect(s.data.rows.map((x) => x.k).sort()).toEqual(['interior,walk', 'still']);
  });

  it('keeps the game frame\'s laps and sums by the slowest one', async () => {
    const { call } = client();
    const laps = 'work 410 out 12: interiors 380, render 20';
    await call('POST', '/api/perf', { body: { sha: 'feedbeef12', frames: [frame({ lap: 'interiors', laps, state: ['still'] }), frame({ ms: 260, state: ['still'] })] } });
    const l = await call('GET', '/api/admin/perf?days=1&sha=feedbeef12&by=lap', { headers: ADMIN });
    expect(l.data.rows.map((x) => [x.k, x.n])).toEqual([['interiors (still)', 1], [' (still)', 1]]);
  });

  it('keeps what a frame compiled and uploaded and sums by it', async () => {
    const { call } = client();
    const gl = 'MeshStandardMaterial#k3x9a ShaderMaterial:paint#0b7qz tex 12.3MB buf 0.4MB';
    await call('POST', '/api/perf', { body: { sha: 'cafef00d12', frames: [frame({ lap: 'render', gl }), frame({ gl: 'x'.repeat(161) })] } });
    const g = await call('GET', '/api/admin/perf?days=1&sha=cafef00d12&by=gl', { headers: ADMIN });
    expect(g.data.rows.map((x) => x.k).sort()).toEqual(['', gl]);
  });

  it('keeps the GPU family and parallel compile per session and sums by them', async () => {
    const { call } = client();
    await call('POST', '/api/perf', { body: { sha: 'abad1dea12', gpu: 'NVIDIA GeForce RTX 3060 D3D11', par: false, frames: [frame(), frame()] } });
    await call('POST', '/api/perf', { body: { sha: 'abad1dea12', gpu: 'Apple M4 Max Metal', par: true, frames: [frame()] } });
    const g = await call('GET', '/api/admin/perf?days=1&sha=abad1dea12&by=gpu', { headers: ADMIN });
    expect(g.data.rows.map((x) => [x.k, x.n])).toEqual([['NVIDIA GeForce RTX 3060 D3D11 (no parallel compile)', 2], ['Apple M4 Max Metal (parallel compile)', 1]]);
  });

  it('rejects bad batches and hides the admin view without the key', async () => {
    const { call } = client();
    expect((await call('POST', '/api/perf', { body: { frames: [] } })).status).toBe(400);
    expect((await call('POST', '/api/perf', { body: { frames: Array.from({ length: 21 }, () => frame()) } })).status).toBe(400);
    expect((await call('POST', '/api/perf', { body: { frames: [frame({ ms: 50 })] } })).status).toBe(400);
    const odd = await call('POST', '/api/perf', { body: { sha: 'not a sha', tier: 'x', frames: [frame({ script: '<script>alert(1)</script>"', fn: 'x'.repeat(500) })] } });
    expect(odd.status).toBe(201);
    expect((await call('GET', '/api/admin/perf')).status).toBe(404);
  });
});
