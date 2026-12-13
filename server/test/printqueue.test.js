import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import { client } from './helpers.js';
import worker from '../index.js';
import { LISTINGS, PRINTQ } from '../../src/net/protocol.js';
import { MARKET } from '../../src/economy/prices.js';
import { fresh } from '../../src/economy/actions.js';
import { putEconomy } from '../save.js';
import { tickMarket } from '../market.js';
import { tickPrints } from '../printqueue.js';

const ORIGIN = 'https://ubcsim.test';
const OPEN = { MARKET_OPEN: '1' };
let seq = 0, posters = 0;
const nonce = () => 'n' + Date.now().toString(36) + '-' + seq++;
const uuid = () => '00000000-0000-4000-9000-' + String(++posters).padStart(12, '0');
const row = (id) => env.DB.prepare('SELECT * FROM market_listings WHERE id = ?').bind(id).first();
const keepOf = (id) => env.DB.prepare('SELECT keep FROM posters WHERE id = ?').bind(id).first('keep');

/** A signed-in, verified, day-old player with a leased room and `c` cents; role sets a staff role. */
async function player(name, { c = 0, role = null } = {}) {
  const p = client(ORIGIN, OPEN);
  p.id = (await p.call('POST', '/api/session')).data.account.id;
  await p.call('PUT', '/api/profile', { body: { name } });
  await env.DB.prepare('UPDATE accounts SET email = ?, role = ?, created_at = created_at - ? WHERE id = ?').bind(p.id + '@test.ubc', role, LISTINGS.age + 1000, p.id).run();
  const s = fresh();
  s.wallet.cents = c;
  s.home = { ...s.home, unit: 'brock', since: Date.now() - 1000, until: Date.now() + 7 * 864e5 };
  const data = { v: 2, sections: {} };
  putEconomy(data, s);
  await env.DB.prepare('INSERT INTO saves (account_id, version, data, updated_at) VALUES (?, 1, ?, ?) ON CONFLICT(account_id) DO UPDATE SET data = excluded.data, version = saves.version + 1').bind(p.id, JSON.stringify(data), Date.now()).run();
  p.name = name;
  p.post = (body) => p.call('POST', '/api/market', { body });
  p.listPrint = (poster, cents = 1500) => p.post({ action: 'list', print: poster, c: cents, nonce: nonce() });
  p.review = (body) => p.call('POST', '/api/admin/market/prints', { body });
  p.queue = async (state = 'pending') => (await p.call('GET', '/api/admin/market/prints?state=' + state)).data;
  return p;
}
/** Pins a live poster for p with the given image bytes (hex). */
async function pin(p, hex = 'aa' + posters.toString(16).padStart(4, '0')) {
  const id = uuid(), now = Date.now();
  await env.DB.prepare("INSERT INTO posters (id, account_id, tx, tz, x, y, z, nx, ny, nz, created_at, expires_at, image) VALUES (?, ?, 0, 0, 0, 0, 0, 1, 0, 0, ?, ?, ?)").bind(id, p.id, now, now + 864e5, new Uint8Array(hex.match(/../g).map((h) => parseInt(h, 16))).buffer).run();
  return id;
}

