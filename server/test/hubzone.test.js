import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect, vi } from 'vitest';
import worker from '../index.js';
import { client, established } from './helpers.js';
import { SESSION_COOKIE, RT, PRESENCE, MODES, regionName, writeState, stateBytes } from '../../src/net/protocol.js';
import { HUB, HUBS, hubOf, hubDoor, inHub, hubLevel } from '../../src/interiors/hubdata.js';
import { MOVE, TOP } from '../region.js';

const ORIGIN = 'https://ubcsim.test';
const until = async (fn, ms = 3000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const region = (room) => env.REGION.get(env.REGION.idFromName(regionName(room)));
/** The Worker's env with hub zones switched on (vitest.config.js clears the HUBS var that wrangler.jsonc sets, so every other test runs with them off). */
const ON = { ...env, HUBS: '1' };
const NEST = HUBS.nest, [SOUTH, EAST] = NEST.doors, IN = HUB.realmY;
const MODE = (name) => MODES.indexOf(name);
/** A spot `m` metres inside a door. */
const inside = (d, m = 2) => [d.x - d.nx * m, d.z - d.nz * m];

function stateMsg(x, y, z, tp = 0, mode = 1) {
  const a = [1234, x, y, z, 0.5, mode, 3.2, tp];
  const buf = new ArrayBuffer(1 + stateBytes(a));
  const dv = new DataView(buf);
  dv.setUint8(0, 1);
  writeState(dv, 1, a);
  return buf;
}

let n = 0;
/** A named player in `room` at (x, z) on the Nest's doorstep height, with a region socket and a presence socket; staff at Mod unless `role` says otherwise (null: a player), with any extra request `headers`. */
async function player(room, x = SOUTH.x, z = SOUTH.z, e = ON, role = 'mod', headers = {}) {
  const c = client(ORIGIN), name = 'Hub' + ++n;
  const id = (await c.call('POST', '/api/session')).data.account.id;
  await established(id);
  await c.call('PUT', '/api/profile', { body: { name } });
  if (role) await env.DB.prepare('UPDATE accounts SET role = ? WHERE id = ?').bind(role, id).run();
  const code = (await c.call('GET', '/api/friends')).data.code;
  const head = { headers: { ...headers, Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } };
  const ws = (await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, head), e)).webSocket;
  const pws = (await worker.fetch(new Request(ORIGIN + PRESENCE.path, head), e)).webSocket;
  const p = { c, id, code, name, room, text: [], pres: [], bin: [], tp: 0 };
  ws.accept();
  pws.accept();
  ws.addEventListener('message', (m) => { typeof m.data === 'string' ? m.data !== 'pong' && p.text.push(JSON.parse(m.data)) : p.bin.push(new Uint8Array(m.data)); });
  pws.addEventListener('message', (m) => p.pres.push(JSON.parse(m.data)));
  p.welcome = await until(() => p.text.find((m) => m[0] === 'w'));
  p.tid = p.welcome[1];
  p.send = (msg) => ws.send(JSON.stringify([0, msg]));
  p.pres1 = (m) => pws.send(JSON.stringify(m));
  p.events = (kind) => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === kind).map((m) => m[1][2]);
  p.seats = () => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'seat').map((m) => m[1].slice(2));
  p.say = (text, scope) => p.send(scope ? ['e', 'chat', text, scope] : ['e', 'chat', text]);
  p.heard = () => p.text.filter((m) => m[0] !== 0 && m[1]?.[1] === 'chat').map((m) => m[1][2]);
  p.party = (op, ...args) => p.send(['e', 'party', [op, ...args]]);
  p.partyOf = (t) => p.events('party').filter((m) => m?.t === t);
  p.roster = () => p.partyOf('state').at(-1);
  p.came = (o) => p.text.some((m) => m[0] === '+' && m[1] === o.tid);
  p.went = (o) => p.text.filter((m) => m[0] === '-' && m[1] === o.tid).length;
  p.state = (x, y, z, mode = 1, tp = p.tp) => ws.send(stateMsg(x, y, z, tp, mode));
  p.conn = (fn) => runInDurableObject(region(room), (r) => fn(r.conns.get(p.tid), r));
  p.send(['h', 'id-' + name, name, { top: 'tee' }, [0, x, NEST.y, z, 0, 0, 0, 0], 0, null, 1]);
  await until(() => p.conn((o) => !!o?.hello));
  return p;
}

/** Asks p into the Nest at door index `door` and lands them `m` metres inside it at height `y` over Level 1. */
async function enter(p, door = 0, y = 0, m = 2) {
  const before = p.events('hub').length;
  p.send(['e', 'hub', [1, 'nest', door]]);
  await until(() => p.events('hub').length > before);
  expect(p.events('hub').at(-1)).toEqual([1, 'nest', door]);
  const [x, z] = inside(NEST.doors[door], m);
  p.state(x, IN + y, z, 1, ++p.tp);
  await until(() => p.conn((o) => !o.cross && o.pos.y === Math.fround(IN + y)));
}

/** Asks p out and lands them at the door the region names; resolves with the region's answer. */
async function leave(p) {
  const before = p.events('hub').length;
  p.send(['e', 'hub', [0]]);
  await until(() => p.events('hub').length > before);
  const out = p.events('hub').at(-1), d = NEST.doors[out[1]];
  p.state(d.x, NEST.y, d.z, 1, ++p.tp);
  await until(() => p.conn((o) => !o.cross));
  return out;
}

const flagsOf = (p) => p.conn((o) => Object.keys(o.flags));
let rooms = 0;
const room = () => 'hub-t' + ++rooms;

