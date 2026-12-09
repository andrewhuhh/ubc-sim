import { env, runInDurableObject, runDurableObjectAlarm } from 'cloudflare:test';
import { describe, it, expect, vi } from 'vitest';
import worker from '../index.js';
import { client, established } from './helpers.js';
import { SESSION_COOKIE, RT, PRESENCE, VISIT, HOME_ROOM, MODES, unitRoom, regionName, isPass, cleanRoom, mayJoin, presenceRoom, writeState, stateBytes } from '../../src/net/protocol.js';
import { MOVE, TOP } from '../region.js';
import { banAccount } from '../bans.js';
import { presence } from '../social.js';
import { hungOf } from '../../src/activities/residences/hung.js';

const ORIGIN = 'https://ubcsim.test';
const until = async (fn, ms = 2000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const region = (room) => env.REGION.get(env.REGION.idFromName(regionName(room)));
const unit = (p) => region(unitRoom(p.id));
/** The Worker's env with visits switched on (vitest.config.js clears the VISITS var that wrangler.jsonc sets, so every other test runs with visits off). */
const ON = { ...env, VISITS: '1' };
const upgrade = (p, path, e = ON) => worker.fetch(new Request(ORIGIN + path, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + p.jar.token } }), e);

let n = 0;
/** An established account with a name and friend code, and its Presence socket (`got`: what Presence pushed). */
async function person(name = 'P' + ++n) {
  const p = client(ORIGIN, { VISITS: '1' });
  p.id = (await p.call('POST', '/api/session')).data.account.id;
  await established(p.id);
  await p.call('PUT', '/api/profile', { body: { name } });
  p.name = name;
  p.code = (await p.call('GET', '/api/friends')).data.code;
  const res = await upgrade(p, PRESENCE.path);
  p.got = [];
  p.presence = res.webSocket;
  p.presence.accept();
  p.presence.addEventListener('message', (e) => { p.got.push(JSON.parse(e.data)); });
  p.pushed = (kind) => p.got.filter((m) => m[0] === 'v' && m[1] === kind).map((m) => m[2]);
  return p;
}

const befriend = async (a, b) => {
  await a.call('POST', '/api/friends', { body: { action: 'add', code: b.code } });
  await b.call('POST', '/api/friends', { body: { action: 'accept', code: a.code } });
};

const saveOf = async (p) => JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(p.id).first('data'));
const putSave = (p, data) => env.DB.prepare('UPDATE saves SET data = ? WHERE account_id = ?').bind(JSON.stringify(data), p.id).run();
/** Changes the stored home of p by hand, as an econ act would. */
async function setHome(p, fn) {
  const data = await saveOf(p);
  fn(data.sections.home.keys.home);
  await putSave(p, data);
}

/** Gives p a leased unit. */
async function lease(p, unitId = 'brock') {
  await p.call('POST', '/api/econ', { body: { cid: 'v' + p.id, acts: [{ n: 1, t: 'earn', src: 'bluechip', c: 6000 }] } });
  const data = await saveOf(p);
  data.sections.wallet.keys.wallet.cents = 1e6;
  await putSave(p, data);
  const r = await p.call('POST', '/api/econ', { body: { cid: 'v' + p.id, acts: [{ n: 2, t: 'lease', unit: unitId, weeks: 1 }] } });
  expect(r.data.results[0]).toMatchObject({ ok: true });
}

function stateMsg(x, z, tp = 0, mode = 1, y = 500) {
  const a = [1234, x, y, z, 0.5, mode, 3.2, tp];
  const buf = new ArrayBuffer(1 + stateBytes(a));
  const dv = new DataView(buf);
  dv.setUint8(0, 1);
  writeState(dv, 1, a);
  return buf;
}

/** Opens p's socket to a room and says hello at x, z; resolves with the refusal's status when the room says no. */
async function join(p, room, x = 10, z = 10, e = ON) {
  const res = await upgrade(p, RT.path + '?room=' + room, e);
  if (res.status !== 101) return { status: res.status };
  const ws = res.webSocket, s = { status: 101, ws, text: [], closed: 0, x, z };
  ws.accept();
  ws.addEventListener('message', (e) => { if (typeof e.data === 'string' && e.data !== 'pong') s.text.push(JSON.parse(e.data)); });
  ws.addEventListener('close', (e) => { s.closed = e.code; });
  s.welcome = await until(() => s.text.find((m) => m[0] === 'w'));
  s.tid = s.welcome[1];
  s.send = (msg) => ws.send(JSON.stringify([0, msg]));
  s.events = (kind) => s.text.filter((m) => m[0] === 0 && m[1]?.[1] === kind).map((m) => m[1].slice(2));
  s.send(['h', 'id-' + p.name, p.name, { top: 'tee' }, [0, x, 500, z, 0, 0, 0, 0], 0, null, 1]);
  await until(() => runInDurableObject(regionFor(p, room), (r) => [...r.conns.values()].some((o) => o.tid === s.tid && o.hello)));
  return s;
}
const regionFor = (p, room) => (isPass(room) ? env.REGION.get(env.REGION.idFromString(room.slice(room.lastIndexOf('x') + 1))) : region(room));