describe('print listings', () => {
  it('start pending, unseen by buyers, and hold one of the poster keep', async () => {
    const seller = await player('Artist'), buyer = await player('Buyer', { c: 100000 }), poster = await pin(seller);
    const r = await seller.listPrint(poster);
    expect(r.status).toBe(201);
    expect(r.data.row).toMatchObject({ state: 'pending', item: { print: poster }, ref: MARKET.print[0] });
    expect(r.data.mine.map((x) => x.id)).toContain(r.data.row.id);
    expect(await keepOf(poster)).toBe(1);
    const open = (await buyer.call('GET', '/api/market')).data.open;
    expect(open.some((x) => x.id === r.data.row.id)).toBe(false);
    expect((await buyer.post({ action: 'buy', id: r.data.row.id, c: 1500, nonce: nonce() })).data.error).toBe('gone');
  });

  it('refuses prices outside MARKET.print, other players posters, a second listing of a poster and past PRINTQ.pending', async () => {
    const seller = await player('Busy'), other = await player('Other'), poster = await pin(seller);
    expect((await seller.listPrint(poster, MARKET.print[0] - 1)).data.error).toBe('price');
    expect((await seller.listPrint(poster, MARKET.print[1] + 1)).data.error).toBe('price');
    expect((await other.listPrint(poster)).status).toBe(404);
    expect((await seller.listPrint(poster)).status).toBe(201);
    expect((await seller.listPrint(poster)).data.error).toBe('listed');
    for (let i = 1; i < PRINTQ.pending; i++) expect((await seller.listPrint(await pin(seller))).status).toBe(201);
    expect((await seller.listPrint(await pin(seller))).data.error).toBe('pending');
  });

  it('approve opens it for buyers; a sale puts the print in the buyer home naming the listing; the approved image relists without review', async () => {
    const seller = await player('Painter'), buyer = await player('Collector', { c: 100000 }), helper = await player('Helper', { role: 'helper' });
    const poster = await pin(seller), id = (await seller.listPrint(poster, 2000)).data.row.id;
    const q = await helper.queue();
    expect(q.prints.find((x) => x.id === id)).toMatchObject({ poster, c: 2000, name: 'Painter', rejected: 0, reports: 0 });
    expect((await helper.call('GET', '/api/admin/market/prints?state=approved')).status).toBe(403);
    expect((await helper.review({ action: 'approve', id })).data).toMatchObject({ ok: true, state: 'open' });
    expect((await helper.review({ action: 'approve', id })).data.error).toBe('not_open');
    const audit = await env.DB.prepare("SELECT action, counted FROM staff_actions WHERE actor = ? AND target = ?").bind(helper.id, seller.id).all();
    expect(audit.results).toEqual([{ action: 'print_approve', counted: 1 }]);
    const open = (await buyer.call('GET', '/api/market')).data.open.find((x) => x.id === id);
    expect(open).toMatchObject({ state: 'open', item: { print: poster } });
    const b = await buyer.post({ action: 'buy', id, c: 2000, nonce: nonce() });
    expect(b.data.row.state).toBe('paid');
    const data = JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(buyer.id).first('data'));
    expect(data.sections.home.keys.home.decor).toEqual([{ id: 'print', poster, m: id }]);
    expect(await keepOf(poster)).toBe(1);
    expect((await buyer.call('GET', '/api/posters/' + poster + '?m=' + id)).status).toBe(200);
    const again = await seller.listPrint(poster, 2500);
    expect(again.data.row.state).toBe('open');
  });

  it('a packed print never lists as furniture: your own is refused and its keep untouched, a bought one lists only as a print resale', async () => {
    const seller = await player('Framer'), buyer = await player('Hanger', { c: 100000 }), mod = await player('Mod0', { role: 'mod' });
    const poster = await pin(seller), id = (await seller.listPrint(poster, 2000)).data.row.id;
    await mod.review({ action: 'approve', id });
    await buyer.post({ action: 'buy', id, c: 2000, nonce: nonce() });
    expect((await seller.call('POST', '/api/home/prints', { body: { poster } })).data.ok).toBe(true);
    expect(await keepOf(poster)).toBe(2);
    const decorOf = async (p) => JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(p.id).first('data')).sections.home.keys.home.decor;
    const before = await decorOf(seller);
    const r = await seller.post({ action: 'list', decor: 0, c: 1200, nonce: nonce() });
    expect(r.status).toBe(409);
    expect(r.data.error).toBe('not_listable');
    expect(await decorOf(seller)).toEqual(before);
    const resale = await buyer.post({ action: 'list', decor: 0, c: 1200, nonce: nonce() });
    expect(resale.status).toBe(201);
    expect(resale.data.row.item).toEqual({ print: poster, m: id, roy: 120 });
    expect(await keepOf(poster)).toBe(2);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM market_listings WHERE k = 'decor' AND item_id = 'print'").first('n')).toBe(0);
  });

  it('reject closes it with a reason, frees the keep, blocks the same image and three in a week start the cooldown', async () => {
    const seller = await player('Doodler'), mod = await player('Mod', { role: 'mod' });
    const reject = async (hex) => {
      const poster = await pin(seller, hex), id = (await seller.listPrint(poster)).data.row.id;
      expect((await mod.review({ action: 'reject', id })).data.error).toBe('bad_reason');
      expect((await mod.review({ action: 'reject', id, why: 'effort' })).data.state).toBe('rejected');
      expect(await keepOf(poster)).toBe(0);
      return { poster, id };
    };
    const first = await reject('bb01');
    expect(await row(first.id)).toMatchObject({ state: 'rejected', why: 'effort', reviewer: mod.id });
    expect((await seller.listPrint(await pin(seller, 'bb01'))).data.error).toBe('rejected');
    await reject('bb02');
    await reject('bb03');
    expect((await seller.listPrint(await pin(seller, 'bb04'))).data.error).toBe('cooldown');
    expect((await mod.queue()).prints.some((x) => x.seller_id)).toBe(false);
    const mine = (await seller.call('GET', '/api/market')).data.mine.find((x) => x.id === first.id);
    expect(mine).toMatchObject({ state: 'rejected', why: 'effort' });
  });

  it('refuses a decision on your own listing or a device-linked account, and a role without prints', async () => {
    const helper = await player('Self', { role: 'helper' }), alt = await player('Alt'), plain = await player('Plain');
    const own = (await helper.listPrint(await pin(helper))).data.row.id;
    expect((await helper.review({ action: 'approve', id: own })).data.error).toBe('self');
    const id = (await alt.listPrint(await pin(alt))).data.row.id;
    await env.DB.prepare('UPDATE sessions SET device = ? WHERE account_id IN (?, ?)').bind('dev-' + alt.id.slice(0, 8), helper.id, alt.id).run();
    expect((await helper.review({ action: 'approve', id })).data.error).toBe('linked');
    expect((await plain.review({ action: 'approve', id })).status).toBe(403);
  });

  it('revoke (mod and up) delists the image and blanks prints sold of it; the buyer can report a print once', async () => {
    const seller = await player('Seller2'), buyer = await player('Buyer2', { c: 100000 }), mod = await player('Mod2', { role: 'mod' }), helper = await player('Helper2', { role: 'helper' });
    const poster = await pin(seller), id = (await seller.listPrint(poster)).data.row.id;
    await mod.review({ action: 'approve', id });
    await buyer.post({ action: 'buy', id, c: 1500, nonce: nonce() });
    expect((await buyer.call('POST', '/api/market/report', { body: { id, reason: 'sexual' } })).data).toEqual({ ok: true });
    expect((await buyer.call('POST', '/api/market/report', { body: { id, reason: 'sexual' } })).data).toMatchObject({ again: true });
    expect((await seller.call('POST', '/api/market/report', { body: { id, reason: 'spam' } })).status).toBe(404);
    const relist = (await seller.listPrint(poster)).data.row;
    const img = (await mod.queue('approved')).images.find((x) => x.poster_id === poster);
    expect(img).toMatchObject({ sold: 1, reports: 1 });
    const focus = '/api/admin/market/prints?state=approved&focus=' + id;
    expect((await mod.call('GET', focus)).data.images).toEqual([img]);
    expect((await helper.call('GET', focus)).status).toBe(403);
    expect((await helper.review({ action: 'revoke', hash: img.hash })).status).toBe(403);
    expect((await mod.review({ action: 'revoke', hash: img.hash })).data).toMatchObject({ ok: true, sold: 1 });
    expect(await row(relist.id)).toMatchObject({ state: 'returned', why: 'revoked' });
    expect((await buyer.call('GET', '/api/posters/' + poster + '?m=' + id)).status).toBe(404);
    expect((await mod.call('GET', focus)).data.images).toEqual([]);
    expect((await buyer.call('GET', '/api/posters/' + poster)).status).toBe(200);
    expect((await seller.listPrint(poster)).data.error).toBe('rejected');
  });

  it('the cron returns stale pending listings and ones whose poster was hidden; delist withdraws a pending one', async () => {
    const seller = await player('Waiter'), now = Date.now();
    const a = await pin(seller), b = await pin(seller), c = await pin(seller);
    const stale = (await seller.listPrint(a)).data.row.id, hidden = (await seller.listPrint(b)).data.row.id, mine = (await seller.listPrint(c)).data.row.id;
    await env.DB.prepare('UPDATE market_listings SET expires_at = ? WHERE id = ?').bind(now - 1, stale).run();
    await env.DB.prepare("UPDATE posters SET status = 'hidden' WHERE id = ?").bind(b).run();
    await tickMarket(env, now);
    await tickPrints(env, now);
    expect(await row(stale)).toMatchObject({ state: 'returned', why: 'stale' });
    expect(await row(hidden)).toMatchObject({ state: 'returned', why: 'poster' });
    expect(await keepOf(a)).toBe(0);
    expect(await keepOf(b)).toBe(0);
    expect((await seller.post({ action: 'delist', id: mine })).data.row).toMatchObject({ state: 'returned', why: 'delisted' });
    expect(await keepOf(c)).toBe(0);
  });
});

