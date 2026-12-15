// Equip compatibility (AGA-566): one piece per attachment point, a watch, gloves and a necklace side by side, a full
// outfit exclusive with everything on the body but the hat and glasses it allows, outfit first for saved fits, one
// accessory toward a set, and the same fit through the server's save and reload for new and older clients.
import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import { client } from './helpers.js';
import { PIECE, CATALOG } from '../../src/player/cosmeticdata.js';
import { wearPiece, takeOff, normalizeFit, fitFromCloset, fitKey, coversOf, outfitAllows } from '../../src/economy/closet.js';
import { gearOf } from '../../src/economy/gear.js';
import { cleanFit, FIT_KEYS } from '../../src/net/protocol.js';

const WATCH = 'kitchen.watch.gingham.whites', CHAIN = 'curio.chain.pinstripe.mustard', SCARF = 'understory.scarf.plaid.moss.patch';
const BANDANA = 'harvest.bandana.gingham.loam.patch', GLOVES = 'harvest.gloves.stripe.clover.patch';
const FLANNEL = 'harvest.flannel.gingham.wheat.patch', OVERALLS = 'harvest.overalls.stripe.barn.patch', BOOTS = 'harvest.gumboots.stripe.denim.patch';
const PACK = 'understory.backpack.solid.moss', CAP = 'harvest.cap.solid.wheat', GLASSES = 'understory.roundglasses.solid.moss';
const DECKHAND = 'tidewater.l.deckhand', LINECOOK = 'kitchen.l.linecook', BUNNY = 'costume.bunny-onesie', ORBIT = 'costume.orbit-suit', MASCOT = 'thunderbird.l.mascot';
const e = (id, u = null, c = null) => [id, c, 0, 0, u];
const ids = (fit) => Object.fromEntries(Object.entries(fit).map(([k, v]) => [k, v[0]]));

describe('attachment points', () => {
  it('puts a watch on the wrist and gloves on the hands, and every other accessory at the neck', () => {
    expect(fitKey(PIECE[WATCH])).toBe('wrist');
    expect(fitKey(PIECE[GLOVES])).toBe('hands');
    for (const id of [CHAIN, SCARF, BANDANA, 'homecoming.scarf']) expect(fitKey(PIECE[id])).toBe('acc');
    for (const p of CATALOG.filter((x) => x.slot !== 'acc')) expect(fitKey(p)).toBe(p.slot);
    expect(FIT_KEYS).toEqual(['top', 'bottom', 'shoes', 'head', 'eyes', 'bag', 'acc', 'wrist', 'hands', 'outfit']);
  });

  it('wears a watch, a necklace and gloves together, and two necklaces replace each other', () => {
    let fit = [CHAIN, WATCH, GLOVES].reduce((f, id) => wearPiece(f, e(id)), {});
    expect(ids(fit)).toEqual({ acc: CHAIN, wrist: WATCH, hands: GLOVES });
    fit = wearPiece(fit, e(SCARF));
    expect(ids(fit)).toEqual({ acc: SCARF, wrist: WATCH, hands: GLOVES });
    expect(ids(takeOff(fit, fitKey(PIECE[WATCH])))).toEqual({ acc: SCARF, hands: GLOVES });
  });
});

