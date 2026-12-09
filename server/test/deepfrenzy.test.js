import { describe, it, expect } from 'vitest';
import { apply, fresh } from '../../src/economy/actions.js';
import { seeded, AMBUSH, BY_ID } from '../../src/activities/fishing/fishloot.js';
import { DEEP_FRENZY, deepFrenzies, deepFrenzyAt } from '../../src/activities/fishing/deepfrenzy.js';
import { DEEP_FRENZY_AT } from '../../src/activities/fishing/deepwater.js';
import { deepSea, offshoreZone } from '../../src/activities/fishing/offshore.js';
import { SAFE, within } from '../../src/world/bounddata.js';

const MIN = 60000, T0 = Date.UTC(2026, 0, 5);
const owner = () => { const s = fresh(); s.fishbook.total = AMBUSH.after; return s; };
const live = (t0 = T0) => {
  for (let t = t0; ; t += MIN) {
    const f = deepFrenzies(t)[0];
    if (f) return { f, t: Math.round((f.start + f.end) / 2) };
  }
};
const cast = (now, to, from, extra = {}, seed = 1) => apply(owner(), { t: 'cast', zone: offshoreZone(...from), boat: 1, d: 20, at: to, p: from, ...extra }, { now, rand: seeded(seed) });
const tally = (now, to, from, n = 6000) => {
  const out = { tier: [0, 0, 0, 0, 0], shiny: 0, dz: 0 };
  for (let i = 1; i <= n; i++) {
    const { line } = cast(now, to, from, {}, i), it = BY_ID[line.id];
    if (it.kind !== 'junk' && it.kind !== 'treasure') out.tier[it.tier]++;
    if (line.shiny) out.shiny++;
    if (line.dz) out.dz++;
  }
  return out;
};

describe('deep-sea frenzies', () => {
  it('sit on points in the deep sea, with their whole circle, at least 150 m inside the safe rect', () => {
    const pts = Object.entries(DEEP_FRENZY_AT).flatMap(([zone, p]) => p.map(([x, z]) => ({ zone, x, z })));
    expect(new Set(pts.map((p) => p.zone)).size).toBeGreaterThanOrEqual(5);
    for (const { zone, x, z } of pts) {
      expect(deepSea(x, z)).toBe(true);
      expect(within(SAFE, x, z, -DEEP_FRENZY.inset)).toBe(true);
      expect(offshoreZone(x, z)).toBe(zone);
      for (let k = 0; k < 16; k++) expect(deepSea(x + Math.cos(k * 0.3927) * DEEP_FRENZY.r, z + Math.sin(k * 0.3927) * DEEP_FRENZY.r)).toBe(true);
    }
  });

  it('keeps one or two live at once, each 15 to 30 min long, the same on every call', () => {
    const seen = new Map();
    for (let t = T0; t < T0 + 14 * 24 * 60 * MIN; t += MIN) {
      const now = deepFrenzies(t);
      expect(now.length).toBeGreaterThanOrEqual(1);
      expect(now.length).toBeLessThanOrEqual(2);
      if (now.length === 2) expect(Math.hypot(now[0].x - now[1].x, now[0].z - now[1].z)).toBeGreaterThan(2 * DEEP_FRENZY.r);
      for (const f of now) seen.set(f.id, f);
    }
    for (const f of seen.values()) {
      expect(f.end - f.start).toBeGreaterThanOrEqual(15 * MIN);
      expect(f.end - f.start).toBeLessThanOrEqual(30 * MIN);
      expect(DEEP_FRENZY_AT[f.zone].some(([x, z]) => x === f.x && z === f.z)).toBe(true);
    }
    expect(new Set([...seen.values()].map((f) => f.zone)).size).toBe(Object.keys(DEEP_FRENZY_AT).length);
    const t = T0 + 123456789;
    expect(deepFrenzies(t)).toEqual(deepFrenzies(t));
  });

  it('raises Rare, Epic and Legendary bites and doubles the shiny odds for any rod casting into one', () => {
    const { f, t } = live();
    const inside = tally(t, [f.x, f.z], [f.x - 20, f.z]);
    const off = [f.x - 20 + 300 * Math.sign(-f.x), f.z];
    expect(deepSea(...off) && !deepFrenzyAt(t, off[0] + 20, off[1])).toBe(true);
    const outside = tally(t, [off[0] + 20, off[1]], off);
    expect(inside.dz).toBe(6000);
    expect(outside.dz).toBe(0);
    const share = (o, k) => o.tier[k] / o.tier.reduce((a, b) => a + b, 0);
    expect(share(inside, 2) + share(inside, 3) + share(inside, 4)).toBeGreaterThan((share(outside, 2) + share(outside, 3) + share(outside, 4)) * 1.15);
    expect(share(inside, 3)).toBeGreaterThan(share(outside, 3) * 1.25);
    expect(inside.shiny).toBeGreaterThan(outside.shiny * 1.5);
  });

  it('never forces a fish the way a frenzy does', () => {
    const { f, t } = live();
    const ids = new Set();
    for (let i = 1; i <= 300; i++) ids.add(cast(t, [f.x, f.z], [f.x - 20, f.z], {}, i).line.id);
    expect(ids.size).toBeGreaterThan(5);
  });

  it('ignores a forged cast: thrown from out of reach, landing outside it, or claimed at a time it isn\u2019t live', () => {
    const { f, t } = live();
    expect(cast(t, [f.x, f.z], [f.x - 200, f.z]).line.dz).toBeUndefined();
    expect(cast(t, [f.x, f.z], [f.x - 20, f.z], { d: 4 }).line.dz).toBeUndefined();
    expect(cast(t, [f.x + f.r + 2, f.z], [f.x + f.r - 18, f.z]).line.dz).toBeUndefined();
    expect(cast(t, [f.x, f.z], [f.x - 20, f.z], { p: undefined }).line?.dz).toBeUndefined();
    const gone = f.end + 60 * MIN;
    expect(deepFrenzies(gone).some((g) => g.id === f.id)).toBe(false);
    expect(cast(gone, [f.x, f.z], [f.x - 20, f.z], { now: t, at: [f.x, f.z] }).line?.dz === f.id).toBe(false);
  });
});