describe('print editions', () => {
  const cents = async (p) => JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(p.id).first('data')).sections.wallet.keys.wallet.cents;
  const decorOf = async (p) => JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(p.id).first('data')).sections.home.keys.home.decor || [];
  /** Sells a print of `poster` to a new buyer at c cents; resolves with { buyer, id }. */
  async function sell(seller, mod, poster, c = 1500) {
    const buyer = await player('Buyer' + seq, { c: 100000 }), l = (await seller.listPrint(poster, c)).data.row;
    if (l.state === 'pending') await mod.review({ action: 'approve', id: l.id });
    expect((await buyer.post({ action: 'buy', id: l.id, c, nonce: nonce() })).data.row.state).toBe('paid');
    return { buyer, id: l.id };
  }
  /** Records n earlier sales of the poster, as the audit log keeps them. */
  const sold = (seller, poster, n, state = 'paid') => env.DB.batch(Array.from({ length: n }, (_, i) =>
    env.DB.prepare("INSERT INTO market_listings (id, seller_id, nonce, k, item_id, item, ref, c, fee, state, buyer_id, created_at, expires_at, sold_at, at) VALUES (?, ?, ?, 'print', ?, ?, 500, 500, 50, ?, 'someone', 1, 2, ?, 3)")
      .bind(Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join(''), seller.id, nonce(), poster, JSON.stringify({ print: poster }), state, 1000 + i)));

  it('numbers each sale in the order it sold, shows sold and left, and names the artist with the print image', async () => {
    const seller = await player('Maya'), mod = await player('ModE1', { role: 'mod' }), poster = await pin(seller);
    const a = await sell(seller, mod, poster), b = await sell(seller, mod, poster);
    const bought = async (x) => (await x.buyer.call('GET', '/api/market')).data.bought.find((r) => r.id === x.id);
    expect(await bought(a)).toMatchObject({ no: 1, ed: { sold: 2, of: PRINTQ.edition } });
    expect(await bought(b)).toMatchObject({ no: 2, ed: { sold: 2, of: PRINTQ.edition } });
    const img = await b.buyer.call('GET', '/api/posters/' + poster + '?m=' + b.id);
    expect([img.headers.get('X-Print-No'), img.headers.get('X-Print-Of'), decodeURIComponent(img.headers.get('X-Print-By'))]).toEqual(['2', String(PRINTQ.edition), 'Maya']);
    expect((await b.buyer.call('GET', '/api/posters/' + poster)).headers.get('X-Print-No')).toBe(null);
    const open = (await seller.listPrint(poster)).data.row.id;
    expect((await a.buyer.call('GET', '/api/market')).data.open.find((r) => r.id === open)).toMatchObject({ ed: { sold: 2, of: PRINTQ.edition } });
    expect((await a.buyer.call('GET', '/api/market')).data.open.find((r) => r.id === open).no).toBeUndefined();
    expect((await seller.call('GET', '/api/home/prints')).data.posters.find((x) => x.id === poster)).toMatchObject({ sold: 2, of: PRINTQ.edition });
  });

  it('sells PRINTQ.edition prints of a poster and no more; a reversed sale keeps its number; own-room prints stay free', async () => {
    const seller = await player('Limited'), mod = await player('ModE2', { role: 'mod' }), poster = await pin(seller);
    await sold(seller, poster, PRINTQ.edition - 2);
    await sold(seller, poster, 1, 'reversed');
    const last = await sell(seller, mod, poster);
    expect((await last.buyer.call('GET', '/api/market')).data.bought[0]).toMatchObject({ no: PRINTQ.edition, ed: { sold: PRINTQ.edition } });
    expect((await seller.listPrint(poster)).data.error).toBe('sold_out');
    expect((await seller.call('POST', '/api/home/prints', { body: { poster } })).data.ok).toBe(true);
    const other = await pin(seller);
    expect((await seller.listPrint(other)).status).toBe(201);
  });

  it('refuses a buy of a listing left open once the edition has sold out', async () => {
    const seller = await player('Racer'), mod = await player('ModE3', { role: 'mod' }), buyer = await player('Late', { c: 100000 }), poster = await pin(seller);
    const id = (await seller.listPrint(poster)).data.row.id;
    await mod.review({ action: 'approve', id });
    await sold(seller, poster, PRINTQ.edition);
    expect((await buyer.post({ action: 'buy', id, c: 1500, nonce: nonce() })).data.error).toBe('gone');
    expect(await cents(buyer)).toBe(100000);
  });

  it('revoking an image refunds every print of it sold, once: buyer whole, seller pays back, print out of the home, a note each', async () => {
    const seller = await player('Revoked'), mod = await player('ModE4', { role: 'mod' }), poster = await pin(seller);
    const a = await sell(seller, mod, poster, 6000), b = await sell(seller, mod, poster, 6000);
    await b.buyer.call('POST', '/api/home/prints/drop', { body: { i: 0 } });
    expect(await cents(seller)).toBe(2 * 5400);
    const img = (await mod.queue('approved')).images.find((x) => x.poster_id === poster);
    expect((await mod.review({ action: 'revoke', hash: img.hash })).data).toMatchObject({ ok: true, sold: 2, refunded: 2 });
    expect(await cents(a.buyer)).toBe(100000);
    expect(await cents(b.buyer)).toBe(100000);
    expect(await cents(seller)).toBe(0);
    expect(await decorOf(a.buyer)).toEqual([]);
    expect(await keepOf(poster)).toBe(0);
    expect(await row(a.id)).toMatchObject({ state: 'reversed', why: 'reversed' });
    const v = await env.DB.prepare('SELECT mode, why, rule, item, refund, clawed, short, actor FROM market_reversals WHERE listing_id = ?').bind(a.id).first();
    expect(v).toEqual({ mode: 'auto', why: 'removed', rule: 'refund', item: 'removed', refund: 6000, clawed: 5400, short: 0, actor: mod.id });
    expect((await a.buyer.call('GET', '/api/market/notes')).data.notes.map((n) => n.text)).toEqual(['Refunded · Print No. 1 removed. $60.00 is back in your wallet.']);
    expect((await seller.call('GET', '/api/market/notes')).data.notes).toHaveLength(2);
    expect((await mod.call('POST', '/api/admin/market/reverse', { body: { id: a.id, why: 'scam' } })).data.error).toBe('reversed');
    expect(await cents(a.buyer)).toBe(100000);
  });

  it('never pays a sale twice: a sale staff reversed, and a revoke followed by the poster removal, each refund once', async () => {
    const seller = await player('Twice'), mod = await player('ModE6', { role: 'mod' }), admin = await player('AdminE6', { role: 'admin' }), poster = await pin(seller);
    const a = await sell(seller, mod, poster, 6000), b = await sell(seller, mod, poster, 6000);
    expect((await mod.call('POST', '/api/admin/market/reverse', { body: { id: a.id, why: 'mistake' } })).status).toBe(200);
    expect(await cents(a.buyer)).toBe(100000);
    const img = (await mod.queue('approved')).images.find((x) => x.poster_id === poster);
    expect((await mod.review({ action: 'revoke', hash: img.hash })).data).toMatchObject({ ok: true, refunded: 1 });
    expect((await mod.review({ action: 'revoke', hash: img.hash })).data.error).toBe('not_open');
    expect((await admin.call('POST', '/api/admin/posters/' + poster, { body: { action: 'remove' } })).data).toEqual({ ok: true });
    expect((await admin.call('POST', '/api/admin/posters/' + poster, { body: { action: 'remove' } })).status).toBe(404);
    expect([await cents(a.buyer), await cents(b.buyer), await cents(seller)]).toEqual([100000, 100000, 0]);
    expect(await env.DB.prepare('SELECT COUNT(*) AS n, SUM(refund) AS refund, SUM(clawed) AS clawed FROM market_reversals WHERE seller_id = ?').bind(seller.id).first()).toEqual({ n: 2, refund: 12000, clawed: 10800 });
  });

  it('a removal completes a premium-only reversal once: the buyer gets the rest they paid and loses the frame, the seller pays the rest back, retries pay nothing', async () => {
    const seller = await player('Premium'), mod = await player('ModE7', { role: 'mod' }), admin = await player('AdminE7', { role: 'admin' }), poster = await pin(seller);
    const a = await sell(seller, mod, poster, 6000), b = await sell(seller, mod, poster, 6000);
    expect((await mod.call('POST', '/api/admin/market/reverse', { body: { id: a.id, why: 'mistake', premium: true } })).status).toBe(200);
    expect((await mod.call('POST', '/api/admin/market/reverse', { body: { id: b.id, why: 'alt', premium: true } })).status).toBe(200);
    expect([await cents(a.buyer), await cents(b.buyer), await cents(seller)]).toEqual([99500, 94000, 0]);
    expect(await decorOf(a.buyer)).toEqual([{ id: 'print', poster, m: a.id }]);
    await a.buyer.call('GET', '/api/market/notes');
    const img = (await mod.queue('approved')).images.find((x) => x.poster_id === poster);
    expect((await mod.review({ action: 'revoke', hash: img.hash })).data).toMatchObject({ ok: true, refunded: 1 });
    expect([await cents(a.buyer), await cents(b.buyer), await cents(seller)]).toEqual([100000, 94000, 0]);
    expect(await decorOf(a.buyer)).toEqual([]);
    expect(await decorOf(b.buyer)).toHaveLength(1);
    expect(await keepOf(poster)).toBe(1);
    const v = await env.DB.prepare('SELECT mode, why, rule, item, refund, clawed, short, actor FROM market_reversals WHERE listing_id = ?').bind(a.id).first();
    expect(v).toEqual({ mode: 'premium', why: 'mistake', rule: 'refund', item: 'removed', refund: 6000, clawed: 5500, short: 0, actor: mod.id });
    expect((await a.buyer.call('GET', '/api/market/notes')).data.notes.map((n) => n.text)).toEqual(['Refunded · Print No. 1 removed. $5.00 is back in your wallet.']);
    expect((await admin.call('POST', '/api/admin/posters/' + poster, { body: { action: 'remove' } })).data).toEqual({ ok: true });
    expect((await mod.call('POST', '/api/admin/market/reverse', { body: { id: a.id, why: 'scam' } })).data.error).toBe('reversed');
    expect([await cents(a.buyer), await cents(b.buyer), await cents(seller)]).toEqual([100000, 94000, 0]);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n, SUM(c) AS c FROM market_moves WHERE key = ?").bind('mkt:' + a.id + ':rest').first()).toEqual({ n: 1, c: 500 });
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM market_reversals WHERE seller_id = ?').bind(seller.id).first('n')).toBe(2);
  });

  it('completing a premium-only reversal when the seller is short still makes the buyer whole and logs the debt', async () => {
    const seller = await player('PremiumShort', { c: 100000 }), mod = await player('ModE8', { role: 'mod' }), admin = await player('AdminE8', { role: 'admin' }), poster = await pin(seller);
    const a = await sell(seller, mod, poster, 20000);
    expect((await mod.call('POST', '/api/admin/market/reverse', { body: { id: a.id, why: 'mistake', premium: true } })).status).toBe(200);
    expect([await cents(a.buyer), await cents(seller)]).toEqual([99500, 100000 + 18000 - 19500]);
    const data = JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(seller.id).first('data'));
    data.sections.wallet.keys.wallet.cents = 0;
    await env.DB.prepare('UPDATE saves SET data = ?, version = version + 1 WHERE account_id = ?').bind(JSON.stringify(data), seller.id).run();
    const sold = await env.DB.prepare('UPDATE market_reversals SET clawed = 17000 WHERE listing_id = ?').bind(a.id).run();
    expect(sold.meta.changes).toBe(1);
    expect((await admin.call('POST', '/api/admin/posters/' + poster, { body: { action: 'remove' } })).data).toEqual({ ok: true });
    expect([await cents(a.buyer), await cents(seller)]).toEqual([100000, 0]);
    expect(await env.DB.prepare('SELECT rule, item, refund, clawed, short FROM market_reversals WHERE listing_id = ?').bind(a.id).first()).toEqual({ rule: 'refund', item: 'removed', refund: 20000, clawed: 17000, short: 1000 });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM anomalies WHERE account_id = ? AND kind = 'market_debt'").bind(seller.id).first('n')).toBe(1);
  });

  it('an admin removing the poster refunds its prints; a seller who spent the money leaves the buyer whole and a debt logged; a hidden poster refunds nothing', async () => {
    const seller = await player('Removed'), mod = await player('ModE5', { role: 'mod' }), admin = await player('AdminE5', { role: 'admin' }), poster = await pin(seller);
    const a = await sell(seller, mod, poster, 20000);
    await env.DB.prepare("UPDATE posters SET status = 'hidden' WHERE id = ?").bind(poster).run();
    await tickPrints(env, Date.now());
    expect(await cents(a.buyer)).toBe(80000);
    const data = JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(seller.id).first('data'));
    data.sections.wallet.keys.wallet.cents = 1000;
    await env.DB.prepare('UPDATE saves SET data = ?, version = version + 1 WHERE account_id = ?').bind(JSON.stringify(data), seller.id).run();
    expect((await admin.call('POST', '/api/admin/posters/' + poster, { body: { action: 'remove' } })).data).toEqual({ ok: true });
    expect(await cents(a.buyer)).toBe(100000);
    expect(await cents(seller)).toBe(0);
    expect(await decorOf(a.buyer)).toEqual([]);
    expect(await env.DB.prepare('SELECT rule, refund, clawed, short FROM market_reversals WHERE listing_id = ?').bind(a.id).first()).toEqual({ rule: 'refund', refund: 20000, clawed: 1000, short: 17000 });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM anomalies WHERE account_id = ? AND kind = 'market_debt'").bind(seller.id).first('n')).toBe(1);
  });

  const reverse = (mod, id, why, premium = false) => mod.call('POST', '/api/admin/market/reverse', { body: { id, why, premium } });
  /** B resells the print it holds (its only decor piece) to a new buyer at c cents; resolves with { buyer, id }. */
  async function resell(holder, c = 10000) {
    const buyer = await player('Next' + seq, { c: 100000 }), l = await holder.post({ action: 'list', decor: 0, c, nonce: nonce() });
    expect(l.data.row).toMatchObject({ state: 'open' });
    expect((await buyer.post({ action: 'buy', id: l.data.row.id, c, nonce: nonce() })).data.row.state).toBe('paid');
    return { buyer, id: l.data.row.id };
  }

  it('resells a bought print with no review: the buyer pays the price, the reseller keeps 80%, the artist gets 10%, and the print keeps its number', async () => {
    const artist = await player('Artist1'), mod = await player('ModR1', { role: 'mod' }), poster = await pin(artist);
    const a = await sell(artist, mod, poster, 6000);
    expect((await a.buyer.post({ action: 'list', decor: 0, c: 400, nonce: nonce() })).data.error).toBe('price');
    const l = (await a.buyer.post({ action: 'list', decor: 0, c: 10000, nonce: nonce() })).data.row;
    expect(l).toMatchObject({ state: 'open', item: { print: poster, m: a.id, roy: 1000 }, fee: 1000, no: 1, ed: { sold: 1, of: PRINTQ.edition }, by: { name: 'Artist1' } });
    expect(await decorOf(a.buyer)).toEqual([]);
    expect((await mod.queue()).prints.some((x) => x.poster === poster)).toBe(false);
    const c = await player('Collector1', { c: 100000 });
    expect((await c.call('GET', '/api/market')).data.open.find((r) => r.id === l.id)).toMatchObject({ no: 1, by: { name: 'Artist1' }, mine: false });
    expect((await c.post({ action: 'buy', id: l.id, c: 10000, nonce: nonce() })).data.row.state).toBe('paid');
    expect([await cents(c), await cents(a.buyer), await cents(artist)]).toEqual([90000, 100000 - 6000 + 8000, 5400 + 1000]);
    expect(await decorOf(c)).toEqual([{ id: 'print', poster, m: a.id }]);
    expect(await keepOf(poster)).toBe(1);
    expect((await c.call('GET', '/api/market')).data.bought[0]).toMatchObject({ id: l.id, no: 1, ed: { sold: 1 }, by: { name: 'Artist1' } });
    const img = await c.call('GET', '/api/posters/' + poster + '?m=' + a.id);
    expect([img.status, img.headers.get('X-Print-No'), decodeURIComponent(img.headers.get('X-Print-By'))]).toEqual([200, '1', 'Artist1']);
    expect((await artist.call('GET', '/api/home/prints')).data.posters.find((x) => x.id === poster)).toMatchObject({ sold: 1 });
    expect((await c.call('POST', '/api/market/report', { body: { id: l.id, reason: 'spam' } })).data).toEqual({ ok: true });
    expect((await mod.call('GET', '/api/admin/market/prints?state=approved&focus=' + l.id)).data.images).toMatchObject([{ poster_id: poster, reports: 1 }]);
  });

  it('refuses a resale of a print on the wall, of a revoked image and of a hidden poster; an open resale of a hidden poster cannot be bought', async () => {
    const artist = await player('Artist2'), mod = await player('ModR2', { role: 'mod' }), poster = await pin(artist), other = await pin(artist);
    const a = await sell(artist, mod, poster), b = await sell(artist, mod, other);
    const l = (await b.buyer.post({ action: 'list', decor: 0, c: 3000, nonce: nonce() })).data.row;
    await env.DB.prepare("UPDATE posters SET status = 'hidden' WHERE id = ?").bind(other).run();
    const late = await player('Late2', { c: 100000 });
    expect((await late.post({ action: 'buy', id: l.id, c: 3000, nonce: nonce() })).data.error).toBe('gone');
    const data = JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(a.buyer.id).first('data'));
    Object.assign(data.sections.home.keys.home.decor[0], { s: 0, t: 4.75, r: 1, k: 1, y: 1.25 });
    await env.DB.prepare('UPDATE saves SET data = ?, version = version + 1 WHERE account_id = ?').bind(JSON.stringify(data), a.buyer.id).run();
    expect((await a.buyer.post({ action: 'list', decor: 0, c: 3000, nonce: nonce() })).data.error).toBe('out');
    for (const k of ['s', 't', 'r', 'k', 'y']) delete data.sections.home.keys.home.decor[0][k];
    await env.DB.prepare('UPDATE saves SET data = ?, version = version + 1 WHERE account_id = ?').bind(JSON.stringify(data), a.buyer.id).run();
    await env.DB.prepare("UPDATE print_images SET state = 'revoked' WHERE poster_id = ?").bind(poster).run();
    expect((await a.buyer.post({ action: 'list', decor: 0, c: 3000, nonce: nonce() })).data.error).toBe('gone');
    expect(await decorOf(a.buyer)).toHaveLength(1);
  });

  it('an expired resale goes back to the reseller as the same numbered print', async () => {
    const artist = await player('Artist3'), mod = await player('ModR3', { role: 'mod' }), poster = await pin(artist), a = await sell(artist, mod, poster);
    const l = (await a.buyer.post({ action: 'list', decor: 0, c: 3000, nonce: nonce() })).data.row;
    expect((await a.buyer.post({ action: 'delist', id: l.id })).data.row).toMatchObject({ state: 'returned', why: 'delisted' });
    expect(await decorOf(a.buyer)).toEqual([{ id: 'print', poster, m: a.id }]);
    expect(await keepOf(poster)).toBe(1);
  });

  it('a removal after a resale refunds only the holder, for what they paid: the reseller gives back 80%, the artist the royalty, earlier sales stand, and nothing pays twice', async () => {
    const artist = await player('Artist4'), mod = await player('ModR4', { role: 'mod' }), admin = await player('AdminR4', { role: 'admin' }), poster = await pin(artist);
    const a = await sell(artist, mod, poster, 6000), b = await resell(a.buyer, 10000);
    expect((await admin.call('POST', '/api/admin/posters/' + poster, { body: { action: 'remove' } })).data).toEqual({ ok: true });
    expect([await cents(b.buyer), await cents(a.buyer), await cents(artist)]).toEqual([100000, 94000, 5400]);
    expect(await decorOf(b.buyer)).toEqual([]);
    const rows = await env.DB.prepare('SELECT listing_id, mode, refund, clawed, short FROM market_reversals WHERE listing_id IN (?, ?)').bind(a.id, b.id).all();
    expect(rows.results).toEqual([{ listing_id: b.id, mode: 'auto', refund: 10000, clawed: 9000, short: 0 }]);
    expect((await b.buyer.call('GET', '/api/market/notes')).data.notes.map((n) => n.text)).toEqual(['Refunded · Print No. 1 removed. $100.00 is back in your wallet.']);
    expect((await admin.call('POST', '/api/admin/posters/' + poster, { body: { action: 'remove' } })).status).toBe(404);
    expect((await reverse(mod, a.id, 'mistake')).data.error).toBe('item_gone');
    expect([await cents(b.buyer), await cents(a.buyer), await cents(artist)]).toEqual([100000, 94000, 5400]);
  });

  it('a revoke while the holder has the print listed closes the listing and refunds the holder', async () => {
    const artist = await player('Artist5'), mod = await player('ModR5', { role: 'mod' }), poster = await pin(artist), a = await sell(artist, mod, poster, 6000);
    const l = (await a.buyer.post({ action: 'list', decor: 0, c: 10000, nonce: nonce() })).data.row;
    const img = (await mod.queue('approved')).images.find((x) => x.poster_id === poster);
    expect(img.sold).toBe(1);
    expect((await mod.review({ action: 'revoke', hash: img.hash })).data).toMatchObject({ ok: true, sold: 1, refunded: 1 });
    expect(await row(l.id)).toMatchObject({ state: 'reversed', why: 'staff' });
    expect([await cents(a.buyer), await cents(artist)]).toEqual([100000, 0]);
    expect(await decorOf(a.buyer)).toEqual([]);
    expect(await keepOf(poster)).toBe(0);
    const late = await player('Late5', { c: 100000 });
    expect((await late.post({ action: 'buy', id: l.id, c: 10000, nonce: nonce() })).data.error).toBe('gone');
    expect((await a.buyer.post({ action: 'claim', id: l.id })).data.row.state).toBe('reversed');
    expect(await decorOf(a.buyer)).toEqual([]);
  });

  it('after staff reverse the resale, the print is back with the reseller and a removal refunds their own purchase; a buyer whose sale was reversed for its premium can relist, and is topped up and loses the frame on removal', async () => {
    const artist = await player('Artist6'), mod = await player('ModR6', { role: 'mod' }), admin = await player('AdminR6', { role: 'admin' }), poster = await pin(artist), other = await pin(artist);
    const a = await sell(artist, mod, poster, 6000), b = await resell(a.buyer, 10000);
    expect((await reverse(mod, b.id, 'mistake')).status).toBe(200);
    expect([await cents(b.buyer), await cents(a.buyer), await cents(artist)]).toEqual([100000, 94000, 5400]);
    expect(await decorOf(a.buyer)).toEqual([{ id: 'print', poster, m: a.id }]);
    expect(await decorOf(b.buyer)).toEqual([]);
    const p = await sell(artist, mod, other, 6000);
    expect((await reverse(mod, p.id, 'mistake', true)).status).toBe(200);
    expect(await cents(p.buyer)).toBe(99500);
    expect(await decorOf(p.buyer)).toEqual([{ id: 'print', poster: other, m: p.id }]);
    const again = (await p.buyer.post({ action: 'list', decor: 0, c: 3000, nonce: nonce() })).data.row;
    expect(again).toMatchObject({ state: 'open', item: { print: other, m: p.id } });
    expect((await p.buyer.post({ action: 'delist', id: again.id })).data.row.state).toBe('returned');
    expect((await admin.call('POST', '/api/admin/posters/' + poster, { body: { action: 'remove' } })).data).toEqual({ ok: true });
    expect((await admin.call('POST', '/api/admin/posters/' + other, { body: { action: 'remove' } })).data).toEqual({ ok: true });
    expect([await cents(b.buyer), await cents(a.buyer), await cents(p.buyer)]).toEqual([100000, 100000, 100000]);
    expect(await decorOf(a.buyer)).toEqual([]);
    expect(await decorOf(p.buyer)).toEqual([]);
    expect(await env.DB.prepare('SELECT mode, item, refund FROM market_reversals WHERE listing_id = ?').bind(p.id).first()).toEqual({ mode: 'premium', item: 'removed', refund: 6000 });
    expect((await p.buyer.call('GET', '/api/posters/' + other + '?m=' + p.id)).status).toBe(404);
    expect(await cents(artist)).toBe(0);
    expect(await env.DB.prepare('SELECT refund, clawed, short FROM market_reversals WHERE listing_id = ?').bind(a.id).first()).toEqual({ refund: 6000, clawed: 5300, short: 100 });
  });

  it('tops up the current holder of a resold print whose resale was reversed for its premium: the rest they paid, frame gone, artist royalty back, the earlier owner untouched', async () => {
    const artist = await player('Artist7'), mod = await player('ModR7', { role: 'mod' }), admin = await player('AdminR7', { role: 'admin' }), poster = await pin(artist);
    const a = await sell(artist, mod, poster, 6000), b = await resell(a.buyer, 10000);
    expect((await reverse(mod, b.id, 'mistake', true)).status).toBe(200);
    expect([await cents(b.buyer), await cents(a.buyer), await cents(artist)]).toEqual([99500, 92500, 6400]);
    expect((await admin.call('POST', '/api/admin/posters/' + poster, { body: { action: 'remove' } })).data).toEqual({ ok: true });
    expect([await cents(b.buyer), await cents(a.buyer), await cents(artist)]).toEqual([100000, 92500, 5400]);
    expect(await decorOf(b.buyer)).toEqual([]);
    expect(await keepOf(poster)).toBe(0);
    expect(await env.DB.prepare('SELECT mode, item, refund, clawed, short FROM market_reversals WHERE listing_id = ?').bind(b.id).first()).toEqual({ mode: 'premium', item: 'removed', refund: 10000, clawed: 10500, short: 0 });
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM market_reversals WHERE listing_id = ?').bind(a.id).first('n')).toBe(0);
    const img = await env.DB.prepare("SELECT hash FROM print_images WHERE poster_id = ?").bind(poster).first('hash');
    await env.DB.prepare("UPDATE print_images SET state = 'approved' WHERE hash = ?").bind(img).run();
    expect((await mod.review({ action: 'revoke', hash: img })).data).toMatchObject({ ok: true, refunded: 0 });
    expect([await cents(b.buyer), await cents(a.buyer), await cents(artist)]).toEqual([100000, 92500, 5400]);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM market_moves WHERE key LIKE ? OR key LIKE ?").bind('mkt:' + a.id + ':rest%', 'mkt:' + b.id + ':rest').first('n')).toBe(1);
  });

  it('never tops up an earlier owner: a buyer whose sale was reversed for its premium and who sold the print on gets nothing more, and the holder is refunded', async () => {
    const artist = await player('Artist8', { c: 50000 }), mod = await player('ModR8', { role: 'mod' }), admin = await player('AdminR8', { role: 'admin' }), poster = await pin(artist);
    const a = await sell(artist, mod, poster, 6000);
    expect((await reverse(mod, a.id, 'mistake', true)).status).toBe(200);
    const b = await resell(a.buyer, 10000);
    expect([await cents(b.buyer), await cents(a.buyer), await cents(artist)]).toEqual([90000, 107500, 50000 + 5400 - 5500 + 1000]);
    expect((await admin.call('POST', '/api/admin/posters/' + poster, { body: { action: 'remove' } })).data).toEqual({ ok: true });
    expect([await cents(b.buyer), await cents(a.buyer), await cents(artist)]).toEqual([100000, 99500, 49900]);
    expect(await env.DB.prepare('SELECT mode, item, refund FROM market_reversals WHERE listing_id = ?').bind(a.id).first()).toEqual({ mode: 'premium', item: 'kept', refund: 5500 });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM market_moves WHERE key = ?").bind('mkt:' + a.id + ':rest').first('n')).toBe(0);
    expect(await env.DB.prepare('SELECT mode, refund, clawed FROM market_reversals WHERE listing_id = ?').bind(b.id).first()).toEqual({ mode: 'auto', refund: 10000, clawed: 9000 });
  });
});

