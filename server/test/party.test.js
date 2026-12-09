import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RT, PARTY, SFU, regionName } from '../../src/net/protocol.js';
import { SfuApi } from '../sfu.js';
import { fakeSfu } from './fakesfu.js';
import { sillyLines } from '../../src/net/silly.js';

const ORIGIN = 'https://ubcsim.test';
const until = async (fn, ms = 2000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect(c, room, name, x = 0, z = 0) {
  const res = await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);
  expect(res.status).toBe(101);
  const ws = res.webSocket;
  const p = { ws, c, text: [] };
  ws.accept();
  ws.addEventListener('message', (e) => { if (typeof e.data === 'string') p.text.push(JSON.parse(e.data)); });
  p.tid = (await until(() => p.text.find((m) => m[0] === 'w')))[1];
  p.party = (op, ...args) => ws.send(JSON.stringify([0, ['e', 'party', [op, ...args]]]));
  p.got = () => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'party').map((m) => m[1][2]);
  p.last = (t) => p.got().filter((m) => m.t === t).at(-1);
  ws.send(JSON.stringify([0, ['h', 'id-' + name + p.tid, name, {}, [0, x, 1, z, 0, 0, 0, 0], 0, null]]));
  await until(() => p.last('state'));
  return p;
}

async function player(room, name, x, z) {
  const c = client(ORIGIN);
  await c.call('POST', '/api/session');
  expect((await c.call('PUT', '/api/profile', { body: { name } })).status).toBe(200);
  const code = (await c.call('GET', '/api/friends')).data.code;
  const p = await connect(c, room, name, x, z);
  p.code = code;
  p.name = name;
  return p;
}

const roster = (p) => p.last('state')?.members?.map((m) => m[1]) ?? null;