const post = async (p, op, body) => (await p.call('POST', '/api/visit/' + op, { body })).data;
/** An owner at home with a lease: { o (person), so (their socket in their room) }. */
async function atHome() {
  const o = await person();
  await lease(o);
  return { o, so: await join(o, unitRoom(o.id)) };
}
/** Invites g and takes the invite up; returns the go answer and g's socket in the room. */
async function bring(o, g, friends = true) {
  if (friends) await befriend(o, g);
  const inv = await post(o, 'invite', { code: g.code });
  expect(inv).toMatchObject({ ok: true });
  const go = await post(g, 'go', { id: inv.id });
  expect(go).toMatchObject({ ok: true });
  return { inv, go, sg: await join(g, go.room) };
}
/** Sets the room's clock to t and runs what is due, as the Region's alarm would. */
const at = (o, t) => runInDurableObject(unit(o), async (r) => {
  r.shared.now = () => t;
  await r.shared.alarm();
});
/** The party grace the test Workers run with (vitest.config.js). */
const GRACE = Number(env.PARTY_GRACE_MS);
/** Tells Presence where p is, and waits until it has it. */
async function report(p, room) {
  p.presence.send(JSON.stringify(['p', room, 1, 1, 0]));
  await until(() => runInDurableObject(presence(env), (x) => x.accts.get(p.id)?.room === presenceRoom(room)));
}
/** Puts the others in lead's party in room (lead's socket there is wl); returns their sockets. */
async function partyOf(wl, lead, room, others) {
  const socks = [];
  for (const p of others) {
    const w = await join(p, room);
    wl.ws.send(JSON.stringify([0, ['e', 'party', ['invite', p.code]]]));
    await until(() => w.events('party').some((e) => e[0]?.t === 'invite'));
    w.ws.send(JSON.stringify([0, ['e', 'party', ['yes', lead.code]]]));
    await until(() => w.events('party').some((e) => e[0]?.t === 'state' && e[0].id));
    socks.push(w);
  }
  return socks;
}
const members = (room) => runInDurableObject(region(room), (r) => [...r.parties.list.values()].flatMap((p) => p.members.map((m) => m.account)));
const roomOf = (o, fn) => runInDurableObject(unit(o), (r) => fn(r.shared, r));