describe('print review page', () => {
  it('serves the page at /mod/print/<id> unindexed, with a generic title and nothing of the listing', async () => {
    const res = await worker.fetch(new Request(ORIGIN + '/mod/print/0123456789abcdef'), env);
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    const html = await res.text();
    expect(html).toContain('<meta name="robots" content="noindex, nofollow">');
    expect(html).toContain('<title>UBC Sim staff</title>');
    expect(html).not.toMatch(/og:|twitter:|name="description"/);
    expect(html).not.toContain('0123456789abcdef');
    expect((await worker.fetch(new Request(ORIGIN + '/mod/print/not-a-listing'), env)).status).toBe(404);
  });

  it('reads one listing for staff only, with the seller history and who decided it, and never acts on a GET', async () => {
    const seller = await player('Page Seller'), helper = await player('Page Helper', { role: 'helper' }), plain = await player('Page Plain');
    const poster = await pin(seller), id = (await seller.listPrint(poster, 2500)).data.row.id;
    const get = (p, q = '') => p.call('GET', '/api/admin/market/prints?id=' + id + q);
    expect((await client(ORIGIN, OPEN).call('GET', '/api/admin/market/prints?id=' + id)).status).toBe(404);
    expect((await get(plain)).status).toBe(403);
    expect((await get(seller)).status).toBe(403);
    const r = await get(helper, '&action=approve&why=art');
    expect(r.status).toBe(200);
    expect(r.data.print).toMatchObject({ id, poster, c: 2500, state: 'pending', name: 'Page Seller', reports: 0, rejected: 0, by: null });
    expect(r.data.print).not.toHaveProperty('seller_id');
    expect((await row(id)).state).toBe('pending');
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM staff_actions WHERE actor = ?').bind(helper.id).first('n')).toBe(0);
    expect((await helper.call('GET', '/api/admin/market/prints?id=ffffffffffffffff')).data.error).toBe('no_listing');
    expect((await plain.review({ action: 'approve', id })).status).toBe(403);
    expect((await row(id)).state).toBe('pending');
    expect((await helper.review({ action: 'reject', id, why: 'effort' })).data).toMatchObject({ ok: true, state: 'rejected' });
    const after = (await get(helper)).data.print;
    expect(after).toMatchObject({ state: 'rejected', why: 'effort', by: { name: 'Page Helper' } });
    expect(after.by).toHaveProperty('code');
    expect(after.reviewed_at).toBeGreaterThan(0);
    expect((await helper.review({ action: 'approve', id })).data.error).toBe('not_open');
  });
});