describe('hub data', () => {
  it('names the Nest, holds its doors on its footprint and tells its floors apart', () => {
    expect(hubOf('nest')).toBe(NEST);
    expect(hubOf('toString')).toBe(null);
    expect(NEST.name).toBe('the Nest');
    expect(NEST.cap).toBeGreaterThanOrEqual(64);
    expect(NEST.cap).toBeLessThanOrEqual(100);
    NEST.doors.forEach((d, i) => {
      expect(hubDoor(NEST, d.x + d.nx * 3, d.z + d.nz * 3)).toBe(i);
      expect(inHub(NEST, ...[inside(d)[0], IN, inside(d)[1]])).toBe(true);
      expect(inHub(NEST, d.x + d.nx * 40, IN, d.z + d.nz * 40)).toBe(false);
    });
    expect(hubDoor(NEST, SOUTH.x + 40, SOUTH.z)).toBe(-1);
    const [x, z] = inside(SOUTH, 5);
    expect(inHub(NEST, x, NEST.y, z)).toBe(false);
    expect(inHub(NEST, x, IN + NEST.top + 3, z)).toBe(false);
    expect(inHub(NEST, x, IN + NEST.levels[0], z)).toBe(true);
    expect(NEST.levels.map((y) => hubLevel(NEST, IN + y))).toEqual([0, 1, 2, 3, 4]);
    for (let i = 1; i < NEST.levels.length; i++) expect(NEST.levels[i] - NEST.levels[i - 1]).toBeGreaterThan(HUB.hear);
  });
});

