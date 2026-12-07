import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import { settle, owed, payFor } from '../fightpay.js';
import { PAY } from '../../src/activities/ballfight/fightdata.js';
import { PAYOUTS } from '../../src/economy/actions.js';

const DAY = 24 * 3600e3;
const NOW = Date.UTC(2026, 11, 7, 20);
let seq = 0;

/** Accounts made `age` ms before NOW, each with one session (device and ip given per account, asn 64500 unless set). */
async function accounts(names, { age = 3 * DAY, device = {}, ip = {}, asn = {} } = {}) {
  const ids = {};
  for (const n of names) {
    const id = 'fp-' + n + '-' + ++seq;
    ids[n] = id;
    await env.DB.prepare('INSERT INTO accounts (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)').bind(id, n, NOW - age, NOW - age).run();
    await env.DB.prepare('INSERT INTO sessions (token_hash, account_id, created_at, expires_at, ip_hash, vpn, device, asn) VALUES (?, ?, ?, ?, ?, 0, ?, ?)')
      .bind('t-' + id, id, NOW - DAY, NOW + DAY, ip[n] ?? 'ip-' + id, device[n] ?? 'dev-' + id, asn[n] ?? 64500).run();
  }
  return ids;
}

/** A round in room with the standings [name, kos, victims {name: n}], places in order, every fighter 200 s in with 40 throws. */
function round(ids, rows, { room = 'fp-room-' + ++seq, started = NOW - 300e3, ended = NOW, reason = 'score', patch = {} } = {}) {
  return {
    room, zone: 'stadium', started, ended, reason,
    players: rows.map(([n, kos, victims], i) => ({
      account: ids[n], name: n, code: n.toUpperCase(), kos, downs: 3, place: i + 1, ms: 200e3, throws: 40,
      victims: Object.fromEntries(Object.entries(victims).map(([v, k]) => [ids[v], k])), ...(patch[n] || {}),
    })),
  };
}
const SIX = [['A', 20, { B: 8, C: 6, D: 6 }], ['B', 16, { A: 8, C: 8 }], ['C', 13, { A: 7, D: 6 }], ['D', 5, { B: 5 }], ['E', 2, { A: 2 }], ['F', 0, {}]];
const cents = async (id) => {
  const row = await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first();
  return row ? JSON.parse(row.data).sections?.wallet?.keys?.wallet?.cents ?? 0 : 0;
};

