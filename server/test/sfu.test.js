import { describe, it, expect } from 'vitest';
import { client } from './helpers.js';
import { SfuApi, SfuLinks, sfuMode } from '../sfu.js';
import { SFU } from '../../src/net/protocol.js';

const ENV = { REALTIME_APP_ID: 'app1', REALTIME_APP_TOKEN: 'secret1', VOICE_SFU: '1' };
const SDP = 'v=0 offer sdp';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 2000) => {
  for (let waited = 0; ; waited += 5) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await wait(5);
  }
};

/** A fetch that answers like the Realtime API, keeping every session's tracks; fail(path) can make a call fail. */
function fakeSfu() {
  const calls = [], sessions = new Map();
  let n = 0;
  const api = { calls, sessions, fail: () => null };
  api.fetch = async (url, init) => {
    const path = url.replace('https://rtc.live.cloudflare.com/v1/apps/app1', '');
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ method: init.method, path, body, auth: init.headers.Authorization });
    const bad = api.fail(path, body);
    if (bad) return Response.json(bad, { status: bad.status || 400 });
    if (path === '/sessions/new') {
      const id = 's' + ++n;
      sessions.set(id, { tracks: new Map(), mid: 0, pending: false });
      return Response.json({ sessionId: id });
    }
    const [, , sid, what, verb] = path.split('/');
    const s = sessions.get(sid);
    if (!s) return Response.json({ errorCode: 'session_not_found' }, { status: 404 });
    if (what === 'tracks' && verb === 'new') {
      if (s.pending) return Response.json({ errorCode: 'renegotiation_pending' }, { status: 406 });
      if (body.sessionDescription) {
        s.tracks.set(body.tracks[0].mid, { local: body.tracks[0].trackName });
        return Response.json({ requiresImmediateRenegotiation: false, tracks: [{ trackName: body.tracks[0].trackName, mid: body.tracks[0].mid }], sessionDescription: { type: 'answer', sdp: 'answer-' + sid } });
      }
      const tracks = body.tracks.map((t) => {
        const from = sessions.get(t.sessionId);
        if (!from || ![...from.tracks.values()].some((x) => x.local === t.trackName)) return { ...t, errorCode: 'track_not_found' };
        const mid = String(++s.mid + 10);
        s.tracks.set(mid, { remote: t.sessionId });
        return { sessionId: t.sessionId, trackName: t.trackName, mid };
      });
      s.pending = tracks.some((t) => !t.errorCode);
      return Response.json({ requiresImmediateRenegotiation: s.pending, tracks, ...(s.pending ? { sessionDescription: { type: 'offer', sdp: 'offer-' + sid } } : {}) });
    }
    if (what === 'renegotiate') {
      s.pending = false;
      return Response.json({});
    }
    if (what === 'tracks' && verb === 'close') {
      for (const t of body.tracks) s.tracks.delete(t.mid);
      return Response.json({ requiresImmediateRenegotiation: false, tracks: body.tracks });
    }
    return Response.json({ errorCode: 'nope' }, { status: 404 });
  };
  /** The publisher sessions pulled into sid. */
  api.pulled = (sid) => [...(sessions.get(sid)?.tracks.values() ?? [])].filter((t) => t.remote).map((t) => t.remote).sort();
  return api;
}

/** A call: endpoints in one list, each tab answering offers unless told not to. */
function setup(opts = {}) {
  const sfu = fakeSfu();
  const tabs = [];
  const links = new SfuLinks(ENV, {
    api: new SfuApi(ENV, sfu.fetch),
    send: (ep, m) => {
      ep.owner.got.push(m);
      if (m.o && !ep.owner.mute) queueMicrotask(() => links.message(ep, ['ans', m.q, 'answer-of-' + ep.owner.name]));
    },
    group: (ep) => tabs.filter((t) => t.on).map((t) => t.ep),
    tag: (ep) => ep.owner.name,
    answerMs: 100,
    retryMs: 20,
    ...opts,
  });
  const tab = (name) => {
    const t = { name, got: [], on: true, mute: false };
    t.ep = links.open(t);
    tabs.push(t);
    return t;
  };
  const join = async (t, n = 0) => {
    await links.message(t.ep, ['pub', n, SDP, '0']);
    links.message(t.ep, ['up', n]);
  };
  const idle = () => until(async () => {
    await Promise.all(tabs.map((t) => t.ep.busy));
    return tabs.every((t) => !t.ep.busy);
  });
  return { sfu, links, tabs, tab, join, idle };
}