describe('hub zones', () => {
  it('changes nothing while the flag is off', async () => {
    const r = room(), a = await player(r, SOUTH.x, SOUTH.z, env), b = await player(r, SOUTH.x + 1, SOUTH.z, env);
    expect(a.welcome).toEqual(['w', a.tid]);
    await until(() => a.came(b) && b.came(a));
    a.send(['e', 'hub', [1, 'nest', 0]]);
    await until(() => a.events('hubno').length);
    expect(a.events('hubno')).toEqual([['off']]);
    expect(a.events('hub')).toEqual([]);
    a.send(['e', 'seat', 'h1']);
    a.pres1(['p', r, 5, 6, 0, 'nest']);
    a.say('still nearby');
    await until(() => b.heard().includes('still nearby'));
    a.send(['e', 'everyone', 1]);
    const list = await until(() => a.events('everyone').find((m) => m.all));
    expect(list.add[0]).toHaveLength(7);
    expect(a.seats()).toEqual([]);
    expect(await a.conn((o, reg) => [o.zone, o.cross, reg.hubs.open, reg.presenceHub])).toEqual([undefined, undefined, false, undefined]);
    expect(await runInDurableObject(env.PRESENCE.get(env.PRESENCE.idFromName('global')), (p) => [...p.accts.values()].find((x) => x.id === a.id) && p.entry([...p.accts.values()].find((x) => x.id === a.id)))).toEqual([a.code, r, 5, 6, 0]);
    expect(await a.conn((o, reg) => reg.reportRooms(o.account))).toEqual([r]);
  });

  it('grants entry at a door and refuses it far away, off foot, too often and for a hub it does not have', async () => {
    const r = room(), a = await player(r), far = await player(r, SOUTH.x + 60, SOUTH.z);
    expect(a.welcome).toEqual(['w', a.tid, 0, { hubs: 1 }]);
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    far.send(['e', 'hub', [1, 'nest', 0]]);
    await until(() => far.events('hubno').length);
    expect(far.events('hubno')).toEqual([['far']]);
    far.send(['e', 'hub', [1, 'nest', 9]]);
    far.send(['e', 'hub', [1, 'ikb', 0]]);
    await until(() => far.events('hubno').length === 3);
    expect(far.events('hubno').slice(1)).toEqual([['far'], ['off']]);
    await far.conn((c, reg) => { reg.clock = () => Date.now() + 2100; });
    far.send(['e', 'hub', [1, 'nest', 0]]);
    far.send(['e', 'hub', [1, 'nest', 0]]);
    await until(() => far.events('hubno').length === 5);
    await far.conn((c, reg) => { reg.clock = () => Date.now(); });
    const lines = log.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('"t":"hub"'));
    log.mockRestore();
    expect(JSON.parse(lines[0])).toEqual({ t: 'hub', ev: 'refuse', room: 'invite', tid: far.tid, why: 'far', hub: 'nest', n: 0 });
    expect(lines.map((l) => JSON.parse(l).why)).toEqual(['far', 'far']);
    for (const l of lines) for (const secret of [far.id, far.code, far.name]) expect(l).not.toContain(secret);
    const rider = await player(r);
    rider.state(SOUTH.x, NEST.y, SOUTH.z, MODE('ride'));
    await until(() => rider.conn((o) => !!o.mv));
    rider.send(['e', 'hub', [1, 'nest', 0]]);
    await until(() => rider.events('hubno').length);
    expect(rider.events('hubno')).toEqual([['mode']]);
    await enter(a);
    expect(await a.conn((o) => [o.zone.k, o.zone.d, o.ws.deserializeAttachment().zone.k])).toEqual(['nest', 0, 'nest']);
    a.send(['e', 'hub', [1, 'nest', 0]]);
    await until(() => a.events('hub').length === 2);
    for (let i = 0; i < 6; i++) far.send(['e', 'hub', [1, 'nest', 0]]);
    await until(() => far.events('hubno').some((w) => w[0] === 'slow'));
    expect(await flagsOf(a)).toEqual([]);
  });

  it('takes an announced travel to a door in place of standing at it', async () => {
    const r = room(), a = await player(r, SOUTH.x + 300, SOUTH.z + 300);
    a.send(['t', EAST.x, EAST.z]);
    await until(() => a.conn((o) => !!o.travel));
    a.send(['e', 'hub', [1, 'nest', 0]]);
    await until(() => a.events('hubno').length);
    expect(a.events('hubno')).toEqual([['far']]);
    await enter(a, 1);
    expect(await a.conn((o) => [o.travel, Object.keys(o.flags)])).toEqual([null, []]);
  });

  it('refuses a full hub with a reason and lets a second tab of someone inside through', async () => {
    const r = room(), a = await player(r), b = await player(r), c = await player(r);
    const cap = NEST.cap;
    NEST.cap = 2;
    try {
      await enter(a);
      await enter(b);
      c.send(['e', 'hub', [1, 'nest', 0]]);
      await until(() => c.events('hubno').length);
      expect(c.events('hubno')).toEqual([['full']]);
      expect(await c.conn((o) => o.zone)).toBeFalsy();
      await leave(b);
      await enter(c);
      expect(await c.conn((o, reg) => reg.hubs.count('nest').size)).toBe(2);
    } finally {
      NEST.cap = cap;
    }
  });

  it('shows players only the others in their zone, and relays movement and view events there alone', async () => {
    const r = room(), a = await player(r), b = await player(r, SOUTH.x + 1, SOUTH.z), c = await player(r, SOUTH.x, SOUTH.z + 1);
    await until(() => a.came(b) && a.came(c) && b.came(a) && c.came(a) && b.came(c));
    a.send(['e', 'hub', [1, 'nest', 0]]);
    await until(() => b.went(a) && c.went(a) && a.went(b) && a.went(c));
    expect(await a.conn((o) => [o.view.size, o.seenBy.size, !!o.cross])).toEqual([0, 0, true]);
    const [x, z] = inside(SOUTH);
    a.state(x, IN, z, 1, ++a.tp);
    await until(() => a.conn((o) => !o.cross));
    await sleep(RT.tick * 6);
    expect(await a.conn((o) => [o.view.size, o.seenBy.size])).toEqual([0, 0]);
    const plus = (p, o) => p.text.filter((m) => m[0] === '+' && m[1] === o.tid).length;
    await enter(c);
    await until(() => plus(a, c) === 2 && plus(c, a) === 2);
    expect(b.went(c)).toBe(1);
    expect(plus(b, a)).toBe(1);
    const seen = (p) => p.bin.length;
    const [b0, c0] = [seen(b), seen(c)];
    a.send(['e', 'clubscore', { c: 'rhythm', s: 12 }]);
    a.state(x + 0.5, IN, z, 1);
    await until(() => seen(c) > c0 && c.text.some((m) => m[0] === a.tid && m[1][1] === 'clubscore'));
    await sleep(RT.tick * 3);
    expect(seen(b)).toBe(b0);
    expect(b.text.some((m) => m[1]?.[1] === 'clubscore')).toBe(false);
    expect(await leave(a)).toEqual([0, 0]);
    await until(() => plus(b, a) === 2 && plus(a, b) === 2 && c.went(a) === 2);
    expect(await a.conn((o) => [o.zone, o.pos.y])).toEqual([null, Math.fround(NEST.y)]);
  });

  it('keeps Nearby in the zone and on the floor, both ways, and logs it under the hub', async () => {
    const r = room(), a = await player(r), c = await player(r), up = await player(r), out = await player(r);
    await enter(a);
    await enter(c);
    await enter(up, 0, NEST.levels[2]);
    a.say('anyone at blue chip');
    await until(() => c.heard().includes('anyone at blue chip'));
    out.say('outside the doors');
    up.say('great hall is open');
    a.say('to the whole party', 'party');
    await sleep(300);
    expect(a.heard()).toEqual([]);
    expect(c.heard()).toEqual(['anyone at blue chip']);
    expect(up.heard()).toEqual([]);
    expect(out.heard()).toEqual([]);
    expect(await a.conn((o, reg) => reg.reportRooms(o.account))).toEqual([r, r + '#nest']);
    await a.conn((o, reg) => reg.chatLog.flush());
    const rows = (await env.DB.prepare('SELECT room, text FROM chat_log WHERE room LIKE ? ORDER BY id').bind(r + '%').all()).results;
    expect(rows).toEqual([{ room: r + '#nest', text: 'anyone at blue chip' }, { room: r, text: 'outside the doors' }, { room: r + '#nest', text: 'great hall is open' }]);
  });

  it('mirrors a line from inside with the hub named', async () => {
    const r = room(), a = await player(r), c = await player(r);
    await enter(a);
    await enter(c);
    await a.conn((o, reg) => { reg.mirrorGot = []; reg.chatMirror.push = (kind, line) => reg.mirrorGot.push([kind, line]); });
    a.say('mirror me');
    await until(() => c.heard().includes('mirror me'));
    expect(await a.conn((o, reg) => reg.mirrorGot)).toEqual([['chatplayer', { k: 'player', text: expect.stringMatching(/^\*\*.*\*\* \(\w+\) · hub.*nest: mirror me$/) }]]);
  });

  it('keeps a party together across the door: roster, chat and pings', async () => {
    const r = room(), a = await player(r), b = await player(r);
    a.party('invite', b.code);
    await until(() => b.partyOf('invite').length);
    b.party('yes', a.code);
    await until(() => a.roster()?.members?.length === 2 && b.roster()?.members?.length === 2);
    expect(a.roster().members).toEqual([[a.code, a.name, 1], [b.code, b.name, 1]]);
    const id = a.roster().id;
    await enter(a);
    await until(() => b.roster().members[0].length === 4);
    expect(b.roster().members).toEqual([[a.code, a.name, 1, 'nest'], [b.code, b.name, 1]]);
    expect(a.roster()).toMatchObject({ id, members: b.roster().members });
    a.say('inside now', 'party');
    b.say('on my way', 'party');
    await until(() => b.partyOf('say').length && a.partyOf('say').length);
    expect(b.partyOf('say')[0]).toMatchObject({ from: [a.code, a.name], text: 'inside now' });
    expect(a.partyOf('say')[0]).toMatchObject({ text: 'on my way' });
    const [x, z] = inside(SOUTH, 10);
    a.party('ping', x, IN, z, 1);
    b.party('ping', SOUTH.x + 5, NEST.y, SOUTH.z, 0);
    await until(() => b.partyOf('ping').length && a.partyOf('ping').length);
    expect(b.partyOf('ping')[0]).toMatchObject({ from: a.code, k: 1, h: 'nest' });
    expect(a.partyOf('ping')[0]).not.toHaveProperty('h');
    await leave(a);
    await until(() => b.roster().members[0].length === 3);
    expect(b.roster().id).toBe(id);
  });

  it('holds movement inside to the hub and to walking, and never flags the door either way', async () => {
    const r = room(), a = await player(r);
    await enter(a);
    const [x, z] = inside(SOUTH);
    const res = await a.conn((c, reg) => {
      const took = [], step = (t, sx, sy, sz, mode = 1, tp = c.mv.tp) => {
        reg.clock = () => t;
        reg.state(c, stateMsg(sx, sy, sz, tp, mode));
        took.push(c.pos.x === Math.fround(sx) && c.pos.y === Math.fround(sy));
      };
      const t = Date.now() + 1000;
      step(t, x - SOUTH.nx, IN, z - SOUTH.nz);
      const entry = Object.keys(c.flags);
      step(t + 200, x - SOUTH.nx, IN + NEST.top + 5, z - SOUTH.nz, MODE('air'));
      step(t + 300, x + SOUTH.nx * 12, IN, z + SOUTH.nz * 12);
      step(t + 400, x - SOUTH.nx * 1.2, IN, z - SOUTH.nz, MODE('ride'));
      step(t + 500, x - SOUTH.nx * 1.3, IN, z - SOUTH.nz, MODE('swim'));
      step(t + 600, x - SOUTH.nx, NEST.y, z - SOUTH.nz, 1, c.mv.tp + 1);
      const held = Object.keys(c.flags), n = c.flags.hub.n;
      step(t + 700, x - SOUTH.nx * 1.5, IN, z - SOUTH.nz * 1.5, MODE('sit'));
      step(t + 750, x - SOUTH.nx * 1.5, IN, z - SOUTH.nz * 1.6);
      step(t + 800, ...[inside(NEST.doors[2], 3)[0], IN, inside(NEST.doors[2], 3)[1]]);
      step(t + 800, x, IN, z);
      return { took, entry, held, n, flags: Object.keys(c.flags), zone: c.zone?.k };
    });
    expect(res.took.slice(0, 7)).toEqual([true, false, false, false, false, false, true]);
    expect(res.took.slice(7)).toEqual([true, true, false]);
    expect(res.entry).toEqual([]);
    expect(res.held).toEqual(['hub']);
    expect(res.n).toBe(4);
    expect(res.flags).toEqual(['hub', expect.stringMatching(/^(speed|teleport)$/)]);
    expect(res.zone).toBe('nest');
    await a.conn((c, reg) => { reg.clock = () => Date.now(); c.flags = {}; });
    await leave(a);
    expect(await flagsOf(a)).toEqual([]);
    const after = await a.conn((c, reg) => {
      const t = Date.now() + 5000;
      reg.clock = () => t;
      reg.state(c, stateMsg(SOUTH.x + 2, NEST.y, SOUTH.z, c.mv.tp, 1));
      const walked = c.pos.x === Math.fround(SOUTH.x + 2);
      reg.clock = () => t + 100;
      reg.state(c, stateMsg(SOUTH.x + 900, NEST.y, SOUTH.z, c.mv.tp, 1));
      reg.state(c, stateMsg(SOUTH.x, IN, SOUTH.z, c.mv.tp, 1));
      return { walked, x: c.pos.x, flags: Object.keys(c.flags) };
    });
    expect(after).toMatchObject({ walked: true, x: Math.fround(SOUTH.x + 2) });
    expect(after.flags).toContain('teleport');
    expect(after.flags).not.toContain('hub');
  });

  it('drops states from the space a crossing player left without a flag, and puts out one who never lands or strays', async () => {
    const r = room(), a = await player(r), b = await player(r, EAST.x, EAST.z);
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    a.send(['e', 'hub', [1, 'nest', 0]]);
    await until(() => a.events('hub').length);
    const res = await a.conn((c, reg) => {
      const t = reg.clock() + 100, at = () => [c.pos.x, c.pos.y].map((v) => Math.round(v * 100) / 100);
      reg.clock = () => t;
      reg.state(c, stateMsg(SOUTH.x + 1, NEST.y, SOUTH.z, 0, 1));
      const held = { at: at(), cross: !!c.cross, flags: Object.keys(c.flags) };
      reg.clock = () => t + HUB.cross + 1;
      reg.state(c, stateMsg(SOUTH.x + 1, NEST.y, SOUTH.z, 0, 1));
      const late = { zone: c.zone, at: at(), cross: !!c.cross, flags: Object.keys(c.flags) };
      reg.state(c, stateMsg(SOUTH.x + 1, NEST.y, SOUTH.z, 1, 1));
      return { held, late, landed: !c.cross };
    });
    expect(res.held).toEqual({ at: [SOUTH.x, IN], cross: true, flags: [] });
    expect(res.late).toEqual({ zone: null, at: [SOUTH.x, NEST.y], cross: true, flags: [] });
    expect(res.landed).toBe(true);
    expect(a.events('hub').at(-1)).toEqual([0, 0, 'slow']);
    await b.conn((c, reg) => { reg.clock = () => Date.now(); });
    await enter(b, 1);
    await b.conn((c, reg) => {
      const t = Date.now() + 1000;
      for (const dt of [0, 1000, 2000, 2999]) {
        reg.clock = () => t + dt;
        reg.state(c, stateMsg(EAST.x + 200, NEST.y, EAST.z, c.mv.tp, 1));
      }
    });
    expect(await b.conn((c) => c.zone?.k)).toBe('nest');
    await b.conn((c, reg) => {
      const t = reg.clock() + 1;
      reg.clock = () => t;
      reg.state(c, stateMsg(EAST.x + 200, NEST.y, EAST.z, c.mv.tp, 1));
    });
    await until(() => b.events('hub').length === 2);
    expect(b.events('hub').at(-1)).toEqual([0, 1, 'stray']);
    expect(await b.conn((c) => [c.zone, Math.round(c.pos.x * 100) / 100, !!c.cross])).toEqual([null, EAST.x, true]);
    const lines = log.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('"ev":"evict"')).map((l) => JSON.parse(l));
    log.mockRestore();
    expect(lines.map((l) => [l.t, l.why, l.hub, l.room, l.tid, l.n])).toEqual([['hub', 'slow', 'nest', 'invite', a.tid, 0], ['hub', 'stray', 'nest', 'invite', b.tid, 0]]);
    expect(lines.every((l) => l.ms >= 0)).toBe(true);
    for (const l of lines) for (const secret of [a.id, a.code, a.name, b.id, b.code, b.name]) expect(JSON.stringify(l)).not.toContain(secret);
  });

  it('lands a leaver at the door they walk out of, else the one they came in at', async () => {
    const r = room(), a = await player(r);
    await enter(a, 0);
    expect(await leave(a)).toEqual([0, 0]);
    await enter(a, 0);
    const [x, z] = inside(EAST, 1);
    await a.conn((c) => { c.pos = { x, y: IN, z }; });
    expect(await leave(a)).toEqual([0, 1]);
    await enter(a, 1, 0, 2);
    await a.conn((c) => { c.pos = { x: -390, y: IN + NEST.levels[3], z: -676 }; });
    expect(await leave(a)).toEqual([0, 1]);
    a.send(['e', 'hub', [0]]);
    await sleep(100);
    expect(a.events('hub')).toHaveLength(6);
  });

  it('lands a leave at the travel announced right after it: out at once, no hold, no eviction line', async () => {
    const X = SOUTH.x + 400, Z = SOUTH.z + 300;
    const r = room(), a = await player(r), b = await player(r, X, Z);
    await enter(a);
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    a.send(['e', 'hub', [0]]);
    a.send(['t', X, Z]);
    await until(() => a.conn((c) => !!c.cross?.from));
    expect(a.events('hub').at(-1)).toEqual([0, 0]);
    expect(await a.conn((c) => [c.zone, c.pos.x, c.pos.z, c.travel, c.cross.from.x, c.cross.from.z])).toEqual([null, X, Z, null, SOUTH.x, SOUTH.z]);
    await sleep(150);
    expect(b.came(a)).toBe(false);
    a.state(X + 10, NEST.y + 3, Z - 5, MODE('ride'), ++a.tp);
    await until(() => a.conn((c) => !c.cross));
    await until(() => b.came(a));
    const got = await a.conn((c) => ({ pos: [c.pos.x, c.pos.z], flags: Object.keys(c.flags), hops: c.hops.map((h) => [h.fx, h.fz, h.x, h.z]), mode: MODES[c.mv.mode] }));
    expect(got).toEqual({ pos: [Math.fround(X + 10), Math.fround(Z - 5)], flags: [], hops: [[SOUTH.x, SOUTH.z, Math.fround(X + 10), Math.fround(Z - 5)]], mode: 'ride' });
    a.state(X + 12, NEST.y + 3, Z - 5, MODE('ride'));
    await until(() => a.conn((c) => c.pos.x === Math.fround(X + 12)));
    expect(log.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('"t":"hub"'))).toEqual([]);
    log.mockRestore();
    expect(a.events('hub').some((m) => m[2])).toBe(false);
    expect(await flagsOf(a)).toEqual([]);
  });

  it('holds a leave at the door as before when the travel is early, late, past the wall or follows an eviction', async () => {
    const X = SOUTH.x + 400, Z = SOUTH.z + 300, r = room();
    const held = (p) => p.conn((c) => [c.zone, !!c.cross, !!c.cross?.from, c.pos.x, c.pos.z, !!c.travel]);
    const early = await player(r);
    await enter(early);
    early.send(['t', X, Z]);
    await until(() => early.conn((c) => !!c.travel));
    early.send(['e', 'hub', [0]]);
    await until(() => early.events('hub').length === 2);
    expect(await held(early)).toEqual([null, true, false, SOUTH.x, SOUTH.z, true]);

    const late = await player(r);
    await enter(late);
    late.send(['e', 'hub', [0]]);
    await until(() => late.events('hub').length === 2);
    await late.conn((c, reg) => { reg.clock = () => c.cross.out + 2001; });
    late.send(['t', X, Z]);
    await until(() => late.conn((c) => !!c.travel));
    expect(await held(late)).toEqual([null, true, false, SOUTH.x, SOUTH.z, true]);
    const res = await late.conn((c, reg) => {
      reg.state(c, stateMsg(X, NEST.y, Z, c.mv.tp + 1, 1));
      const dropped = [c.pos.x, !!c.cross, Object.keys(c.flags)];
      reg.state(c, stateMsg(SOUTH.x + 1, NEST.y, SOUTH.z, c.mv.tp + 1, 1));
      const out = [c.pos.x, !!c.cross, c.hops || []];
      reg.clock = () => Date.now();
      return { dropped, out };
    });
    expect(res).toEqual({ dropped: [SOUTH.x, true, []], out: [Math.fround(SOUTH.x + 1), false, []] });

    const wall = await player(r);
    await enter(wall);
    wall.send(['e', 'hub', [0]]);
    wall.send(['t', 9000, Z]);
    await until(() => wall.conn((c) => !!c.travel));
    expect(await held(wall)).toEqual([null, true, false, SOUTH.x, SOUTH.z, true]);
    wall.send(['t', null, Z]);
    wall.send(['t', X, Z]);
    await until(() => wall.conn((c) => !!c.cross.from));
    wall.send(['t', X + 500, Z]);
    await until(() => wall.conn((c) => !!c.travel));
    expect(await wall.conn((c) => [c.cross.x, c.pos.x, c.travel.x])).toEqual([X, X, X + 500]);

    const put = await player(r);
    await enter(put);
    await put.conn((c, reg) => reg.hubs.leave(c, 'stray', reg.clock()));
    put.send(['t', X, Z]);
    await until(() => put.conn((c) => !!c.travel));
    expect(await held(put)).toEqual([null, true, false, SOUTH.x, SOUTH.z, true]);
    expect(put.events('hub').at(-1)).toEqual([0, 0, 'stray']);
  });

  it('asks of a travel landing what the region asks of any travel, and puts a leaver who misses it back at the door', async () => {
    const X = SOUTH.x + 400, Z = SOUTH.z + 300, r = room(), a = await player(r);
    await enter(a);
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    a.send(['e', 'hub', [0]]);
    a.send(['t', X, Z]);
    await until(() => a.conn((c) => !!c.cross?.from));
    const res = await a.conn((c, reg) => {
      const t = reg.clock(), tp = c.mv.tp, see = () => [c.pos.x, c.pos.z, !!c.cross, Object.keys(c.flags)];
      reg.clock = () => t + 1000;
      reg.state(c, stateMsg(X, NEST.y, Z, tp, 1));
      const sameTp = see();
      reg.state(c, stateMsg(X + 31, NEST.y, Z, tp + 1, 1));
      const far = see();
      reg.state(c, stateMsg(SOUTH.x, NEST.y, SOUTH.z, tp + 1, 1));
      const door = see();
      reg.clock = () => t + 15001;
      reg.state(c, stateMsg(X, NEST.y, Z, tp, 1));
      const missed = see();
      reg.clock = () => Date.now();
      return { sameTp, far, door, missed, hops: c.hops || [], zone: c.zone };
    });
    const lines = log.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('"t":"hub"'));
    log.mockRestore();
    expect(res).toEqual({ sameTp: [X, Z, true, []], far: [X, Z, true, []], door: [X, Z, true, []], missed: [SOUTH.x, SOUTH.z, false, ['teleport']], hops: [], zone: null });
    expect(lines).toEqual([]);
    expect(a.events('hub').at(-1)).toEqual([0, 0]);
  });

  it('refuses a travel from inside with no leave as before: dropped, flagged, then put out for straying, in the hub log shape', async () => {
    const X = SOUTH.x + 400, Z = SOUTH.z + 300, r = room(), a = await player(r);
    await enter(a);
    const ix = Math.fround(inside(SOUTH)[0]);
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    a.send(['t', X, Z]);
    await until(() => a.conn((c) => !!c.travel));
    const res = await a.conn((c, reg) => {
      const t = reg.clock(), tp = c.mv.tp + 1, see = () => [c.zone?.k, c.pos.x === ix, !!c.cross, Object.keys(c.flags)];
      reg.clock = () => t;
      reg.state(c, stateMsg(X, NEST.y, Z, tp, 1));
      const first = see();
      reg.clock = () => t + 3000;
      reg.state(c, stateMsg(X, NEST.y, Z, tp, 1));
      const out = [c.zone, c.pos.x, c.pos.z, !!c.cross, !!c.cross?.from, !!c.travel];
      reg.clock = () => Date.now();
      return { first, out };
    });
    const lines = log.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('"t":"hub"')).map((l) => JSON.parse(l));
    log.mockRestore();
    expect(res).toEqual({ first: ['nest', true, false, ['hub']], out: [null, SOUTH.x, SOUTH.z, true, false, true] });
    expect(a.events('hub').at(-1)).toEqual([0, 0, 'stray']);
    expect(lines).toEqual([{ t: 'hub', ev: 'evict', room: 'invite', tid: a.tid, why: 'stray', hub: 'nest', n: 0, ms: expect.any(Number) }]);
  });

  it('gives a seat to one player in the zone and frees it on stand, leave and a dropped socket', async () => {
    const r = room(), a = await player(r), c = await player(r), out = await player(r);
    await enter(a);
    await enter(c);
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    a.send(['e', 'seat', 'h3']);
    await until(() => a.seats().length);
    c.send(['e', 'seat', 'h3']);
    c.send(['e', 'seat', 'h' + NEST.seats]);
    c.send(['e', 'seat', 'bed']);
    out.send(['e', 'seat', 'h3']);
    await until(() => c.seats().length);
    await sleep(100);
    const refused = log.mock.calls.map((x) => String(x[0])).filter((l) => l.includes('seat_refused'));
    log.mockRestore();
    expect(a.seats()).toEqual([['h3', 1]]);
    expect(c.seats()).toEqual([['h3', 0]]);
    expect(out.seats()).toEqual([]);
    expect(refused.map((l) => JSON.parse(l))).toEqual([{ t: 'hub', ev: 'seat_refused', room: 'invite', tid: c.tid, why: 'taken', hub: 'nest', seat: 'h3', n: 2 }]);
    expect(await a.conn((o) => o.ws.deserializeAttachment().seat)).toBe('h3');
    a.send(['e', 'seat', null]);
    c.send(['e', 'seat', 'h3']);
    await until(() => c.seats().length === 2);
    expect(c.seats()[1]).toEqual(['h3', 1]);
    await leave(c);
    expect(await c.conn((o) => o.seat)).toBe(null);
    a.send(['e', 'seat', 'h3']);
    await until(() => a.seats().length === 2);
    expect(a.seats()[1]).toEqual(['h3', 1]);
    await enter(c);
    await a.conn((o, reg) => reg.drop(o.ws));
    c.send(['e', 'seat', 'h3']);
    await until(() => c.seats().length === 3);
    expect(c.seats()[2]).toEqual(['h3', 1]);
  });

  it('reads "In the Nest" at the door for friends and the room list', async () => {
    const r = room(), a = await player(r, EAST.x, EAST.z), f = await player(r, SOUTH.x + 30, SOUTH.z), g = await player(room(), 0, 0, env);
    await a.c.call('POST', '/api/friends', { body: { action: 'add', code: f.code } });
    await f.c.call('POST', '/api/friends', { body: { action: 'accept', code: a.code } });
    await enter(a, 1, NEST.levels[4]);
    const [x, z] = inside(EAST, 20);
    /** Presence batches friend updates every PRESENCE.tick; the test runs the batch itself once the report is in. */
    const told = async (ok) => {
      await until(() => runInDurableObject(env.PRESENCE.get(env.PRESENCE.idFromName('global')), (p) => ok(p.accts.get(a.id))));
      await runInDurableObject(env.PRESENCE.get(env.PRESENCE.idFromName('global')), (p) => p.tick());
    };
    a.pres1(['p', r, x, z, 0, 'nest']);
    await told((acct) => acct.hub === 'nest');
    const here = (m) => (m[0] === 'f' || m[0] === 'p' || Array.isArray(m[1])) && JSON.stringify(m).includes('"nest"');
    const got = await until(() => f.pres.find(here));
    expect(JSON.stringify(got)).toContain(JSON.stringify([a.code, r, Math.round(SOUTH.x), Math.round(SOUTH.z), 0, 'nest']));
    expect('In ' + hubOf('nest').name).toBe('In the Nest');
    f.send(['e', 'everyone', 1]);
    const list = await until(() => f.events('everyone').find((m) => m.all));
    const grid = RT.census.grid, at = (v) => Math.round(v / grid) * grid;
    expect(list.add.find((row) => row[0] === a.tid).slice(4)).toEqual([at(SOUTH.x), at(SOUTH.z), 0, 'nest']);
    await leave(a);
    await f.conn((o, reg) => reg.recount());
    const moved = await until(() => f.events('everyone').find((m) => m.move?.some((row) => row[0] === a.tid)));
    expect(moved.move.find((row) => row[0] === a.tid)).toHaveLength(4);
    a.pres1(['p', r, EAST.x, EAST.z, 0]);
    await told((acct) => !acct.hub);
    await until(() => f.pres.some((m) => JSON.stringify(m).includes(JSON.stringify([a.code, r, Math.round(EAST.x), Math.round(EAST.z), 0]))));
    g.pres1(['p', g.room, 1, 2, 0, 'nest']);
    await sleep(50);
    expect(await runInDurableObject(env.PRESENCE.get(env.PRESENCE.idFromName('global')), (p) => p.accts.get(g.id).hub)).toBeFalsy();
  });

  it('gives hub zones to Mod and Dev alone, from the stored role, and the zone keeps the grant on its socket', async () => {
    const r = room(), [mod, dev, helper, plain] = await Promise.all([player(r, SOUTH.x, SOUTH.z, ON, 'mod'), player(r, SOUTH.x + 1, SOUTH.z, ON, 'admin'), player(r, SOUTH.x, SOUTH.z + 1, ON, 'helper'), player(r, SOUTH.x + 1, SOUTH.z + 1, ON, null)]);
    for (const p of [mod, dev]) expect(p.welcome).toEqual(['w', p.tid, 0, { hubs: 1 }]);
    for (const p of [helper, plain]) expect(p.welcome).toEqual(['w', p.tid]);
    await enter(mod);
    await enter(dev);
    for (const p of [helper, plain]) {
      p.send(['e', 'hub', [1, 'nest', 0]]);
      await until(() => p.events('hubno').length);
      expect(p.events('hubno')).toEqual([['off']]);
      expect(p.events('hub')).toEqual([]);
      expect(await p.conn((o) => [o.zone, o.cross, o.hubs])).toEqual([undefined, undefined, 0]);
      p.pres1(['p', r, 5, 6, 0, 'nest']);
    }
    await sleep(50);
    const hubOfAcct = (p) => runInDurableObject(env.PRESENCE.get(env.PRESENCE.idFromName('global')), (pr) => pr.accts.get(p.id).hub);
    expect(await hubOfAcct(helper)).toBeFalsy();
    expect(await hubOfAcct(plain)).toBeFalsy();
    expect(await mod.conn((o) => [o.zone.k, o.ws.deserializeAttachment().hubs])).toEqual(['nest', 1]);
    expect(await helper.conn((o) => o.ws.deserializeAttachment().hubs)).toBeUndefined();
  });

  it('takes the grant from the account alone: a player claiming it in headers, hello or chat gains nothing, and a new role counts from the next socket', async () => {
    const r = room(), liar = await player(r, SOUTH.x, SOUTH.z, ON, null, { 'X-Hub-Grant': '1', 'X-Hub-Cap': '1', 'X-Hubs': '1', 'X-Role': 'admin' });
    expect(liar.welcome).toEqual(['w', liar.tid]);
    liar.send(['h', 'id-liar', liar.name, { top: 'tee' }, [0, SOUTH.x, NEST.y, SOUTH.z, 0, 0, 0, 0], 0, null, 1, { role: 'admin', hubs: 1 }]);
    liar.say('i am a mod');
    liar.send(['e', 'hub', [1, 'nest', 0]]);
    await until(() => liar.events('hubno').length);
    expect(liar.events('hubno')).toEqual([['off']]);
    liar.pres1(['p', r, 5, 6, 0, 'nest']);
    await sleep(50);
    expect(await runInDurableObject(env.PRESENCE.get(env.PRESENCE.idFromName('global')), (p) => p.accts.get(liar.id).hub)).toBeFalsy();
    await env.DB.prepare("UPDATE accounts SET role = 'mod' WHERE id = ?").bind(liar.id).run();
    const head = { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + liar.c.jar.token } };
    const ws = (await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + r, head), ON)).webSocket, got = [];
    ws.accept();
    ws.addEventListener('message', (m) => typeof m.data === 'string' && got.push(JSON.parse(m.data)));
    expect((await until(() => got.find((m) => m[0] === 'w')))[3]).toEqual({ hubs: 1 });
    ws.close();
  });

  it('shows a player who is not staff what they saw before of staff inside: gone from view and Nearby, "In the Nest" at the door on the room list and to friends', async () => {
    const r = room(), s = await player(r, EAST.x, EAST.z), f = await player(r, EAST.x + 1, EAST.z, ON, null);
    await f.c.call('POST', '/api/friends', { body: { action: 'add', code: s.code } });
    await s.c.call('POST', '/api/friends', { body: { action: 'accept', code: f.code } });
    await until(() => f.came(s) && s.came(f));
    await enter(s, 1);
    await until(() => f.went(s) && s.went(f));
    await sleep(RT.tick * 4);
    expect(f.text.filter((m) => m[0] === '+' && m[1] === s.tid)).toHaveLength(1);
    s.say('inside the hub');
    f.say('outside the hub');
    await sleep(300);
    expect(f.heard()).toEqual([]);
    expect(s.heard()).toEqual([]);
    f.send(['e', 'everyone', 1]);
    const list = await until(() => f.events('everyone').find((m) => m.all));
    const grid = RT.census.grid, at = (v) => Math.round(v / grid) * grid;
    expect(list.add.find((row) => row[0] === s.tid).slice(4)).toEqual([at(SOUTH.x), at(SOUTH.z), 0, 'nest']);
    s.pres1(['p', r, ...inside(EAST, 20), 0, 'nest']);
    await until(() => runInDurableObject(env.PRESENCE.get(env.PRESENCE.idFromName('global')), (p) => p.accts.get(s.id)?.hub === 'nest'));
    await runInDurableObject(env.PRESENCE.get(env.PRESENCE.idFromName('global')), (p) => p.tick());
    const got = await until(() => f.pres.find((m) => JSON.stringify(m).includes('"nest"')));
    expect(JSON.stringify(got)).toContain(JSON.stringify([s.code, r, Math.round(SOUTH.x), Math.round(SOUTH.z), 0, 'nest']));
  });

  it('puts a zone member back at their door when the object wakes with their socket', async () => {
    const r = room(), a = await player(r, EAST.x, EAST.z);
    await enter(a, 1);
    const res = await a.conn((c, reg) => {
      const fresh = { ws: c.ws, pos: { x: 1, y: 2, z: 3 } };
      reg.hubs.restore(fresh, c.ws.deserializeAttachment().zone);
      return [fresh.zone.k, fresh.zone.d, fresh.pos];
    });
    expect(res).toEqual(['nest', 1, { x: EAST.x, y: IN, z: EAST.z }]);
  });
});

