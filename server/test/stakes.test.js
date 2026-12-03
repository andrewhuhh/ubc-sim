import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import { client } from './helpers.js';
import { tableMove, tableUndo } from '../econ.js';
import { Casino } from '../casino.js';
import { POKER } from '../../src/activities/casino/house.js';

async function account(cents) {
  const c = client('https://ubcsim.test');
  const id = (await c.call('POST', '/api/session')).data.account.id;
  await c.call('POST', '/api/econ', { body: { cid: 'seed', acts: [{ n: 1, t: 'earn', src: 'bluechip', c: 100 }] } });
  const data = JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data'));
  data.sections.wallet.keys.wallet.cents = cents;
  await env.DB.prepare('UPDATE saves SET data = ? WHERE account_id = ?').bind(JSON.stringify(data), id).run();
  return id;
}
const save = async (id) => JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data'));
const cents = async (id) => (await save(id)).sections.wallet.keys.wallet.cents;
const casino = () => env.CASINO.get(env.CASINO.idFromName('stakes-' + crypto.randomUUID().slice(0, 8)));
/** A new Casino on the same storage, as after the object restarts. */
async function restart(state) {
  const fresh = new Casino(state, env);
  await state.blockConcurrencyWhile(async () => {});
  return fresh;
}

describe('tableMove receipts', () => {
  it('skips a retried move however many moves came after it', async () => {
    const id = await account(1000);
    expect(await tableMove(env, id, 'first', -100, 'roulette')).toEqual({ ok: true, c: -100 });
    for (let i = 0; i < 200; i++) await tableMove(env, id, 'm' + i, 1, 'roulette');
    expect(await tableMove(env, id, 'first', -100, 'roulette')).toEqual({ ok: true, c: 0, dup: true });
    expect(await cents(id)).toBe(1100);
  });

  it('records a receipt only for the moves whose wallet write took', async () => {
    const id = await account(0);
    const rs = await Promise.all(Array.from({ length: 12 }, (_, i) => tableMove(env, id, 'race' + i, 10, 'dice')));
    const took = rs.filter((r) => r.ok).length;
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM table_moves WHERE account_id = ? AND key LIKE 'race%'").bind(id).first('n');
    expect(n).toBe(took);
    expect(await cents(id)).toBe(took * 10);
  });

  it('keeps every receipt, however old, so a late retry of a settled move stays a replay', async () => {
    const id = await account(1000);
    await tableMove(env, id, 'ancient', 300, 'poker', 0);
    await tableMove(env, id, 'today', 1, 'poker');
    expect(await env.DB.prepare('SELECT c FROM table_moves WHERE account_id = ? AND key = ?').bind(id, 'ancient').first('c')).toBe(300);
    expect((await tableMove(env, id, 'ancient', 300, 'poker')).dup).toBe(true);
    expect(await cents(id)).toBe(1301);
  });

  it('moves and undoes on the current schema before migration 0008 is applied', async () => {
    const id = await account(1000);
    await env.DB.prepare('ALTER TABLE table_moves RENAME TO table_moves_off').run();
    try {
      expect(await tableMove(env, id, 'pre', -200, 'dice')).toEqual({ ok: true, c: -200 });
      expect((await tableMove(env, id, 'pre', -200, 'dice')).dup).toBe(true);
      expect(await tableUndo(env, id, 'pre', -200, 'dice')).toEqual({ ok: true, c: 200 });
      expect(await tableUndo(env, id, 'never', -200, 'dice')).toEqual({ ok: true, c: 0, void: true });
      expect((await tableMove(env, id, 'never', -200, 'dice')).dup).toBe(true);
      expect(await cents(id)).toBe(1000);
    } finally {
      await env.DB.prepare('ALTER TABLE table_moves_off RENAME TO table_moves').run();
    }
    expect((await tableMove(env, id, 'pre', -200, 'dice')).dup).toBe(true);
    expect((await tableUndo(env, id, 'pre', -200, 'dice')).dup).toBe(true);
    expect(await cents(id)).toBe(1000);
  });

  it('still counts a move recorded only in an existing save', async () => {
    const id = await account(1000);
    const data = await save(id);
    data.econ.moves = ['old:key'];
    await env.DB.prepare('UPDATE saves SET data = ? WHERE account_id = ?').bind(JSON.stringify(data), id).run();
    expect(await tableMove(env, id, 'old:key', 500, 'poker')).toEqual({ ok: true, c: 0, dup: true });
    expect((await tableUndo(env, id, 'old:key', -200, 'poker')).c).toBe(200);
    expect(await cents(id)).toBe(1200);
  });

  it('undoes an applied stake once, and voids one that never applied', async () => {
    const id = await account(1000);
    await tableMove(env, id, 'bet', -300, 'dice');
    expect(await tableUndo(env, id, 'bet', -300, 'dice')).toEqual({ ok: true, c: 300 });
    expect((await tableUndo(env, id, 'bet', -300, 'dice')).dup).toBe(true);
    expect(await tableUndo(env, id, 'lost', -300, 'dice')).toEqual({ ok: true, c: 0, void: true });
    expect((await tableMove(env, id, 'lost', -300, 'dice')).dup).toBe(true);
    expect(await cents(id)).toBe(1000);
  });
});

