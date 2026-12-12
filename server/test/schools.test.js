import { describe, it, expect } from 'vitest';
import { apply, fresh } from '../../src/economy/actions.js';
import { seeded, AMBUSH, BY_ID } from '../../src/activities/fishing/fishloot.js';
import { DEEP_FRENZY, deepFrenzies } from '../../src/activities/fishing/deepfrenzy.js';
import { SCHOOL, seedOf, schoolsAt, schoolAt, schoolPos, sonarAt } from '../../src/activities/fishing/schools.js';
import { deepSea, offshoreZone } from '../../src/activities/fishing/offshore.js';
import { DEEP_FRENZY_AT } from '../../src/activities/fishing/deepwater.js';
import { Hulls } from '../hulls.js';

// Hidden schools (fishing/schools.js): a schedule only the Worker's SCHOOL_SEED derives, a sonar reading for the helm
// (server/hulls.js) and a modest bonus for casts over one (economy/actions.js).

const MIN = 60000, T0 = Date.UTC(2026, 0, 5), SEED = seedOf('school-test');
const owner = () => { const s = fresh(); s.fishbook.total = AMBUSH.after; return s; };
const live = (t0 = T0) => {
  for (let t = t0; ; t += MIN) {
    const sc = schoolsAt(SEED, t).find((s) => !deepFrenzies(t).length || deepFrenzies(t).every((f) => Math.hypot(f.x - schoolPos(s, t).x, f.z - schoolPos(s, t).z) > 300));
    if (sc) return { sc, t, p: schoolPos(sc, t) };
  }
};
const schools = (t, x, z) => !!schoolAt(SEED, t, x, z);
const cast = (now, to, from, seed = 1, ctx = { schools }) => apply(owner(), { t: 'cast', zone: offshoreZone(...from), boat: 1, d: 20, at: to, p: from }, { now, rand: seeded(seed), ...ctx });
const tally = (now, to, from, ctx, n = 4000) => {
  const out = { tier: [0, 0, 0, 0, 0], shiny: 0, sc: 0 };
  for (let i = 1; i <= n; i++) {
    const { line } = cast(now, to, from, i, ctx), it = BY_ID[line.id];
    if (it.kind !== 'junk' && it.kind !== 'treasure') out.tier[it.tier]++;
    if (line.shiny) out.shiny++;
    if (line.sc) out.sc++;
  }
  return out;
};

