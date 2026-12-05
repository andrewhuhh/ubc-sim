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
