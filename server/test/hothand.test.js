import { describe, it, expect } from 'vitest';
import { apply, fresh, LINE } from '../../src/economy/actions.js';
import { AMBUSH, HOT_START, catchOf, parOf, gradeParts, newFight, stepFight, seeded } from '../../src/activities/fishing/fishloot.js';
import { fabledPar, newFabledFight } from '../../src/activities/fishing/fabled.js';
import { fullHand } from '../../src/activities/fishing/tackle.js';
import { ZONES } from '../../src/activities/fishing/fishzones.js';
import { ROD } from '../../src/activities/fishing/roddata.js';
import { DAY_MS } from '../../src/core/gametime.js';

const T0 = Date.UTC(2026, 0, 1) + (5 + 12 / 24) * DAY_MS, BITE = 6000;
const G = ROD.glass, FULL = Array.from({ length: G.tackle.full + 1 }, (_, i) => 1000 + i * 700), HALF = FULL.slice(0, 3);
const glassLine = (id = 'coho', kg = 2, extra = {}) => ({ id, kg, zone: 'tower', tags: [], at: T0, b: { k: 'runner', at: BITE, nib: [], win: 900 }, rod: 'glass', ...extra });
const clean = { r: 0, f: 1, s: 0, l: 0 };
const hook = (line, w, sk = 2) => {
  const s = fresh(), meter = { line, sk };
  s.wallet.owned = ['glass'];
  s.fishbook.total = AMBUSH.after;
  return { s, meter, r: apply(s, { t: 'hook', r: 0, w }, { now: T0 + BITE, meter, server: true }) };
};
const land = (s, meter, now, q = clean, line) => apply(s, { t: 'land', won: true, q, ...(line ? { line } : {}) }, { now, meter, rand: () => 0.99, server: true });

describe('a full hot hand at the bite', () => {
  const c = catchOf('coho', 2), hot = parOf(c, true), cold = parOf(c);

  it('is decided by the server from the taps before the bite, and told back on the hook', () => {
    expect(fullHand(G, ZONES.tower, FULL, BITE)).toBe(true);
    expect(fullHand(G, ZONES.tower, HALF, BITE)).toBe(false);
    expect(fullHand(G, ZONES.tower, FULL.map((t) => t + BITE), BITE)).toBe(false);
    const full = hook(glassLine(), FULL);
    expect(full.r).toEqual({ ok: true, hh: 1 });
    expect(full.meter.line.hh).toBe(1);
    const half = hook(glassLine(), HALF);
    expect(half.r).toEqual({ ok: true });
    expect(half.meter.line.hh).toBe(undefined);
  });

  it('halves what is left of the fight, so its par is shorter', () => {
    expect(hot).toBeGreaterThan(0);
    expect(hot).toBeLessThan(cold * 0.85);
  });

  it('lands at the shorter par, graded like a full-length fight landed at its par, and adds one more to the streak', () => {
    const { s, meter } = hook(glassLine(), FULL);
    const r = land(s, meter, T0 + BITE + hot * 1000 + 20);
    expect(r.ok).toBe(true);
    expect(r.g).toBe(3);
    expect(r.sk).toBe(4);
    const fair = gradeParts(c, { hook: 0, win: 0.9, fight: 1, reel: hot + 0.02, par: hot }), plain = gradeParts(c, { hook: 0, win: 0.9, fight: 1, reel: cold + 0.02, par: cold });
    expect(fair.r).toBeCloseTo(plain.r, 5);
    expect(fair.g).toBe(plain.g);
  });

  it('floors the grade at Great on the Glass Rod, however sloppy the fight, but not without a full hand', () => {
    const sloppy = { r: 0, f: 0.4, s: 2, l: 3 };
    const at = T0 + BITE + hot * 1000 + 20;
    const a = hook(glassLine(), FULL);
    const rA = land(a.s, a.meter, at, sloppy);
    expect(rA.ok).toBe(true);
    expect(rA.g).toBeGreaterThanOrEqual(2);
    expect(rA.sk).toBe(4);
    const b = hook(glassLine(), HALF);
    const rB = land(b.s, b.meter, T0 + BITE + cold * 1000 + 20, sloppy);
    expect(rB.g).toBeLessThan(2);
  });

  it('still refuses a full-hand landing faster than its share of the shorter par', () => {
    const { s, meter } = hook(glassLine(), FULL);
    expect(land(s, meter, T0 + BITE + hot * LINE.par * 1000 - 50)).toEqual({ ok: false, err: 'too_fast' });
    const ok = hook(glassLine(), FULL);
    expect(land(ok.s, ok.meter, T0 + BITE + hot * LINE.par * 1000 + 20).ok).toBe(true);
  });

  it('gives no head start without a full hand: a landing that fast is refused, whatever the client claims', () => {
    const at = T0 + BITE + hot * LINE.par * 1000 + 20;
    expect(at).toBeLessThan(T0 + BITE + cold * LINE.par * 1000);
    const a = hook(glassLine(), HALF);
    expect(land(a.s, a.meter, at, clean, glassLine('coho', 2, { hh: 1, hk: T0 + BITE }))).toEqual({ ok: false, err: 'too_fast' });
    const b = hook(glassLine(), HALF);
    expect(land(b.s, b.meter, at, { ...clean, t: Math.round(hot * 1000), hh: 1 })).toEqual({ ok: false, err: 'too_fast' });
  });

  it('carries over to a Legendary ambusher, whose par shrinks by its first round', () => {
    const bait = catchOf('herring', 0.2), L = catchOf('tyee', 35), lh = parOf(L, true);
    expect(lh).toBeLessThan(parOf(L));
    const { s, meter } = hook(glassLine('herring', 0.2, { am: { id: 'tyee', kg: 35 } }), FULL);
    let now = T0 + BITE + parOf(bait, true) * 1000 + 20;
    expect(land(s, meter, now)).toMatchObject({ ok: true, ambush: { id: 'tyee', hh: 1 } });
    now += AMBUSH.beat + lh * LINE.par * 1000 + 20;
    expect(land(s, meter, now).ok).toBe(true);

    const cold2 = hook(glassLine('herring', 0.2, { am: { id: 'tyee', kg: 35 } }), HALF);
    let then = T0 + BITE + parOf(bait) * 1000 + 20;
    expect(land(cold2.s, cold2.meter, then).ambush.hh).toBe(undefined);
    then += AMBUSH.beat + lh * LINE.par * 1000 + 20;
    expect(land(cold2.s, cold2.meter, then)).toEqual({ ok: false, err: 'too_fast' });
  });

  it('shortens a Fabled par by its first stage only', () => {
    expect(fabledPar(true)).toBeLessThan(fabledPar());
    expect(fabledPar() - fabledPar(true)).toBeLessThan(fabledPar() / 4);
  });
});