describe('dorm visits', () => {
  it('advertises visits on the welcome only while the flag is on, and every call answers off without it', async () => {
    const a = await person();
    const s = await join(a, 'vis-flag');
    expect(s.welcome).toEqual(['w', s.tid, 0, { visits: 1 }]);
    const s2 = await join(a, 'vis-flag2', 10, 10, env);
    expect(s2.welcome).toEqual(['w', s2.tid]);
    s2.send(['e', 'seat', 'bed']);
    for (const op of ['invite', 'ask', 'go', 'remove']) {
      const r = await a.call('POST', '/api/visit/' + op, { body: { code: 'ABCDEFG', id: 'x' } });
      expect(r.data).toMatchObject({ ok: false, err: expect.stringMatching(/^(not_found|expired)$/) });
    }
    const { o } = await atHome(), g = await person();
    const { go } = await bring(o, g);
    expect((await join(g, go.room, 10, 10, env)).status).toBe(403);
    expect(s2.events('seat')).toEqual([]);
    const off = env, h = { Cookie: SESSION_COOKIE + '=' + a.jar.token, 'Content-Type': 'application/json' };
    for (const op of ['invite', 'ask', 'go', 'remove']) {
      const res = await worker.fetch(new Request(ORIGIN + '/api/visit/' + op, { method: 'POST', headers: h, body: '{}' }), off);
      expect(await res.json()).toEqual({ ok: false, err: 'off' });
    }
    expect((await client(ORIGIN).call('POST', '/api/visit/go', { body: {} })).status).toBe(401);
  });

  it('lets a guest in only on an invite, once, and sends them the server copy of the home', async () => {
    const { o, so } = await atHome(), g = await person(), x = await person();
    await befriend(o, g);
    await setHome(o, (h) => Object.assign(h, { paint: 2, dark: 1, items: [{ k: 'catch', id: 'herring', u: 9, at: 5, lk: 1, kg: 0.2 }] }));
    const inv = await post(o, 'invite', { code: g.code });
    expect(inv).toMatchObject({ ok: true, id: expect.stringMatching(/^[0-9a-f]{80}$/) });
    expect(inv.expires - Date.now()).toBeGreaterThan(VISIT.ttl - 5000);
    expect(await until(() => g.pushed('invite')[0])).toEqual({ id: inv.id, from: [o.code, o.name], expires: inv.expires });
    expect(await post(x, 'go', { id: inv.id })).toEqual({ ok: false, err: 'expired' });
    expect(await post(g, 'go', { id: 'f'.repeat(80) })).toEqual({ ok: false, err: 'expired' });
    const go = await post(g, 'go', { id: inv.id });
    expect(go).toMatchObject({ ok: true, owner: [o.code, o.name], home: { unit: 'brock', paint: 2, dark: 1 } });
    expect(go.home.hung).toEqual([{ k: 'catch', id: 'herring', kg: 0.2 }]);
    expect(hungOf({ unit: 'brock', items: [{ k: 'catch', id: 'herring', kg: 0.2, u: 4, at: 1, lk: 1 }] })).toEqual(go.home.hung);
    expect(Object.keys(go.home).sort()).toEqual(expect.arrayContaining(['unit', 'hung']));
    expect(go.home.items ?? go.home.until ?? go.home.since ?? go.home.recall).toBeUndefined();
    expect(JSON.stringify(go)).not.toContain(o.id);
    expect(isPass(go.room) && cleanRoom(go.room) === go.room && presenceRoom(go.room) === HOME_ROOM && !mayJoin(go.room, g.id)).toBe(true);
    expect(await post(g, 'go', { id: inv.id })).toEqual({ ok: false, err: 'expired' });
    expect((await join(x, go.room)).status).toBe(403);
    expect((await join(x, unitRoom(o.id))).status).toBe(403);
    expect((await join(g, unitRoom(o.id))).status).toBe(403);
    const sg = await join(g, go.room);
    expect(sg.status).toBe(101);
    expect(await until(() => sg.events('home')[0])).toEqual([go.home]);
    expect((await upgrade(g, '/api/casino?room=' + go.room)).status).toBe(403);
    await until(() => so.text.some((m) => m[0] === '+' && m[1] === sg.tid));
    expect(await roomOf(o, (s) => [s.count(), s.st.invites.length])).toEqual([2, 0]);
  });

  it('marks a first dorm visit for the guest and for the host from the server, once the guest is in the room', async () => {
    const { o } = await atHome(), g = await person();
    const marks = async (p) => (await env.DB.prepare("SELECT key FROM milestones WHERE account_id = ? AND key IN ('host', 'guest')").bind(p.id).all()).results.map((r) => r.key);
    await befriend(o, g);
    const inv = await post(o, 'invite', { code: g.code });
    const go = await post(g, 'go', { id: inv.id });
    expect(go).toMatchObject({ ok: true });
    expect([await marks(o), await marks(g)]).toEqual([[], []]);
    await join(g, go.room);
    await until(async () => (await marks(g)).length && (await marks(o)).length);
    expect([await marks(o), await marks(g)]).toEqual([['host'], ['guest']]);
  });

  it('expires an invite after its TTL and a place nobody took up', async () => {
    const { o } = await atHome(), g = await person();
    await befriend(o, g);
    const t = Date.now();
    await at(o, t);
    const inv = await post(o, 'invite', { code: g.code });
    expect(inv.expires).toBe(t + VISIT.ttl);
    await at(o, t + VISIT.ttl);
    expect(await post(g, 'go', { id: inv.id })).toEqual({ ok: false, err: 'expired' });
    const again = await post(o, 'invite', { code: g.code });
    const go = await post(g, 'go', { id: again.id });
    expect(go.ok).toBe(true);
    await at(o, t + VISIT.ttl + VISIT.admit);
    expect((await join(g, go.room)).status).toBe(403);
    expect(await roomOf(o, (s) => s.count())).toBe(1);
  });

  it('invites only friends and party members, never across a block or to a banned account, and only from home', async () => {
    const { o, so } = await atHome(), g = await person(), s = await person(), b = await person(), bad = await person(), out = await person();
    expect(await post(o, 'invite', { code: s.code })).toEqual({ ok: false, err: 'not_friend' });
    expect(await post(o, 'invite', { code: o.code })).toEqual({ ok: false, err: 'not_found' });
    expect(await post(o, 'invite', { code: '2222222' })).toEqual({ ok: false, err: 'not_found' });
    await befriend(o, b);
    await b.call('POST', '/api/friends', { body: { action: 'block', code: o.code } });
    expect(await post(o, 'invite', { code: b.code })).toEqual({ ok: false, err: 'blocked' });
    expect(await post(b, 'ask', { code: o.code })).toEqual({ ok: false, err: 'blocked' });
    await befriend(o, bad);
    await banAccount(env, bad.id, { quiet: true });
    expect(await post(o, 'invite', { code: bad.code })).toEqual({ ok: false, err: 'blocked' });
    await befriend(out, g);
    expect(await post(out, 'invite', { code: g.code })).toEqual({ ok: false, err: 'not_home' });
    await lease(out);
    expect(await post(out, 'invite', { code: g.code })).toEqual({ ok: false, err: 'not_home' });
    await befriend(o, g);
    await setHome(o, (h) => { h.until = Date.now() - 1; });
    expect(await post(o, 'invite', { code: g.code })).toEqual({ ok: false, err: 'not_home' });
    await setHome(o, (h) => { h.until = Date.now() + 1e7; });
    // A party member who is no friend: o and s share a party in a world room, s's Presence says where.
    const wo = await join(o, 'vis-party'), ws = await join(s, 'vis-party');
    wo.ws.send(JSON.stringify([0, ['e', 'party', ['invite', s.code]]]));
    await until(() => ws.events('party').some((e) => e[0]?.t === 'invite'));
    ws.ws.send(JSON.stringify([0, ['e', 'party', ['yes', o.code]]]));
    await until(() => ws.events('party').some((e) => e[0]?.t === 'state' && e[0].id));
    s.presence.send(JSON.stringify(['p', 'vis-party', 1, 1, 0]));
    await until(() => runInDurableObject(presence(env), (p) => p.accts.get(s.id)?.room === 'vis-party'));
    expect(await post(o, 'invite', { code: s.code })).toMatchObject({ ok: true });
    expect(so.closed).toBe(0);
  });

  it('keeps a host in their party while they sit in their unit, lists it for them and lets a non-friend member in after twice the grace', async () => {
    const o = await person(), s = await person(), b = await person(), c = await person(), bad = await person(), x = await person();
    await lease(o);
    const room = 'vis-host-' + crypto.randomUUID().slice(0, 8), wo = await join(o, room), socks = await partyOf(wo, o, room, [s, b, c, bad]);
    await report(o, room);
    expect(await post(o, 'invite', { code: x.code })).toEqual({ ok: false, err: 'not_party' });
    wo.ws.close(1000);
    const so = await join(o, unitRoom(o.id));
    await report(o, unitRoom(o.id));
    await until(() => socks[0].events('party').at(-1)?.[0]?.members?.find((m) => m[0] === o.code)?.[2] === 0);
    await sleep(GRACE * 2 + 300);
    expect(await members(room)).toHaveLength(5);
    expect(await runInDurableObject(region(room), (r) => r.parties.of.get(o.id).members.find((m) => m.account === o.id).home > 0)).toBe(true);
    expect(socks[0].events('party').at(-1)[0].lead).toBe(o.code);
    expect(await post(o, 'invite', { code: s.code })).toMatchObject({ ok: true });
    expect(await post(o, 'invite', { code: x.code })).toEqual({ ok: false, err: 'not_party' });
    const all = (await post(o, 'party')).members;
    expect(all.map((m) => m[0]).sort()).toEqual([s, b, c, bad].map((p) => p.code).sort());
    expect(all.find((m) => m[0] === s.code)).toEqual([s.code, s.name, 1]);
    expect(JSON.stringify(all)).not.toMatch(new RegExp([o, s, b, c, bad].map((p) => p.id).join('|')));

    await b.call('POST', '/api/friends', { body: { action: 'block', code: o.code } });
    await o.call('POST', '/api/friends', { body: { action: 'block', code: c.code } });
    await banAccount(env, bad.id, { quiet: true });
    expect(await post(o, 'invite', { code: b.code })).toEqual({ ok: false, err: 'blocked' });
    expect(await post(o, 'invite', { code: c.code })).toEqual({ ok: false, err: 'blocked' });
    expect(await post(o, 'invite', { code: bad.code })).toEqual({ ok: false, err: 'blocked' });
    expect((await post(o, 'party')).members).toEqual([[s.code, s.name, 1]]);
    expect(await post(x, 'party')).toEqual({ ok: true, members: [] });
    expect((await client(ORIGIN, { VISITS: '1' }).call('POST', '/api/visit/party')).status).toBe(401);
    let last = null;
    for (let i = 0; i < VISIT.rate.burst + 1; i++) last = await post(o, 'party');
    expect(last).toEqual({ ok: false, err: 'rate' });

    const back = await join(o, room);
    await until(() => back.events('party').at(-1)?.[0]?.members?.find((m) => m[0] === o.code)?.[2] === 1);
    expect(await runInDurableObject(region(room), (r) => r.parties.of.get(o.id).members.find((m) => m.account === o.id))).toEqual({ account: o.id, code: o.code, name: o.name, off: 0 });
    expect(so.closed).toBe(0);
  }, 20000);

  it('drops a host who goes offline or leaves their unit for somewhere else a grace later, and ends a party of hosts with nobody connected', async () => {
    const o = await person(), s = await person(), t = await person();
    const room = 'vis-host-' + crypto.randomUUID().slice(0, 8), wo = await join(o, room), [ws, wt] = await partyOf(wo, o, room, [s, t]);
    for (const [p, w] of [[o, wo], [s, ws], [t, wt]]) {
      await report(p, room);
      w.ws.close(1000);
      await report(p, unitRoom(p.id));
    }
    await sleep(GRACE * 2 + 300);
    expect(await members(room)).toHaveLength(3);
    expect(await runInDurableObject(region(room), async (r, state) => [r.conns.size, (await state.storage.getAlarm()) > 0, r.parties.due() > 0])).toEqual([0, true, true]);

    await report(t, 'vis-elsewhere');
    await until(async () => (await members(room)).length === 2, 4000);
    expect(await runInDurableObject(region(room), (r) => r.parties.of.has(t.id))).toBe(false);
    expect(await post(o, 'invite', { code: t.code })).toEqual({ ok: false, err: 'not_party' });

    o.presence.close(1000);
    await until(() => runInDurableObject(presence(env), (p) => !p.accts.has(o.id)));
    const gone = Date.now();
    await until(async () => (await members(room)).length === 0, 4000);
    expect(Date.now() - gone).toBeGreaterThanOrEqual(GRACE - 50);
    expect(await runInDurableObject(region(room), (r) => [r.parties.list.size, r.parties.of.size, r.parties.due()])).toEqual([0, 0, null]);
    expect(await post(s, 'party')).toEqual({ ok: true, members: [] });
  }, 20000);

  it('asks a friend at home, once a minute', async () => {
    const { o } = await atHome(), g = await person(), away = await person();
    await befriend(o, g);
    await befriend(away, g);
    expect(await post(g, 'ask', { code: away.code })).toEqual({ ok: false, err: 'away' });
    expect(await post(away, 'ask', { code: o.code })).toEqual({ ok: false, err: 'not_friend' });
    const t = Date.now();
    await at(o, t);
    expect(await post(g, 'ask', { code: o.code })).toEqual({ ok: true });
    expect(await until(() => o.pushed('ask')[0])).toEqual({ from: [g.code, g.name] });
    expect(await post(g, 'ask', { code: o.code })).toEqual({ ok: false, err: 'rate' });
    await at(o, t + VISIT.ask);
    expect(await post(g, 'ask', { code: o.code })).toEqual({ ok: true });
  });

  it('holds an owner to five outstanding invites and ten a minute, and replaces an invite to the same guest', async () => {
    const { o } = await atHome(), gs = [];
    for (let i = 0; i < 6; i++) gs.push(await person());
    for (const g of gs) await befriend(o, g);
    const t = Date.now();
    await at(o, t);
    const first = await post(o, 'invite', { code: gs[0].code });
    const second = await post(o, 'invite', { code: gs[0].code });
    expect(second.id).not.toBe(first.id);
    expect(await until(() => gs[0].pushed('void')[0])).toEqual({ id: first.id });
    expect(await post(gs[0], 'go', { id: first.id })).toEqual({ ok: false, err: 'expired' });
    for (const g of gs.slice(1, 5)) expect(await post(o, 'invite', { code: g.code })).toMatchObject({ ok: true });
    expect(await roomOf(o, (s) => s.st.invites.length)).toBe(VISIT.invites);
    expect(await post(o, 'invite', { code: gs[5].code })).toEqual({ ok: false, err: 'outstanding' });
    for (let i = 6; i < VISIT.rate.burst; i++) expect(await post(o, 'invite', { code: gs[0].code })).toMatchObject({ ok: true });
    expect(await post(o, 'invite', { code: gs[0].code })).toEqual({ ok: false, err: 'rate' });
    await at(o, t + VISIT.rate.ms);
    expect(await post(o, 'invite', { code: gs[0].code })).toMatchObject({ ok: true });
    expect(await post(o, 'invite', { code: gs[0].code })).toEqual({ ok: false, err: 'rate' });
  });

  it('caps a room at four accounts', async () => {
    const { o } = await atHome(), gs = [];
    for (let i = 0; i < 5; i++) gs.push(await person());
    for (const g of gs) await befriend(o, g);
    const invs = [];
    for (const g of gs.slice(0, 4)) invs.push(await post(o, 'invite', { code: g.code }));
    const ins = [];
    for (let i = 0; i < 3; i++) {
      const go = await post(gs[i], 'go', { id: invs[i].id });
      ins.push(await join(gs[i], go.room));
    }
    expect(await roomOf(o, (s) => s.count())).toBe(VISIT.cap);
    expect(await post(gs[3], 'go', { id: invs[3].id })).toEqual({ ok: false, err: 'full' });
    expect(await post(o, 'invite', { code: gs[4].code })).toEqual({ ok: false, err: 'full' });
    ins[0].send(['e', 'visit', 'leave']);
    await until(() => ins[0].closed === VISIT.close);
    expect(await roomOf(o, (s, r) => [s.count(), r.conns.size])).toEqual([3, 3]);
    const go = await post(gs[3], 'go', { id: invs[3].id });
    expect(go.ok).toBe(true);
    expect((await join(gs[3], go.room)).status).toBe(101);
  });

  it('arbitrates seats: one a seat, two on the bed, freed on a new claim, null or leaving', async () => {
    const { o, so } = await atHome(), a = await person(), b = await person();
    const { sg: sa } = await bring(o, a), { sg: sb } = await bring(o, b);
    const claim = async (s, key) => {
      const n0 = s.events('seat').length;
      s.send(['e', 'seat', key]);
      return (await until(() => s.events('seat')[n0]))[1];
    };
    expect(await claim(sa, 'chair:1')).toBe(1);
    expect(await claim(sb, 'chair:1')).toBe(0);
    expect(await claim(so, 'chair:1')).toBe(0);
    expect(await claim(sa, 'chair:1')).toBe(1);
    expect(await claim(so, 'bed')).toBe(1);
    expect(await claim(sb, 'bed')).toBe(1);
    expect(await claim(sa, 'bed')).toBe(0);
    expect(await claim(so, 'chair:1')).toBe(0);
    sb.send(['e', 'seat', null]);
    expect(await claim(sa, 'bed')).toBe(1);
    expect(await claim(sb, 'chair:1')).toBe(1);
    sb.ws.close(1000);
    await until(() => roomOf(o, (s, r) => ![...r.conns.values()].some((c) => c.tid === sb.tid)));
    expect(await claim(so, 'chair:1')).toBe(1);
    sa.send(['e', 'seat', 'Bad Key!']);
    sa.ws.send(JSON.stringify([so.tid, ['e', 'seat', 'bed', 0]]));
    sa.ws.send(JSON.stringify([0, ['e', 'home', { unit: 'x' }]]));
    sa.ws.send(JSON.stringify([0, ['e', 'visitend', { why: 'left', in: 0 }]]));
    expect(await claim(sa, 'sofa:1:2')).toBe(1);
    expect(await roomOf(o, (s, r) => r.conns.get(sa.tid).ws.deserializeAttachment().seat)).toBe('sofa:1:2');
    expect(so.events('home').length + so.events('visitend').length).toBe(0);
    expect(so.text.some((m) => m[0] === sa.tid && m[1]?.[1] === 'seat')).toBe(false);
  });

  it('keeps the room through the owner\'s reload grace, then gives notice, voids invites and puts guests out', async () => {
    const { o, so } = await atHome(), g = await person(), late = await person();
    const { sg, go } = await bring(o, g);
    await befriend(o, late);
    const t = Date.now();
    await at(o, t);
    so.ws.close(1000);
    await until(() => roomOf(o, (s) => s.st.away === t));
    await at(o, t + VISIT.grace - 1);
    expect(sg.events('visitend')).toEqual([]);
    const back = await join(o, unitRoom(o.id));
    expect(await roomOf(o, (s) => s.st.away)).toBe(0);
    await at(o, t + VISIT.grace * 3);
    expect(sg.events('visitend')).toEqual([]);
    const inv = await post(o, 'invite', { code: late.code });
    const t2 = t + VISIT.grace * 4;
    await at(o, t2);
    back.ws.close(1000);
    await until(() => roomOf(o, (s) => s.st.away === t2));
    expect(await post(late, 'go', { id: inv.id })).toEqual({ ok: false, err: 'gone' });
    await at(o, t2 + VISIT.grace);
    expect(await until(() => sg.events('visitend')[0])).toEqual([{ why: 'left', in: VISIT.notice }]);
    expect(await until(() => late.pushed('void')[0])).toEqual({ id: inv.id });
    expect(await post(late, 'go', { id: inv.id })).toEqual({ ok: false, err: 'expired' });
    // The owner back inside the notice takes it back.
    const again = await join(o, unitRoom(o.id));
    expect(await until(() => sg.events('visitend')[1])).toEqual([null]);
    await at(o, t2 + VISIT.grace + VISIT.notice * 2);
    expect(sg.closed).toBe(0);
    const t3 = t2 + VISIT.grace * 3;
    await at(o, t3);
    again.ws.close(1000);
    await until(() => roomOf(o, (s) => s.st.away === t3));
    await at(o, t3 + VISIT.grace);
    await until(() => sg.events('visitend').length === 3);
    await at(o, t3 + VISIT.grace + VISIT.notice - 1);
    expect(sg.closed).toBe(0);
    await at(o, t3 + VISIT.grace + VISIT.notice);
    await until(() => sg.closed === VISIT.close);
    expect(await roomOf(o, (s, r) => [s.count(), r.conns.size, s.due()])).toEqual([1, 0, null]);
    expect((await join(g, go.room)).status).toBe(403);
  });

  it('wakes on the alarm for the owner\'s grace even with nobody connected', async () => {
    const { o, so } = await atHome(), g = await person();
    await befriend(o, g);
    await post(o, 'invite', { code: g.code });
    so.ws.close(1000);
    await until(() => roomOf(o, (s) => s.st.away > 0));
    const away = await roomOf(o, (s) => s.st.away);
    expect(await until(() => runInDurableObject(unit(o), (r, state) => state.storage.getAlarm()))).toBeLessThanOrEqual(away + VISIT.grace);
    await runDurableObjectAlarm(unit(o));
    expect(await runInDurableObject(unit(o), (r, state) => state.storage.getAlarm())).toBe(away + VISIT.grace);
    expect(await roomOf(o, (s, r) => r.conns.size)).toBe(0);
  });

  it('lets a guest reload within the grace, and frees the place after it or on leave', async () => {
    const { o } = await atHome(), g = await person();
    const { sg, go } = await bring(o, g);
    const t = Date.now();
    await at(o, t);
    sg.ws.close(1000);
    await until(() => roomOf(o, (s) => s.st.members[g.id]?.off === t));
    await at(o, t + VISIT.grace - 1);
    const s2 = await join(g, go.room);
    expect(s2.status).toBe(101);
    expect(await until(() => s2.events('home')[0])).toEqual([go.home]);
    const second = await join(g, go.room);
    expect(second.status).toBe(101);
    s2.ws.close(1000);
    await until(() => roomOf(o, (s, r) => !r.conns.has(s2.tid)));
    expect(await roomOf(o, (s) => s.st.members[g.id])).toEqual({ off: 0 });
    await at(o, t + VISIT.grace);
    second.ws.close(1000);
    await until(() => roomOf(o, (s) => s.st.members[g.id]?.off > 0));
    await at(o, t + VISIT.grace * 2);
    expect(await roomOf(o, (s) => s.count())).toBe(1);
    expect((await join(g, go.room)).status).toBe(403);
  });

  it('puts a guest out when the owner removes them or either blocks the other', async () => {
    const { o } = await atHome(), a = await person(), b = await person(), c = await person();
    const { sg: sa, go } = await bring(o, a), { sg: sb } = await bring(o, b);
    await befriend(o, c);
    const inv = await post(o, 'invite', { code: c.code });
    expect(await post(a, 'remove', { code: b.code })).toEqual({ ok: false, err: 'not_here' });
    expect(await post(o, 'remove', { code: c.code })).toEqual({ ok: false, err: 'not_here' });
    expect(await post(o, 'remove', { code: a.code })).toEqual({ ok: true });
    await until(() => sa.closed === VISIT.close);
    expect(sa.events('visitend')).toEqual([[{ why: 'removed', in: 0 }]]);
    expect((await join(a, go.room)).status).toBe(403);
    await b.call('POST', '/api/friends', { body: { action: 'block', code: o.code } });
    await until(() => sb.closed === VISIT.close);
    expect(sb.events('visitend')).toEqual([[{ why: 'blocked', in: 0 }]]);
    await o.call('POST', '/api/friends', { body: { action: 'block', code: c.code } });
    expect(await until(() => c.pushed('void')[0])).toEqual({ id: inv.id });
    expect(await post(c, 'go', { id: inv.id })).toEqual({ ok: false, err: 'expired' });
    expect(await roomOf(o, (s) => s.count())).toBe(1);
  });

  it('traces an eviction and a seat refusal as tagged JSON lines that never name an account', async () => {
    const { o } = await atHome(), a = await person(), b = await person();
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const lines = () => log.mock.calls.map((c) => c[0]).filter((l) => typeof l === 'string' && l.startsWith('{"t":"visit"'));
      const of = (ev) => lines().map((l) => JSON.parse(l)).filter((l) => l.ev === ev);
      const { sg: sa } = await bring(o, a), { sg: sb, go } = await bring(o, b);
      expect(of('invite')).toEqual([0, 1].map((guests) => ({ t: 'visit', ev: 'invite', kind: 'unit', guests, op: 'created', n: 1, out: 1 })));
      expect(of('admit')).toEqual([{ t: 'visit', ev: 'admit', kind: 'unit', guests: 1, g: 1 }, { t: 'visit', ev: 'admit', kind: 'unit', guests: 2, g: 2 }]);
      expect(of('join').map((l) => [l.tid, l.g])).toEqual([[sa.tid, 1], [sb.tid, 2]]);
      sa.send(['e', 'seat', 'chair:1']);
      await until(() => sa.events('seat')[0]);
      sb.send(['e', 'seat', 'chair:1']);
      expect((await until(() => sb.events('seat')[0]))[1]).toBe(0);
      const [seat] = of('seat_refused');
      expect(seat).toEqual({ t: 'visit', ev: 'seat_refused', kind: 'unit', guests: 2, seat: 'chair:1', held: 1, tid: sb.tid, g: 2, ms: expect.any(Number) });
      expect(of('seat_refused')).toHaveLength(1);
      expect(await post(o, 'remove', { code: b.code })).toEqual({ ok: true });
      await until(() => sb.closed === VISIT.close);
      expect(of('visitend')).toEqual([{ t: 'visit', ev: 'visitend', kind: 'unit', guests: 1, why: 'removed', in: 0, n: 1, g: 2 }]);
      expect(of('close')).toEqual([{ t: 'visit', ev: 'close', kind: 'unit', guests: 1, code: VISIT.close, why: 'removed', tid: sb.tid, g: 2, ms: expect.any(Number) }]);
      expect(of('evict')).toEqual([{ t: 'visit', ev: 'evict', kind: 'unit', guests: 1, why: 'removed', g: 2, ms: expect.any(Number), tids: [sb.tid] }]);
      expect((await join(b, go.room)).status).toBe(403);
      expect(of('refuse')).toEqual([{ t: 'visit', ev: 'refuse', kind: 'unit', guests: 1, at: 'socket', why: 'not_invited', g: null }]);
      const all = lines().join('\n');
      expect(lines().length).toBeGreaterThanOrEqual(10);
      for (const p of [o, a, b]) for (const secret of [p.id, p.code, p.name, p.jar.token, go.room, go.room.slice(-64)]) expect(secret && all.includes(secret)).toBe(false);
    } finally {
      log.mockRestore();
    }
  });

  it('refuses Go across a block made after the invite', async () => {
    const { o } = await atHome(), g = await person();
    await befriend(o, g);
    const inv = await post(o, 'invite', { code: g.code });
    await env.DB.prepare('INSERT INTO blocks (account_id, blocked_id, created_at) VALUES (?, ?, ?)').bind(g.id, o.id, Date.now()).run();
    expect(await post(g, 'go', { id: inv.id })).toEqual({ ok: false, err: 'blocked' });
    expect(await roomOf(o, (s) => s.st.invites.length)).toBe(0);
  });

  it('sends guests every change to the home and ends the visit when the lease ends or the home moves', async () => {
    const { o, so } = await atHome(), g = await person();
    const { sg, go } = await bring(o, g);
    await until(() => sg.events('home').length === 1);
    const t = Date.now();
    await at(o, t);
    await setHome(o, (h) => { h.dark = 1; });
    sg.send(['e', 'visit', 'home']);
    so.send(['e', 'visit', 'home']);
    expect(await until(() => sg.events('home')[1])).toEqual([{ ...go.home, dark: 1 }]);
    // Without a word from the owner's client, the minute's alarm reads it again.
    await setHome(o, (h) => { h.paint = 3; });
    await at(o, t + 61000);
    expect(await until(() => sg.events('home')[2])).toEqual([{ ...go.home, dark: 1, paint: 3 }]);
    await at(o, t + 125000);
    expect(sg.events('home').length).toBe(3);
    // The lease's end is on the alarm.
    const until0 = (await saveOf(o)).sections.home.keys.home.until;
    expect(await roomOf(o, (s) => [s.st.lease, s.due()])).toEqual([until0, until0]);
    await at(o, until0);
    await until(() => sg.closed === VISIT.close);
    expect(sg.events('visitend')).toEqual([[{ why: 'lease', in: 0 }]]);
    expect((await join(g, go.room)).status).toBe(403);
    expect(so.closed).toBe(0);
    // Moved to another building of the residence.
    await at(o, t);
    await setHome(o, (h) => { h.until = t + 1e9; });
    const { sg: s2 } = await bring(o, g, false);
    await setHome(o, (h) => { h.b = 'brocknorth'; });
    await at(o, t + 5000);
    so.send(['e', 'visit', 'home']);
    await until(() => s2.closed === VISIT.close);
    expect(s2.events('visitend')).toEqual([[{ why: 'moved', in: 0 }]]);
    // Sold: no home at all.
    const { sg: s3, go: go3 } = await bring(o, g, false);
    expect(go3.home.b).toBe('brocknorth');
    await setHome(o, (h) => { h.unit = null; });
    await at(o, t + 10000);
    so.send(['e', 'visit', 'home']);
    await until(() => s3.closed === VISIT.close);
    expect(s3.events('visitend')).toEqual([[{ why: 'lease', in: 0 }]]);
  });

  it('holds a guest to the movement checks inside the room, with no flag for coming in', async () => {
    const { o } = await atHome(), g = await person();
    const { sg } = await bring(o, g);
    const res = await runInDurableObject(unit(o), (r) => {
      const c = r.conns.get(sg.tid), took = [];
      const step = (t, x, tp = 0) => {
        r.clock = () => t;
        r.state(c, stateMsg(x, 10, tp));
        took.push(c.pos.x === Math.fround(x));
      };
      step(1000, 12);
      const entry = Object.keys(c.flags);
      step(2000, 12 + TOP.walk * MOVE.slack * 0.9);
      step(2100, 400);
      step(2200, 12 + TOP.walk * MOVE.slack * 0.9 + 1);
      step(2300, 5000, 0);
      return { took, entry, flags: Object.keys(c.flags), pos: c.pos.x, mode: MODES[c.mv.mode] };
    });
    expect(res.entry).toEqual([]);
    expect(res.took).toEqual([true, true, false, true, false]);
    expect(res.flags).toEqual(['teleport']);
    const logged = await until(() => env.DB.prepare("SELECT kind FROM anomalies WHERE account_id = ? AND kind = 'rt_teleport'").bind(g.id).first());
    expect(logged.kind).toBe('rt_teleport');
  });

  it('keeps Nearby chat in the room, logs it as realm:unit and does not mirror it', async () => {
    const { o, so } = await atHome(), g = await person(), w = await person();
    const { sg } = await bring(o, g);
    const sw = await join(w, 'vis-chat'), ow = await join(await person(), 'vis-chat');
    await runInDurableObject(unit(o), (r) => {
      r.mirror = [];
      r.chatMirror.chat = (...a) => r.mirror.push(['chat', a[1]]);
      r.chatMirror.joined = () => r.mirror.push(['joined']);
    });
    await until(() => so.text.some((m) => m[0] === '+' && m[1] === sg.tid));
    sg.ws.send(JSON.stringify([0, ['e', 'chat', 'hello from the dorm']]));
    const line = await until(() => so.text.find((m) => m[1]?.[1] === 'chat'));
    expect(line).toEqual([sg.tid, ['e', 'chat', 'hello from the dorm'], ['id-' + g.name, g.name, g.code]]);
    sw.ws.send(JSON.stringify([0, ['e', 'chat', 'hello from campus']]));
    await until(() => ow.text.some((m) => m[1]?.[1] === 'chat'));
    await sleep(60);
    expect([sw, ow].some((s) => s.text.some((m) => m[1]?.[2] === 'hello from the dorm'))).toBe(false);
    expect([so, sg].some((s) => s.text.some((m) => m[1]?.[2] === 'hello from campus'))).toBe(false);
    await runInDurableObject(unit(o), (r) => r.chatLog.flush());
    const rows = (await env.DB.prepare('SELECT room, account_id, text, verdict FROM chat_log WHERE account_id = ?').bind(g.id).all()).results;
    expect(rows).toEqual([{ room: HOME_ROOM, account_id: g.id, text: 'hello from the dorm', verdict: 'ok' }]);
    expect(await runInDurableObject(unit(o), (r) => [r.mirror, r.mirrored, r.shared.channel])).toEqual([[], false, HOME_ROOM]);
    expect(await runInDurableObject(region('vis-chat'), (r) => [r.mirrored, r.shared.channel])).toEqual([true, 'vis-chat']);
    // A muted guest may stay but not chat.
    await runInDurableObject(unit(o), (r) => r.mute(g.id, -1));
    sg.ws.send(JSON.stringify([0, ['e', 'chat', 'still here']]));
    expect(await until(() => sg.events('muted')[0])).toEqual([-1]);
    expect(sg.closed).toBe(0);
    // A report made in the room attaches the reported player's lines there.
    o.presence.send(JSON.stringify(['p', unitRoom(o.id), 1, 1, 0]));
    await until(() => runInDurableObject(presence(env), (p) => p.accts.get(o.id)?.room === HOME_ROOM));
    expect((await o.call('POST', '/api/report', { body: { code: g.code, reason: 'harassment', lines: ['hello from the dorm'] } })).status).toBe(201);
    const d = JSON.parse((await env.DB.prepare("SELECT detail FROM anomalies WHERE account_id = ? AND kind = 'chat_report'").bind(o.id).first()).detail);
    expect(d.log.map((l) => [l.room, l.text])).toEqual([[HOME_ROOM, 'hello from the dorm'], [HOME_ROOM, 'still here']]);
  });

  it('shows friends realm:unit without an account and reaches a visitor with a ban', async () => {
    const { o } = await atHome(), g = await person();
    const { sg, go } = await bring(o, g);
    g.presence.send(JSON.stringify(['p', go.room, 5, 6, 0]));
    expect(await until(() => o.got.find((m) => m[0] === 'f' && m[1].some((e) => e[0] === g.code && e[1])))).toEqual(['f', [[g.code, HOME_ROOM, 5, 6, 0]]]);
    expect(await runInDurableObject(presence(env), (p) => p.where(g.id))).toMatchObject({ room: HOME_ROOM, pass: go.room });
    await banAccount(env, g.id, { quiet: true });
    await until(() => sg.closed > 0);
    expect(await roomOf(o, (s, r) => [...r.conns.values()].some((c) => c.account === g.id))).toBe(false);
  });

  it('runs a hub as one more kind of the same room: open entry up to its cap, no owner', async () => {
    const a = await person(), b = await person(), c = await person();
    await runInDurableObject(region('vis-hub'), (r) => { r.shared.kind = { owner: false, entry: 'open', cap: 2, seats: { booth: 2 }, mirror: true, channel: 'hub' }; });
    const sa = await join(a, 'vis-hub'), sb = await join(b, 'vis-hub');
    expect((await join(c, 'vis-hub')).status).toBe(403);
    expect((await join(a, 'vis-hub')).status).toBe(101);
    sa.send(['e', 'seat', 'booth']);
    sb.send(['e', 'seat', 'booth']);
    expect(await until(() => sb.events('seat')[0])).toEqual(['booth', 1]);
    sb.ws.close(1000);
    await until(() => runInDurableObject(region('vis-hub'), (r) => r.shared.count() === 1));
    expect((await join(c, 'vis-hub')).status).toBe(101);
    expect(await runInDurableObject(region('vis-hub'), (r) => [r.shared.channel, r.mirrored, r.shared.st, r.shared.due()])).toEqual(['hub', true, null, null]);
  });
});