describe('casino stakes across failures and restarts', () => {
  it('gives back a stake taken just before the object crashed', async () => {
    const id = await account(1000);
    await runInDurableObject(casino(), async (inst, state) => {
      inst.pend.push({ id: 'rl', account: id, key: 'rl:1:' + id + ':a', c: 400, game: 'roulette' });
      await state.storage.put('pend', inst.pend);
      await tableMove(env, id, 'rl:1:' + id + ':a', -400, 'roulette');
      expect(await cents(id)).toBe(600);
      const fresh = await restart(state);
      await fresh.alarm();
      await fresh.alarm();
      expect(await state.storage.get('pend')).toEqual([]);
    });
    expect(await cents(id)).toBe(1000);
  });

  it('voids a stake whose debit never landed, so a late copy of it moves nothing', async () => {
    const id = await account(1000);
    await runInDurableObject(casino(), async (inst, state) => {
      inst.pend.push({ id: 'ld', account: id, key: 'ld:in:' + id, c: 400, game: 'liars' });
      await state.storage.put('pend', inst.pend);
      await (await restart(state)).alarm();
    });
    expect((await tableMove(env, id, 'ld:in:' + id, -400, 'liars')).dup).toBe(true);
    expect(await cents(id)).toBe(1000);
  });

  it('keeps a failed refund and pays it on a later alarm', async () => {
    const id = await account(1000);
    await runInDurableObject(casino(), async (inst, state) => {
      const down = { ...env, DB: { prepare() { throw new Error('D1 down'); } } };
      const live = inst.env;
      inst.env = down;
      inst.pend.push({ id: 'bj', account: id, key: 'bj:x:' + id, c: 250, game: 'blackjack' });
      await tableMove(env, id, 'bj:x:' + id, -250, 'blackjack');
      await inst.unstake();
      expect(inst.pend).toHaveLength(1);
      expect(await cents(id)).toBe(750);
      inst.env = live;
      await inst.alarm();
      expect(inst.pend).toHaveLength(0);
    });
    expect(await cents(id)).toBe(1000);
  });

  it('keeps a buy-in the table seated through a restart', async () => {
    const id = await account(POKER.buyMin * 3);
    await runInDurableObject(casino(), async (inst, state) => {
      const c = { account: id, name: 'A', pid: 'p', ws: { send() {} } };
      await inst.poker.sit(c, POKER.buyMin, 1, () => {});
      expect(inst.pend).toEqual([]);
      const fresh = await restart(state);
      await fresh.alarm();
      expect(fresh.poker.seatOf(id)).toBeGreaterThanOrEqual(0);
    });
    expect(await cents(id)).toBe(POKER.buyMin * 2);
  });
});
