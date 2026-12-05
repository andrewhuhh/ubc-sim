import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { client } from './helpers.js';

const ADMIN = { Authorization: 'Bearer ' + env.ADMIN_KEY };
const ev = (o = {}) => ({ k: 'party', e: 'up', ms: 900, l: 'srflx', r: 'host', p: 'udp', rp: '', turn: true, g: ['host', 'srflx', 'relay'], rtt: 42, ...o });

describe('rtc telemetry', () => {
  it('stores connection events and counts them by outcome and path', async () => {
    const { call } = client();
    const r = await call('POST', '/api/rtc', { body: { sha: 'abcdef1234', dev: 'touch', events: [ev(), ev({ l: 'relay', rp: 'tls', p: 'udp' }), ev({ e: 'fail', l: '', r: '', p: '', rtt: null, g: ['host'] }), ev({ k: 'bogus' })] } });
    expect(r.status).toBe(201);
    expect(r.data.stored).toBe(3);
    const a = await call('GET', '/api/admin/rtc?days=1&sha=abcdef1234', { headers: ADMIN });
    expect(a.status).toBe(200);
    expect(a.data.events).toBe(3);
    expect(a.data.rows.map((x) => [x.k, x.n])).toEqual([['party up', 2], ['party fail', 1]]);
    const p = await call('GET', '/api/admin/rtc?days=1&sha=abcdef1234&by=path', { headers: ADMIN });
    expect(p.data.rows.map((x) => x.k).sort()).toEqual(['party fail / ', 'party up relay/host udp turn-tls', 'party up srflx/host udp']);
    const t = await call('GET', '/api/admin/rtc?days=1&sha=abcdef1234&by=turn', { headers: ADMIN });
    expect(t.data.rows.map((x) => x.k)).toContain('party fail turn=1 gathered=host');
  });

  it('drops unknown values and rejects bad batches, and hides the admin view without the key', async () => {
    const { call } = client();
    expect((await call('POST', '/api/rtc', { body: { events: [] } })).status).toBe(400);
    expect((await call('POST', '/api/rtc', { body: { events: Array.from({ length: 21 }, () => ev()) } })).status).toBe(400);
    expect((await call('POST', '/api/rtc', { body: { events: [ev({ e: 'nope' })] } })).status).toBe(400);
    const odd = await call('POST', '/api/rtc', { body: { sha: 'x', dev: 'toaster', events: [ev({ l: '192.168.0.2', r: '<b>', p: 'quic', g: ['10.0.0.1', 'relay'] })] } });
    expect(odd.status).toBe(201);
    const a = await call('GET', '/api/admin/rtc?days=1&sha=dev&by=turn', { headers: ADMIN });
    expect(a.data.rows.some((x) => x.k.includes('10.0.0.1'))).toBe(false);
    expect((await call('GET', '/api/admin/rtc')).status).toBe(404);
  });
});