describe('ball fight round payouts', () => {
  it('pays by place and field size, never to a 1v1', () => {
    expect([1, 2, 3, 4].map((p) => payFor(6, p))).toEqual([...PAY.big, 0]);
    expect([1, 2, 3].map((p) => payFor(3, p))).toEqual([...PAY.small, 0]);
    expect(payFor(2, 1)).toBe(0);
    expect(PAYOUTS.fight.server).toBe(true);
  });

  it('pays the top three of a full round, records it, adds the round totals and shouts the win once per room', async () => {
    const ids = await accounts(['A', 'B', 'C', 'D', 'E', 'F']);
    const r = round(ids, SIX);
    const out = await settle(env, r, NOW);
    expect(out.paid).toMatchObject({ [ids.A]: 2500, [ids.B]: 1200, [ids.C]: 600, [ids.D]: 0, [ids.E]: 0, [ids.F]: 0 });
    expect(out.shout).toBe(true);
    expect(await cents(ids.A)).toBe(2500);
    const row = await env.DB.prepare('SELECT * FROM fight_rounds WHERE id = ?').bind(out.id).first();
    expect(row).toMatchObject({ room: r.room, zone: 'stadium', fighters: 6, winner: ids.A, reason: 'score', shout: 1 });
    const line = await env.DB.prepare('SELECT * FROM fight_round_players WHERE round_id = ? AND account_id = ?').bind(out.id, ids.A).first();
    expect(line).toMatchObject({ kos: 20, place: 1, cents: 2500, opp: ids.B });
    const totals = await env.DB.prepare('SELECT * FROM fight_players WHERE account_id = ? AND zone = ?').bind(ids.A, 'stadium').first();
    expect(totals).toMatchObject({ rounds: 1, wins: 1, podiums: 1, best: 20 });

    const again = await settle(env, round(ids, [['B', 20, { A: 9, C: 6 }], ['A', 15, { C: 8, D: 7 }], ['C', 9, { A: 5, D: 4 }], ['D', 5, { B: 5 }], ['E', 1, { A: 1 }]], { room: r.room }), NOW + 60e3);
    expect(again.paid[ids.B]).toBe(2500);
    expect(again.shout).toBe(false);
  });

  it('pays nothing for a short round, a 1v1, no contest, or a new account', async () => {
    const ids = await accounts(['A', 'B', 'C', 'D']);
    const four = SIX.slice(0, 4);
    expect(Object.values((await settle(env, round(ids, four, { started: NOW - PAY.roundMs + 1000 }), NOW)).paid).every((c) => c === 0)).toBe(true);
    expect(Object.values((await settle(env, round(ids, [['A', 5, { B: 5 }], ['B', 2, { A: 2 }]]), NOW)).paid).every((c) => c === 0)).toBe(true);
    expect(Object.values((await settle(env, round(ids, four, { reason: 'empty' }), NOW)).paid).every((c) => c === 0)).toBe(true);
    const young = await accounts(['A', 'B', 'C', 'D'], { age: PAY.ageMs - 1000 });
    expect(Object.values((await settle(env, round(young, four), NOW)).paid).every((c) => c === 0)).toBe(true);
  });

  it('needs knockouts on two real opponents: not alts, not idle fighters', async () => {
    const ids = await accounts(['A', 'B', 'C', 'D'], { device: { A: 'same', C: 'same' }, ip: { A: 'home', D: 'home' }, asn: { A: 64500, D: 64500 } });
    const out = await settle(env, round(ids, [['A', 20, { B: 8, C: 12 }], ['B', 6, { A: 3, C: 3 }], ['C', 4, { B: 4 }], ['D', 1, { A: 1 }]]), NOW);
    expect(out.paid[ids.A]).toBe(0);
    expect(out.paid[ids.B]).toBe(PAY.small[1]);
    const idle = owed(round(ids, [['B', 9, { A: 5, C: 4 }], ['A', 6, { B: 6 }], ['C', 4, { B: 4 }]], { patch: { C: { throws: 2 } } }), { born: new Map(Object.values(ids).map((id) => [id, NOW - 3 * DAY])), alt: new Set(), paired: new Map() });
    expect(idle[ids.B].cents).toBe(0);

    const campus = await accounts(['A', 'B', 'C'], { ip: { A: 'dorm', B: 'dorm', C: 'dorm' }, asn: { A: 393249, B: 393249, C: 393249 } });
    const shared = await settle(env, round(campus, [['A', 12, { B: 6, C: 6 }], ['B', 6, { A: 6 }], ['C', 3, { A: 3 }]]), NOW);
    expect(shared.paid[campus.A]).toBe(PAY.small[0]);
  });

  it('pays a pair at most PAY.pairRounds rounds a day, and the meter caps a day', async () => {
    const ids = await accounts(['A', 'B', 'C', 'D', 'E']);
    const rows = [['A', 20, { B: 12, C: 8 }], ['B', 10, { A: 10 }], ['C', 6, { D: 6 }], ['D', 3, { E: 3 }], ['E', 1, { A: 1 }]];
    const paid = [];
    for (let i = 0; i <= PAY.pairRounds; i++) paid.push((await settle(env, round(ids, rows), NOW + i * 600e3)).paid[ids.A]);
    expect(paid).toEqual([...Array(PAY.pairRounds).fill(PAY.big[0]), 0]);

    const many = await accounts(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
    const total = [];
    const opps = ['B', 'C', 'D', 'E', 'F', 'G', 'H'];
    for (let i = 0; i < 4; i++) {
      const [x, y] = [opps[i], opps[i + 1]];
      const order = [['A', 20, { [x]: 10, [y]: 10 }], [x, 5, { A: 5 }], [y, 4, { A: 4 }], ...opps.filter((o) => o !== x && o !== y).slice(0, 2).map((o) => [o, 1, { A: 1 }])];
      total.push((await settle(env, round(many, order), NOW + i * 1000)).paid[many.A]);
    }
    expect(total.slice(0, 3)).toEqual([2500, 2500, 2500]);
    expect(total[3]).toBeLessThan(100);
    expect(await cents(many.A)).toBeLessThanOrEqual(PAYOUTS.fight.burst + 100);
  });
});