describe('sfu mode', () => {
  it('needs both secrets and the flag', () => {
    expect(sfuMode({})).toBe(0);
    expect(sfuMode({ VOICE_SFU: '1' })).toBe(0);
    expect(sfuMode({ ...ENV, VOICE_SFU: '0' })).toBe(0);
    expect(sfuMode({ ...ENV, VOICE_SFU: 'test' })).toBe(1);
    expect(sfuMode(ENV)).toBe(2);
    expect(sfuMode({ REALTIME_APP_ID: 'a', VOICE_SFU: '1' })).toBe(0);
  });

  it('is told to clients with the ICE servers, off by default', async () => {
    const c = client();
    await c.call('POST', '/api/session');
    expect((await c.call('GET', '/api/rt/ice')).data.sfu).toBe(0);
    const on = client(undefined, ENV);
    await on.call('POST', '/api/session');
    expect((await on.call('GET', '/api/rt/ice')).data.sfu).toBe(2);
  });
});

describe('SfuApi', () => {
  it('sends the app token and the documented bodies', async () => {
    const sfu = fakeSfu();
    const api = new SfuApi(ENV, sfu.fetch);
    const a = await api.session(), b = await api.session();
    expect(await api.publish(a, SDP, '0', 'line')).toBe('answer-' + a);
    await api.publish(b, SDP, '0', 'line');
    const r = await api.pull(b, [{ sessionId: a, trackName: 'line' }, { sessionId: 'nope', trackName: 'line' }]);
    expect(r.offer).toBe('offer-' + b);
    expect(r.tracks[0]).toMatchObject({ sessionId: a, mid: '11' });
    expect(r.tracks[1].errorCode).toBe('track_not_found');
    await api.renegotiate(b, 'answer');
    await api.close(b, ['11']);
    expect(sfu.calls.every((c) => c.auth === 'Bearer secret1')).toBe(true);
    expect(sfu.calls.map((c) => c.method + ' ' + c.path.replace(/s\d+/, 'S'))).toEqual([
      'POST /sessions/new', 'POST /sessions/new', 'POST /sessions/S/tracks/new', 'POST /sessions/S/tracks/new', 'POST /sessions/S/tracks/new', 'PUT /sessions/S/renegotiate', 'PUT /sessions/S/tracks/close',
    ]);
    expect(sfu.calls[2].body).toEqual({ sessionDescription: { type: 'offer', sdp: SDP }, tracks: [{ location: 'local', mid: '0', trackName: 'line' }] });
    expect(sfu.calls.at(-1).body).toEqual({ tracks: [{ mid: '11' }], force: true });
  });

  it('throws on an HTTP or API error', async () => {
    const api = new SfuApi(ENV, async () => Response.json({ errorCode: 'invalid_request' }, { status: 400 }));
    await expect(api.session()).rejects.toMatchObject({ code: 'invalid_request', status: 400 });
    const api2 = new SfuApi(ENV, async () => Response.json({ tracks: [{ mid: '0', errorCode: 'bad_sdp' }] }));
    await expect(api2.publish('x', SDP, '0', 'line')).rejects.toMatchObject({ code: 'bad_sdp' });
  });
});