describe('the client fight with a full hot hand', () => {
  it('starts the catch bar at 50% on every tier, and as before without one', () => {
    for (const [id, kg] of [['herring', 0.2], ['rockfish', 1], ['coho', 2], ['lingcod', 8], ['tyee', 35]]) {
      const c = catchOf(id, kg);
      expect(newFight(c, seeded(1), { rod: G, hot: true }).prog).toBe(HOT_START);
      expect(newFight(c, seeded(1), { rod: G, ambush: true, hot: true }).prog).toBe(HOT_START);
      expect(newFight(c, seeded(1), { rod: G }).prog).toBe(c.item.tier >= 3 ? 0.4 : 0.33);
    }
    expect(HOT_START).toBe(0.5);
  });

  it('gives a Legendary the head start on its first round only', () => {
    const m = newFight(catchOf('tyee', 35), seeded(2), { rod: G, hot: true }), rand = seeded(3);
    for (let i = 0; m.phase === 1 && !m.result && i < 1e5; i++) {
      m.run = 0;
      m.runIn = Infinity;
      m.fish = m.zone + m.zoneH / 2;
      stepFight(m, 1 / 30, false, rand);
      m.fish = m.zone + m.zoneH / 2;
    }
    expect(m.phase).toBe(2);
    expect(m.prog).toBeLessThan(0.6);
  });

  it('starts a Fabled first stage at 50% and settles a mispredicted hand back to the usual start', () => {
    const c = { ...catchOf('caddy', 1500), line: { rod: 'glass' } };
    expect(newFabledFight(c, seeded(1), true).prog).toBe(HOT_START);
    expect(newFabledFight(c, seeded(1)).prog).toBe(0.3);
    const m = newFight(catchOf('coho', 2), seeded(1), { rod: G, hot: true });
    expect(m.prog - m.hs).toBeCloseTo(0.33, 5);
  });
});