describe('parties', () => {
  it('invites, joins, chats only to members, passes the lead on leave and closes a party of one', async () => {
    const room = 'party-' + crypto.randomUUID().slice(0, 8);
    const a = await player(room, 'Ann'), b = await player(room, 'Bo'), c = await player(room, 'Cy'), d = await player(room, 'Di');
    expect(a.last('state')).toMatchObject({ t: 'state', id: null, you: a.tid });

    a.party('invite', b.code);
    await until(() => a.last('note')?.why === 'sent');
    const inv = await until(() => b.last('invite'));
    expect(inv.from).toEqual([a.code, 'Ann']);
    b.party('yes', a.code);
    await until(() => roster(a)?.length === 2 && roster(b)?.length === 2);
    expect(a.last('state').lead).toBe(a.code);
    expect(a.last('state').max).toBe(PARTY.max);

    b.party('invite', c.code);
    await wait(150);
    expect(c.last('invite')).toBeUndefined();

    a.party('invite', c.code);
    await until(() => c.last('invite'));
    c.party('yes', a.code);
    await until(() => roster(a)?.length === 3);

    b.party('say', 'meet at the rose garden');
    await until(() => a.last('say') && c.last('say'));
    expect(a.last('say')).toEqual({ t: 'say', from: [b.code, 'Bo'], text: 'meet at the rose garden' });
    await wait(100);
    expect(d.last('say')).toBeUndefined();
    expect(b.last('say')).toBeUndefined();
    expect(d.text.some((m) => JSON.stringify(m).includes('rose garden'))).toBe(false);

    a.party('leave');
    await until(() => a.last('state')?.id === null && roster(b)?.length === 2);
    expect(b.last('state').lead).toBe(b.code);

    b.party('kick', c.code);
    await until(() => c.last('note')?.why === 'kicked');
    await until(() => b.last('state')?.id === null && c.last('state')?.id === null);
    for (const p of [a, b, c, d]) p.ws.close(1000);
  }, 20000);

  it('sends a slur or harassment to every member, the sender too, as a generated line, and records the offence', async () => {
    const room = 'party-' + crypto.randomUUID().slice(0, 8);
    const a = await player(room, 'Ann'), b = await player(room, 'Bo');
    a.party('invite', b.code);
    await until(() => b.last('invite'));
    b.party('yes', a.code);
    await until(() => roster(a)?.length === 2);
    b.party('say', 'Ann is so ugly');
    await until(() => a.last('say') && b.last('say'));
    const line = a.last('say').text;
    expect(new Set(sillyLines()).has(line)).toBe(true);
    expect(b.last('say')).toEqual({ t: 'say', from: [b.code, 'Bo'], text: line });
    const row = await until(() => env.DB.prepare("SELECT detail FROM offences WHERE kind = 'harass' AND detail LIKE '%party%' AND detail LIKE '%Ann is so ugly%'").first());
    expect(JSON.parse(row.detail)).toMatchObject({ where: 'party', cat: 'insult' });
    for (const p of [a, b]) p.ws.close(1000);
  }, 20000);

  it('holds at PARTY.max, refuses a member of another party and hides invites from a blocker', async () => {
    const room = 'party-' + crypto.randomUUID().slice(0, 8);
    const ps = [];
    for (let i = 0; i < PARTY.max + 2; i++) ps.push(await player(room, 'P' + i));
    const [lead, ...rest] = ps;
    for (const p of rest.slice(0, PARTY.max - 1)) {
      lead.party('invite', p.code);
      await until(() => p.last('invite'));
      p.party('yes', lead.code);
    }
    await until(() => roster(lead)?.length === PARTY.max);
    const extra = rest[PARTY.max - 1], other = rest[PARTY.max];
    lead.party('invite', extra.code);
    await until(() => lead.last('note')?.why === 'full');
    expect(roster(lead)).toHaveLength(6);

    extra.party('invite', other.code);
    await until(() => other.last('invite'));
    other.party('yes', extra.code);
    await until(() => roster(other)?.length === 2);
    lead.party('leave');
    await until(() => roster(rest[0])?.length === PARTY.max - 1);
    rest[0].party('invite', other.code);
    await until(() => rest[0].last('note')?.why === 'busy');

    expect((await extra.c.call('POST', '/api/friends', { body: { action: 'block', code: lead.code } })).status).toBe(200);
    other.party('leave');
    await until(() => extra.last('state')?.id === null);
    lead.party('invite', extra.code);
    await until(() => lead.last('note')?.why === 'sent');
    await wait(150);
    expect(extra.got().filter((m) => m.t === 'invite').map((m) => m.from[0])).not.toContain(lead.code);
    for (const p of ps) p.ws.close(1000);
  }, 30000);

  it('marks a first party for the joiner and its host, and a first voice use for a seat in the call, from the server', async () => {
    const room = 'party-' + crypto.randomUUID().slice(0, 8);
    const a = await player(room, 'Ann'), b = await player(room, 'Bo'), c = await player(room, 'Cy');
    const marks = async (p) => (await env.DB.prepare('SELECT m.key FROM milestones m JOIN accounts a ON a.id = m.account_id WHERE a.code = ? ORDER BY m.key').bind(p.code).all()).results.map((r) => r.key);
    a.party('invite', b.code);
    await until(() => b.last('invite'));
    expect(await marks(a)).toEqual([]);
    b.party('yes', a.code);
    await until(async () => (await marks(a)).length && (await marks(b)).length);
    b.party('call', 1);
    await until(async () => (await marks(b)).length === 2);
    expect([await marks(a), await marks(b), await marks(c)]).toEqual([['party'], ['party', 'voice'], []]);
    for (const p of [a, b, c]) p.ws.close(1000);
  });

  it('seats one tab per account in the party call and relays signalling only between seated tabs', async () => {
    const room = 'party-' + crypto.randomUUID().slice(0, 8);
    const a = await player(room, 'Ann'), b = await player(room, 'Bo'), c = await player(room, 'Cy'), d = await player(room, 'Di');
    for (const p of [b, c]) {
      a.party('invite', p.code);
      await until(() => p.last('invite'));
      p.party('yes', a.code);
    }
    await until(() => roster(a)?.length === 3);
    const sigs = (p) => p.got().filter((m) => m.t === 'sig');
    a.party('call', 1);
    b.party('call', 1);
    await until(() => a.last('state').call.length === 2 && c.last('state').call.length === 2);
    expect(a.last('state').call).toEqual([[a.code, a.tid], [b.code, b.tid]]);
    expect(b.last('state').you).toBe(b.tid);

    a.party('sig', b.tid, { d: { type: 'offer', sdp: 'v=0' } });
    await until(() => sigs(b).length === 1);
    expect(sigs(b)[0]).toEqual({ t: 'sig', from: a.tid, s: { d: { type: 'offer', sdp: 'v=0' } } });
    a.party('sig', c.tid, { c: {} });
    c.party('sig', a.tid, { c: {} });
    d.party('sig', a.tid, { c: {} });
    a.party('sig', b.tid, { c: { candidate: 'x'.repeat(4000) } });
    await wait(150);
    expect(sigs(c)).toHaveLength(0);
    expect(sigs(a)).toHaveLength(0);
    expect(sigs(b)).toHaveLength(1);

    const a2 = await connect(a.c, room, 'Ann');
    a2.party('call', 1);
    await until(() => b.last('state').call.some((s) => s[1] === a2.tid));
    expect(b.last('state').call).toHaveLength(2);
    b.ws.close(1000);
    await until(() => a2.last('state').call.length === 1);
    a2.party('leave');
    await until(() => c.last('state')?.call?.length === 0 || c.last('state')?.id === null);
    for (const p of [a, a2, c, d]) p.ws.close(1000);
  }, 20000);

  it('runs an SFU seat through the region: pulls only between seated SFU tabs, keeps them through hibernation, closes them when a seat goes', async () => {
    const room = 'party-' + crypto.randomUUID().slice(0, 8);
    const sfu = fakeSfu();
    const a = await player(room, 'Ann'), b = await player(room, 'Bo'), c = await player(room, 'Cy'), d = await player(room, 'Di');
    await runInDurableObject(env.REGION.get(env.REGION.idFromName(regionName(room))), (r) => { r.parties.sfu.api = new SfuApi(env, sfu.fetch); });
    for (const p of [b, c]) {
      a.party('invite', p.code);
      await until(() => p.last('invite'));
      p.party('yes', a.code);
    }
    await until(() => roster(a)?.length === 3);
    const sfus = (p) => p.got().filter((m) => m.t === 'sfu');
    const offer = 'v=0 ' + 'a'.repeat(6000);
    const join = async (p, n = 0) => {
      p.party('call', 1, 1);
      await until(() => p.last('state').call.some((s) => s[1] === p.tid && s[2] === 1));
      p.party('sfu', 'pub', n, offer, '0');
      await until(() => sfus(p).some((m) => m.n === n && m.a));
      p.party('sfu', 'up', n);
    };
    const answer = (p) => { for (const m of sfus(p)) if (m.o && !m.done) { m.done = 1; p.party('sfu', 'ans', m.q, 'v=0 answer sdp'); } };
    await join(a);
    await join(b);
    const offers = await until(() => sfus(a).find((m) => m.o) && sfus(b).find((m) => m.o) && [sfus(a).find((m) => m.o), sfus(b).find((m) => m.o)]);
    expect(Object.values(offers[0].m)).toEqual([b.code]);
    expect(Object.values(offers[1].m)).toEqual([a.code]);
    answer(a);
    answer(b);
    await until(() => sfu.calls.filter((x) => x.path.endsWith('/renegotiate')).length === 2);
    const pubs = sfu.calls.filter((x) => x.body?.tracks?.[0]?.location === 'local');
    expect(pubs).toHaveLength(2);
    expect(pubs[0].body.tracks[0]).toEqual({ location: 'local', mid: '0', trackName: SFU.track });
    const [sa, sb] = pubs.map((x) => x.path.split('/')[2]);
    expect(sfu.pulled(sa)).toEqual([sb]);
    expect(sfu.pulled(sb)).toEqual([sa]);

    const back = await runInDurableObject(env.REGION.get(env.REGION.idFromName(regionName(room))), async (r) => {
      for (const o of r.conns.values()) o.sfu = null;
      await r.parties.woke();
      return [...r.conns.values()].filter((o) => o.sfu).map((o) => [o.tid, o.sfu.sid, o.sfu.up, [...o.sfu.pulls.keys()]]);
    });
    expect(back.sort()).toEqual([[a.tid, sa, true, [sb]], [b.tid, sb, true, [sa]]].sort());
    c.party('sfu', 'pub', 0, offer, '0');
    d.party('sfu', 'pub', 0, offer, '0');
    await wait(150);
    expect(sfus(c)).toHaveLength(0);
    expect(sfus(d)).toHaveLength(0);
    expect(sfu.calls.filter((x) => x.path === '/sessions/new')).toHaveLength(2);

    b.party('call', 0);
    await until(() => sfus(a).some((m) => m.x));
    expect(sfus(a).find((m) => m.x).x).toEqual(Object.keys(offers[0].m));
    await until(() => sfu.pulled(sa).length === 0);
    expect(a.last('state').call).toEqual([[a.code, a.tid, 1]]);

    await join(c);
    await until(() => sfus(a).filter((m) => m.o).length === 2);
    answer(a);
    answer(c);
    await until(() => sfu.pulled(sa).length === 1);
    c.ws.close(1000);
    await until(() => sfu.pulled(sa).length === 0);
    for (const p of [a, b, d]) p.ws.close(1000);
  }, 20000);

  it('sends typed pings near the sender to the party alone, within the rate limit', async () => {
    const room = 'party-' + crypto.randomUUID().slice(0, 8);
    const a = await player(room, 'Ann'), b = await player(room, 'Bo'), c = await player(room, 'Cy'), d = await player(room, 'Di'), e = await player(room, 'Ed');
    a.party('invite', b.code);
    await until(() => b.last('invite'));
    b.party('yes', a.code);
    d.party('invite', e.code);
    await until(() => e.last('invite'));
    e.party('yes', d.code);
    await until(() => roster(a)?.length === 2 && roster(d)?.length === 2);
    const pings = (p) => p.got().filter((m) => m.t === 'ping');
    a.party('ping', 12.345, 3, -40);
    await until(() => pings(b).length === 1);
    expect(pings(b)[0]).toEqual({ t: 'ping', from: a.code, p: [12.3, 3, -40], k: 0 });
    a.party('ping', PARTY.pings.reach + 5, 0, 0);
    a.party('ping', 'x', 0, 0);
    c.party('ping', 1, 0, 1);
    for (let i = 0; i < PARTY.pings.burst + 2; i++) a.party('ping', i, 0, 0, i === 0 ? 4 : 99);
    await wait(200);
    expect(pings(b)).toHaveLength(PARTY.pings.burst);
    expect(pings(b).slice(1).map((m) => m.k)).toEqual([4, 0]);
    for (const p of [a, c, d, e]) expect(pings(p)).toHaveLength(0);
    for (const p of [a, b, c, d, e]) p.ws.close(1000);
  }, 20000);

  it('keeps a dropped member for the grace period, welcomes them back, then lets them go', async () => {
    const room = 'party-' + crypto.randomUUID().slice(0, 8);
    const a = await player(room, 'Ann'), b = await player(room, 'Bo'), c = await player(room, 'Cy');
    for (const p of [b, c]) {
      a.party('invite', p.code);
      await until(() => p.last('invite'));
      p.party('yes', a.code);
    }
    await until(() => roster(a)?.length === 3);
    b.ws.close(1000);
    await until(() => a.last('state').members.find((m) => m[0] === b.code)?.[2] === 0);
    const b2 = await connect(b.c, room, 'Bo');
    await until(() => b2.last('state')?.members?.length === 3);
    expect(a.last('state').members.find((m) => m[0] === b.code)[2]).toBe(1);

    a.ws.close(1000);
    await until(() => roster(c)?.length === 2, 3000);
    expect(c.last('state').lead).toBe(b.code);
    for (const p of [b2, c]) p.ws.close(1000);
  }, 20000);
});