describe('hub zones across a deploy', () => {
  // A Region or Presence object can run the code from before the staff gate for minutes after a deploy, with the new
  // Worker in front of it (AGA-445, 9 Dec: the world Region ran feeed3d while the Worker ran #945). That code turned
  // zones on for every socket when X-Hubs was '1' (region.js and presence.js before the gate), so the Worker never sends
  // it; the grant is X-Hub-Grant, which only the new code reads.
  const OLD_ON = (h) => h.get('X-Hubs') === '1';
  const wrap = (ns, seen) => ({
    idFromName: (n) => ns.idFromName(n),
    idFromString: (s) => ns.idFromString(s),
    get: (id) => {
      const stub = ns.get(id);
      return { fetch: (req) => (seen.push(req.headers), stub.fetch(req)) };
    },
  });

  it('never sends a Region or Presence socket what the code from before the gate reads as on, for any role', async () => {
    const seen = [], e = { ...ON, REGION: wrap(env.REGION, seen), PRESENCE: wrap(env.PRESENCE, seen) }, r = room();
    const welcomes = [];
    for (const role of ['admin', 'mod', 'helper', null]) welcomes.push((await player(r, SOUTH.x, SOUTH.z, e, role)).welcome[3]);
    expect(welcomes).toEqual([{ hubs: 1 }, { hubs: 1 }, undefined, undefined]);
    expect(seen).toHaveLength(8);
    expect(seen.filter(OLD_ON)).toEqual([]);
    expect(seen.map((h) => h.get('X-Hub-Grant'))).toEqual(['1', '1', '1', '1', '0', '0', '0', '0']);
  });

  it('grants nothing on the headers a Worker from before the gate or from the first switch-on sent', async () => {
    const r = room(), staff = await player(r);
    await enter(staff);
    const c = client(ORIGIN), id = (await c.call('POST', '/api/session')).data.account.id;
    const old = { Upgrade: 'websocket', 'X-Account': id, 'X-Code': 'OLDHDR', 'X-Name': 'Old', 'X-Room': r, 'X-Level': '0', 'X-Hubs': '1', 'X-Hub-Cap': '1' };
    const ws = (await region(r).fetch(new Request(ORIGIN + RT.path, { headers: old }))).webSocket, text = [];
    ws.accept();
    ws.addEventListener('message', (m) => typeof m.data === 'string' && m.data !== 'pong' && text.push(JSON.parse(m.data)));
    const welcome = await until(() => text.find((m) => m[0] === 'w'));
    expect(welcome).toEqual(['w', welcome[1]]);
    ws.send(JSON.stringify([0, ['h', 'id-old', 'Old', { top: 'tee' }, [0, SOUTH.x, NEST.y, SOUTH.z, 0, 0, 0, 0], 0, null, 1]]));
    await until(() => runInDurableObject(region(r), (reg) => !!reg.conns.get(welcome[1])?.hello));
    ws.send(JSON.stringify([0, ['e', 'hub', [1, 'nest', 0]]]));
    expect((await until(() => text.find((m) => m[0] === 0 && m[1]?.[1] === 'hubno')))[1][2]).toEqual(['off']);
    const pws = (await env.PRESENCE.get(env.PRESENCE.idFromName('global')).fetch(new Request(ORIGIN + PRESENCE.path, { headers: { Upgrade: 'websocket', 'X-Account': id, 'X-Code': 'OLDHDR', 'X-Mute': '0', 'X-Hubs': '1', 'X-Hub-Cap': '1' } }))).webSocket;
    pws.accept();
    pws.send(JSON.stringify(['p', r, 5, 6, 0, 'nest']));
    await sleep(50);
    expect(await runInDurableObject(env.PRESENCE.get(env.PRESENCE.idFromName('global')), (p) => p.accts.get(id)?.hub)).toBeFalsy();
    ws.close();
    pws.close();
  });
});