describe('hidden schools', () => {
  it('are off without a seed, and differ by seed', () => {
    expect(seedOf(undefined)).toBe(0);
    expect(seedOf('')).toBe(0);
    expect(schoolsAt(0, T0 + 5 * 60 * MIN)).toEqual([]);
    const t = T0 + 5 * 60 * MIN;
    expect(schoolsAt(SEED, t)).toEqual(schoolsAt(SEED, t));
    const where = (seed) => JSON.stringify(Array.from({ length: 48 }, (_, h) => schoolsAt(seed, T0 + h * 60 * MIN).map((s) => s.cx + ',' + s.cz)));
    expect(where(seedOf('another'))).not.toEqual(where(SEED));
  });

  it('keep at least one live, in the deep sea, never near a live frenzy, each min to max min long', () => {
    const seen = new Map();
    for (let t = T0; t < T0 + 3 * 24 * 60 * MIN; t += 5 * MIN) {
      const now = schoolsAt(SEED, t);
      expect(now.length).toBeGreaterThanOrEqual(1);
      for (const s of now) {
        const p = schoolPos(s, t);
        expect(deepSea(p.x, p.z)).toBe(true);
        for (const f of deepFrenzies(t)) expect(Math.hypot(p.x - f.x, p.z - f.z) - SCHOOL.r - f.r).toBeGreaterThanOrEqual(SCHOOL.gap);
        seen.set(s.id, s);
      }
    }
    for (const s of seen.values()) {
      expect(s.end - s.start).toBeGreaterThanOrEqual(SCHOOL.min * MIN);
      expect(s.end - s.start).toBeLessThanOrEqual(SCHOOL.max * MIN);
    }
  }, 30000);

  it('circle spots off the public deep-sea points, so the points alone don\u2019t give them away', () => {
    const pts = Object.values(DEEP_FRENZY_AT).flat(), off = [];
    for (let t = T0; t < T0 + 2 * 24 * 60 * MIN; t += 30 * MIN) for (const s of schoolsAt(SEED, t)) off.push(Math.min(...pts.map(([x, z]) => Math.hypot(s.cx - x, s.cz - z))));
    off.sort((a, b) => a - b);
    expect(off[off.length >> 1]).toBeGreaterThan(50);
    expect(off.at(-1)).toBeLessThanOrEqual(SCHOOL.spread + 0.01);
  });

  it('drift at about drift m/s', () => {
    const { sc, t } = live();
    const a = schoolPos(sc, t), b = schoolPos(sc, t + 10000);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeCloseTo(SCHOOL.drift * 10, 0);
  });

  it('give the helm a signal that grows toward one, with its bearing from the bow', () => {
    const { t, p } = live();
    expect(sonarAt(SEED, t, p.x, p.z, 0)[0]).toBe(1);
    const off = [[0, -200, 0], [200, 0, 2], [-200, 0, 6], [0, 200, 4]];
    for (const [dx, dz, b] of off) {
      if (!deepSea(p.x + dx, p.z + dz)) continue;
      const v = sonarAt(SEED, t, p.x + dx, p.z + dz, 0);
      expect(v[1]).toBe(b);
      expect(v[0]).toBeGreaterThan(0);
      expect(v[0]).toBeLessThan(1);
    }
    const near = sonarAt(SEED, t, p.x + 100, p.z, 0), far = sonarAt(SEED, t, p.x + 300, p.z, 0);
    if (near && far) expect(near[0]).toBeGreaterThan(far[0]);
    expect(sonarAt(0, t, p.x, p.z, 0)).toBeNull();
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const at = (d) => [p.x + dx * d, p.z + dz * d];
      if (!deepSea(...at(SCHOOL.range - 100)) || !deepSea(...at(SCHOOL.range + 100))) continue;
      const others = schoolsAt(SEED, t).filter((o) => Math.hypot(schoolPos(o, t).x - at(SCHOOL.range + 100)[0], schoolPos(o, t).z - at(SCHOOL.range + 100)[1]) < SCHOOL.range);
      expect(sonarAt(SEED, t, ...at(SCHOOL.range - 100), 0)?.[0]).toBeGreaterThan(0);
      if (others.length === 0) expect(sonarAt(SEED, t, ...at(SCHOOL.range + 100), 0)).toBeNull();
    }
  });

  it('pay a modest bonus, with lower shiny odds than a deep-sea frenzy', () => {
    expect(SCHOOL.tiers.slice(0, 2)).toEqual([1, 1]);
    SCHOOL.tiers.forEach((m) => expect(m).toBeLessThanOrEqual(1.6));
    expect(SCHOOL.shiny).toBeLessThan(DEEP_FRENZY.shiny);
  });

  it('raise Rare, Epic and Legendary bites and the shiny odds a little for a cast over one, and only on the server', () => {
    const { t, p } = live();
    const from = [p.x - 20, p.z];
    const over = tally(t, [p.x, p.z], from, { schools });
    const client = tally(t, [p.x, p.z], from, {});
    expect(over.sc).toBe(4000);
    expect(client.sc).toBe(0);
    const share = (o, k) => o.tier[k] / o.tier.reduce((a, b) => a + b, 0);
    expect(share(over, 3)).toBeGreaterThan(share(client, 3) * 1.1);
    expect(share(over, 3)).toBeLessThan(share(client, 3) * SCHOOL.tiers[3]);
    expect(over.shiny).toBeGreaterThan(client.shiny);
  }, 60000);

  it('ignore a cast landing off one or claimed at another time', () => {
    const { sc, t, p } = live();
    expect(cast(t, [p.x + SCHOOL.r + 30, p.z], [p.x + SCHOOL.r + 10, p.z]).line.sc).toBeUndefined();
    const gone = sc.end + 120 * MIN;
    expect(!!schoolAt(SEED, gone, p.x, p.z) && schoolsAt(SEED, gone).some((s) => s.id === sc.id)).toBe(false);
  });
});

describe('the helm\u2019s sonar', () => {
  const rig = (secret) => {
    const sent = [];
    const h = new Hulls({ env: { SCHOOL_SEED: secret }, text: (c, m) => sent.push(m) }, { span: 2, grace: 0.5 });
    return { h, sent };
  };

  it('goes to the holder at most once a second, then says once that it is lost', () => {
    const { t, p } = live();
    const { h, sent } = rig('school-test'), m = {}, c = { tid: 7 };
    h.sonar(c, m, p.x, p.z, 0, t);
    h.sonar(c, m, p.x, p.z, 0, t + 500);
    expect(sent).toEqual([[0, ['e', 'sonar', [1, sent[0][1][2][1]]]]]);
    const away = [p.x + 3000, p.z + 3000];
    h.sonar(c, m, ...away, 0, t + 1500);
    h.sonar(c, m, ...away, 0, t + 3000);
    expect(sent.length).toBe(2);
    expect(sent[1]).toEqual([0, ['e', 'sonar', [0, 0]]]);
  });

  it('is off while the SCHOOL_SEED secret is unset', () => {
    const { t, p } = live();
    const { h, sent } = rig(undefined);
    h.sonar({ tid: 7 }, {}, p.x, p.z, 0, t);
    expect(sent).toEqual([]);
  });
});