describe('full outfits', () => {
  it('take off everything on the body, and a piece on the body takes the outfit off', () => {
    const dressed = [FLANNEL, OVERALLS, BOOTS, PACK, CHAIN, WATCH, GLOVES].reduce((f, id) => wearPiece(f, e(id)), {});
    expect(ids(wearPiece(dressed, e(DECKHAND)))).toEqual({ outfit: DECKHAND });
    expect(ids(wearPiece({ outfit: e(MASCOT) }, e(PACK)))).toEqual({ bag: PACK });
    expect(ids(wearPiece({ outfit: e(MASCOT) }, e(WATCH)))).toEqual({ wrist: WATCH });
    for (const o of CATALOG.filter((p) => p.slot === 'outfit')) expect(coversOf(o)).toEqual(expect.arrayContaining(['top', 'bottom', 'shoes', 'bag', 'acc', 'wrist', 'hands']));
  });

  it('keep a hat or glasses only where the outfit leaves the head or face free', () => {
    expect(outfitAllows(PIECE[LINECOOK])).toEqual({ head: true, eyes: true });
    expect(outfitAllows(PIECE[DECKHAND])).toEqual({ head: false, eyes: true });
    expect(outfitAllows(PIECE[BUNNY])).toEqual({ head: false, eyes: true });
    expect(outfitAllows(PIECE[ORBIT])).toEqual({ head: false, eyes: false });
    const top = { head: e(CAP), eyes: e(GLASSES) };
    expect(ids(wearPiece(top, e(LINECOOK)))).toEqual({ head: CAP, eyes: GLASSES, outfit: LINECOOK });
    expect(ids(wearPiece(top, e(DECKHAND)))).toEqual({ eyes: GLASSES, outfit: DECKHAND });
    expect(ids(wearPiece(top, e(BUNNY)))).toEqual({ eyes: GLASSES, outfit: BUNNY });
    expect(ids(wearPiece(top, e(ORBIT)))).toEqual({ outfit: ORBIT });
    expect(ids(wearPiece({ outfit: e(DECKHAND) }, e(CAP)))).toEqual({ head: CAP });
    expect(ids(wearPiece({ outfit: e(LINECOOK) }, e(CAP)))).toEqual({ head: CAP, outfit: LINECOOK });
    const hats = CATALOG.filter((p) => p.slot === 'outfit' && outfitAllows(p).head).map((p) => p.id).sort();
    expect(hats).toEqual(['costume.lab-coat-holo', 'curio.l.pawnbroker', 'kitchen.l.labcoat', 'kitchen.l.linecook', 'tideline.l.wetsuit']);
    expect(CATALOG.filter((p) => p.slot === 'outfit' && outfitAllows(p).eyes)).toHaveLength(20);
  });
});

describe('saved fits from before', () => {
  it('keep the outfit and the hat or glasses it allows, outfit first, and move a watch saved at the neck to the wrist', () => {
    const old = { eyes: e(GLASSES), bag: e(PACK), acc: e(SCARF), outfit: e(BUNNY) };
    expect(ids(normalizeFit(old))).toEqual({ eyes: GLASSES, outfit: BUNNY });
    expect(ids(normalizeFit({ head: e(CAP), top: e(FLANNEL), outfit: e(DECKHAND) }))).toEqual({ outfit: DECKHAND });
    expect(ids(normalizeFit({ acc: e(WATCH) }))).toEqual({ wrist: WATCH });
    expect(ids(normalizeFit({ acc: e(GLOVES), hands: e('tidewater.gloves.solid.kelp') }))).toEqual({ hands: 'tidewater.gloves.solid.kelp' });
    expect(ids(normalizeFit({ wrist: e(CHAIN), top: e(BOOTS) }))).toEqual({});
  });

  it('never drop a piece from the closet', () => {
    const cl = { v: 2, pieces: [GLASSES, PACK, SCARF, BUNNY].map((id, i) => ({ u: 'pc00000' + i, id, s: 1, at: 1, ...(PIECE[id].chroma ? { c: 0 } : {}) })) };
    const fit = fitFromCloset({ eyes: e(GLASSES, 'pc000000'), bag: e(PACK, 'pc000001'), acc: e(SCARF, 'pc000002'), outfit: e(BUNNY, 'pc000003', 0) }, cl);
    expect(ids(fit)).toEqual({ eyes: GLASSES, outfit: BUNNY });
    expect(cl.pieces).toHaveLength(4);
  });
});

describe('set bonuses', () => {
  it('count one accessory toward a set however many are worn, the first of neck, wrist, hands', () => {
    const four = { top: e(FLANNEL), bottom: e(OVERALLS), shoes: e(BOOTS), acc: e(BANDANA) };
    const more = { ...four, hands: e(GLOVES) };
    const a = gearOf(four), b = gearOf(more);
    expect(b.sets).toEqual(a.sets);
    expect(b.stats).toEqual(a.stats);
    expect(b.mods).toEqual(a.mods);
    expect(b.pieces.map((x) => x.id)).not.toContain(GLOVES);
    const three = gearOf({ top: e(FLANNEL), bottom: e(OVERALLS), hands: e(GLOVES) });
    const mixed = gearOf({ top: e(FLANNEL), bottom: e(OVERALLS), acc: e(SCARF), hands: e(GLOVES) });
    expect(three.sets.find((s) => s.theme === 'harvest').n).toBe(3);
    expect(mixed.sets.find((s) => s.theme === 'harvest').n).toBe(2);
    expect(mixed.sets.find((s) => s.theme === 'understory').n).toBe(1);
  });

  it('give an outfit its bonus only worn alone: an allowed hat or glasses switches it off', () => {
    const alone = gearOf({ outfit: e(DECKHAND) }), glasses = gearOf({ outfit: e(DECKHAND), eyes: e(GLASSES) });
    expect(alone.off).toBe(false);
    expect(alone.sets[0]).toMatchObject({ theme: 'tidewater', two: true, four: true, sig: true });
    expect(glasses.off).toBe(true);
    expect(glasses.sets.some((s) => s.sig)).toBe(false);
  });
});