describe('SfuLinks', () => {
  it('pulls every other connected caller into each session, and only them', async () => {
    const t = setup();
    const a = t.tab('A'), b = t.tab('B'), c = t.tab('C');
    c.on = false;
    await t.join(a);
    expect(a.got[0]).toEqual({ t: 'sfu', n: 0, a: 'answer-' + a.ep.sid });
    await t.join(b);
    await t.idle();
    expect(t.sfu.pulled(a.ep.sid)).toEqual([b.ep.sid]);
    expect(t.sfu.pulled(b.ep.sid)).toEqual([a.ep.sid]);
    expect(a.got.find((m) => m.o).m).toEqual({ 11: 'B' });
    await t.join(c);
    await t.idle();
    expect(t.sfu.pulled(c.ep.sid)).toEqual([]);
    expect(t.sfu.pulled(a.ep.sid)).toEqual([b.ep.sid]);
    c.on = true;
    for (const x of t.tabs) t.links.touch(x.ep);
    await t.idle();
    expect(t.sfu.pulled(a.ep.sid)).toEqual([b.ep.sid, c.ep.sid].sort());
    expect(t.sfu.pulled(c.ep.sid)).toEqual([a.ep.sid, b.ep.sid].sort());
  });

  it('closes the pulls of a caller who leaves', async () => {
    const t = setup();
    const a = t.tab('A'), b = t.tab('B'), c = t.tab('C');
    for (const x of [a, b, c]) await t.join(x);
    await t.idle();
    const bsid = b.ep.sid;
    b.on = false;
    t.links.close(b.ep);
    for (const x of [a, c]) t.links.touch(x.ep);
    await t.idle();
    expect(t.sfu.pulled(a.ep.sid)).toEqual([c.ep.sid]);
    expect(t.sfu.pulled(c.ep.sid)).toEqual([a.ep.sid]);
    expect(a.got.some((m) => m.x?.length === 1)).toBe(true);
    const shut = t.sfu.calls.filter((x) => x.path.endsWith('/tracks/close'));
    expect(shut).toHaveLength(2);
    expect(t.sfu.calls.filter((x) => x.path.includes(bsid) && x.path.endsWith('/close'))).toHaveLength(0);
  });

  it('caps the pulls per session', async () => {
    const t = setup({ pulls: 2 });
    const tabs = ['A', 'B', 'C', 'D'].map(t.tab);
    for (const x of tabs) await t.join(x);
    await t.idle();
    for (const x of tabs) expect(t.sfu.pulled(x.ep.sid)).toHaveLength(2);
  });

  it('re-pulls a caller who comes back on a new session', async () => {
    const t = setup();
    const a = t.tab('A'), b = t.tab('B');
    await t.join(a);
    await t.join(b);
    await t.idle();
    const old = b.ep.sid;
    await new Promise((r) => setTimeout(r, 1600));
    await t.join(b, 1);
    await t.idle();
    expect(b.ep.sid).not.toBe(old);
    expect(t.sfu.pulled(a.ep.sid)).toEqual([b.ep.sid]);
    expect(t.sfu.pulled(b.ep.sid)).toEqual([a.ep.sid]);
    expect(b.got.filter((m) => m.a)).toHaveLength(2);
  });

  it('ignores stale or rushed publishes', async () => {
    const t = setup();
    const a = t.tab('A');
    await t.join(a, 3);
    await t.links.message(a.ep, ['pub', 2, SDP, '0']);
    await t.links.message(a.ep, ['pub', 4, SDP, '0']);
    expect(a.got.filter((m) => m.a)).toHaveLength(1);
    expect(t.sfu.calls.filter((c) => c.path === '/sessions/new')).toHaveLength(1);
  });

  it('resets a tab that never answers an offer', async () => {
    const t = setup();
    const a = t.tab('A'), b = t.tab('B');
    await t.join(a);
    b.mute = true;
    await t.join(b);
    await t.idle();
    expect(b.got.at(-1)).toEqual({ t: 'sfu', reset: 1 });
    expect(b.ep.up).toBe(false);
    expect(t.sfu.pulled(a.ep.sid)).toEqual([]);
  });

  it('retries a pull that failed, then resets after too many', async () => {
    const t = setup();
    let fails = 2;
    t.sfu.fail = (path, body) => (body?.tracks?.[0]?.location === 'remote' && fails-- > 0 ? { errorCode: 'internal_error', status: 500 } : null);
    const a = t.tab('A'), b = t.tab('B');
    await t.join(a);
    await t.join(b);
    await until(() => t.sfu.pulled(a.ep.sid).length && t.sfu.pulled(b.ep.sid).length);
    t.sfu.fail = (path, body) => (body?.tracks?.[0]?.location === 'remote' ? { errorCode: 'internal_error', status: 500 } : null);
    const c = t.tab('C');
    await t.join(c);
    await until(() => c.got.some((m) => m.reset), 3000);
    expect(SFU.track).toBe('line');
  });

  it('sends a failed publish back to the tab', async () => {
    const t = setup();
    t.sfu.fail = (path) => (path === '/sessions/new' ? { errorCode: 'internal_error', status: 500 } : null);
    const a = t.tab('A');
    await t.links.message(a.ep, ['pub', 0, SDP, '0']);
    expect(a.got).toEqual([{ t: 'sfu', n: 0, err: 1 }]);
  });
});