async function save(id) {
  return JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data'));
}
let who = 0;
async function player(ids) {
  const p = client();
  p.id = (await p.call('POST', '/api/session')).data.account.id;
  await p.call('PUT', '/api/profile', { body: { name: 'Fit' + who++ } });
  await p.call('POST', '/api/econ', { body: { cid: 'seed' + who, acts: [{ n: 1, t: 'earn', src: 'bluechip', c: 100 }] } });
  const data = await save(p.id);
  data.sections.closet.keys.closet.pieces = ids.map((id, i) => ({ u: 'eq' + String(i).padStart(6, '0'), id, s: 7, at: 1, ...(PIECE[id].chroma ? { c: 0 } : {}) }));
  await env.DB.prepare('UPDATE saves SET data = ?, version = version + 1 WHERE account_id = ?').bind(JSON.stringify(data), p.id).run();
  p.u = Object.fromEntries(ids.map((id, i) => [id, 'eq' + String(i).padStart(6, '0')]));
  p.put = (fit, extra = { fitKeys: FIT_KEYS.length }) => p.call('PUT', '/api/profile', { body: { look: { build: 'm', fit }, ...extra } });
  p.fit = async () => (await p.call('POST', '/api/session')).data.account.look?.fit || {};
  return p;
}
const on = (p, id, c = null) => [id, c, 0, 0, p.u[id]];

describe('through the server', () => {
  it('saves a watch, a necklace and gloves together and keeps them through a reload', async () => {
    const p = await player([CHAIN, WATCH, GLOVES, DECKHAND, PACK, GLASSES]);
    expect((await p.put({ acc: on(p, CHAIN), wrist: on(p, WATCH), hands: on(p, GLOVES) })).status).toBe(200);
    expect(ids(await p.fit())).toEqual({ acc: CHAIN, wrist: WATCH, hands: GLOVES });
  });

  it('cleans a conflicting fit outfit first on save, and the closet keeps every piece', async () => {
    const p = await player([CHAIN, WATCH, GLOVES, DECKHAND, PACK, GLASSES]);
    expect((await p.put({ eyes: on(p, GLASSES), bag: on(p, PACK), wrist: on(p, WATCH), outfit: on(p, DECKHAND) })).status).toBe(200);
    expect(ids(await p.fit())).toEqual({ eyes: GLASSES, outfit: DECKHAND });
    expect((await save(p.id)).sections.closet.keys.closet.pieces).toHaveLength(6);
  });

  it('keeps the watch and gloves when a client from before saves a look without them, and lets a new client take them off', async () => {
    const p = await player([CHAIN, WATCH, GLOVES, SCARF, DECKHAND]);
    await p.put({ acc: on(p, CHAIN), wrist: on(p, WATCH), hands: on(p, GLOVES) });
    expect((await p.put({ acc: on(p, SCARF) }, {})).status).toBe(200);
    expect(ids(await p.fit())).toEqual({ acc: SCARF, wrist: WATCH, hands: GLOVES });
    expect(cleanFit({ acc: on(p, WATCH) })).toEqual({ acc: on(p, WATCH).slice(0, 4).concat(p.u[WATCH]) });
    await p.put({ acc: on(p, WATCH) }, {});
    expect(ids(await p.fit())).toEqual({ wrist: WATCH, hands: GLOVES });
    await p.put({ outfit: on(p, DECKHAND) }, {});
    expect(ids(await p.fit())).toEqual({ outfit: DECKHAND });
    await p.put({ acc: on(p, CHAIN), wrist: on(p, WATCH), hands: on(p, GLOVES) });
    await p.put({ acc: on(p, CHAIN) });
    expect(ids(await p.fit())).toEqual({ acc: CHAIN });
  });
});
